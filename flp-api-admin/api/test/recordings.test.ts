import { createHash, createHmac } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { classRecordings } from '../src/db/schema/index.js';
import { copyRecordings } from '../src/jobs/copy-recordings.js';
import { createBunnyPlayback } from '../src/modules/learning/playback.js';
import { createTestContext, type TestContext } from './helpers/app.js';
import { createFakeBunny, type FakeBunny } from './helpers/fakes.js';
import { createCourse, createLiveClass, createStudent, enroll, minutesFromNow } from './helpers/factories.js';
import { resetDb } from './setup/db.js';

const SECRET = 'zoom-webhook-secret';

function signed(body: object, opts: { secret?: string; at?: number } = {}) {
  const payload = JSON.stringify(body);
  const timestamp = String(Math.floor((opts.at ?? Date.now()) / 1000));
  const signature = `v0=${createHmac('sha256', opts.secret ?? SECRET).update(`v0:${timestamp}:${payload}`).digest('hex')}`;
  return {
    payload,
    headers: { 'content-type': 'application/json', 'x-zm-request-timestamp': timestamp, 'x-zm-signature': signature },
  };
}

function recordingCompleted(meetingId: string) {
  return {
    event: 'recording.completed',
    event_ts: Date.now(),
    download_token: 'dl-token',
    payload: {
      object: {
        id: Number(meetingId),
        uuid: 'abc==',
        start_time: new Date().toISOString(),
        recording_files: [
          { id: 'file-audio', file_type: 'M4A', recording_type: 'audio_only', download_url: 'https://zoom.us/rec/a' },
          {
            id: 'file-gallery',
            file_type: 'MP4',
            recording_type: 'gallery_view',
            download_url: 'https://zoom.us/rec/g',
            recording_start: '2026-11-25T14:00:00Z',
            recording_end: '2026-11-25T15:00:00Z',
          },
          {
            id: 'file-speaker',
            file_type: 'MP4',
            recording_type: 'shared_screen_with_speaker_view',
            download_url: 'https://zoom.us/rec/s',
            recording_start: '2026-11-25T14:00:00Z',
            recording_end: '2026-11-25T15:00:00Z',
            file_size: 104857600,
          },
        ],
      },
    },
  };
}

describe('class recordings', () => {
  let ctx: TestContext;
  let bunny: FakeBunny;

  beforeAll(async () => {
    ctx = await createTestContext({ zoomWebhookSecret: SECRET, playback: async () => ({ url: 'https://stream/x.m3u8', expiresAt: new Date() }) });
  });

  beforeEach(async () => {
    await resetDb(ctx.db);
    bunny = createFakeBunny();
  });

  afterAll(async () => {
    await ctx.close();
  });

  const webhook = (body: object, opts?: Parameters<typeof signed>[1]) => {
    const s = signed(body, opts);
    return ctx.app.inject({ method: 'POST', url: '/v1/webhooks/zoom', payload: s.payload, headers: s.headers });
  };

  it('answers Zoom’s URL check', async () => {
    const res = await webhook({ event: 'endpoint.url_validation', payload: { plainToken: 'plain-123' } });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      plainToken: 'plain-123',
      encryptedToken: createHmac('sha256', SECRET).update('plain-123').digest('hex'),
    });
  });

  it('rejects unsigned, wrongly signed and stale requests', async () => {
    const body = recordingCompleted('42');
    const unsigned = await ctx.app.inject({ method: 'POST', url: '/v1/webhooks/zoom', payload: body });
    const forged = await webhook(body, { secret: 'not-the-secret' });
    const stale = await webhook(body, { at: Date.now() - 10 * 60_000 });

    for (const res of [unsigned, forged, stale]) expect(res.statusCode).toBe(401);
    expect(await ctx.db.select().from(classRecordings)).toEqual([]);
  });

  it('records the class’s screen-and-speaker MP4 once, however often Zoom repeats the event', async () => {
    const c = await createLiveClass(ctx.db, { startsAt: minutesFromNow(-90), zoomMeetingId: '42', zoomJoinUrl: 'https://zoom.us/j/42' });

    expect((await webhook(recordingCompleted('42'))).statusCode).toBe(200);
    expect((await webhook(recordingCompleted('42'))).statusCode).toBe(200);

    const rows = await ctx.db.select().from(classRecordings);
    expect(rows).toEqual([
      expect.objectContaining({
        liveClassId: c.id,
        zoomFileId: 'file-speaker',
        recordingType: 'shared_screen_with_speaker_view',
        status: 'pending',
        downloadUrl: 'https://zoom.us/rec/s?access_token=dl-token',
        fileSize: 104857600,
      }),
    ]);
  });

  it('ignores recordings of meetings that are not FLP classes', async () => {
    expect((await webhook(recordingCompleted('999'))).statusCode).toBe(200);
    expect(await ctx.db.select().from(classRecordings)).toEqual([]);
  });

  it('has Bunny fetch each recording, then marks it ready once Bunny has encoded it', async () => {
    await createLiveClass(ctx.db, { title: 'Pricing basics', startsAt: minutesFromNow(-90), zoomMeetingId: '42', zoomJoinUrl: 'https://zoom.us/j/42' });
    await webhook(recordingCompleted('42'));

    await copyRecordings({ db: ctx.db, bunny });
    let [row] = await ctx.db.select().from(classRecordings);
    expect(row).toMatchObject({ status: 'copying', bunnyVideoId: 'bunny-video-1' });
    expect(bunny.fetched).toEqual([{ url: 'https://zoom.us/rec/s?access_token=dl-token', title: expect.stringContaining('Pricing basics') }]);

    await copyRecordings({ db: ctx.db, bunny });
    expect((await ctx.db.select().from(classRecordings))[0]!.status).toBe('copying');

    bunny.statuses.set('bunny-video-1', 'finished');
    await copyRecordings({ db: ctx.db, bunny });
    [row] = await ctx.db.select().from(classRecordings);
    expect(row).toMatchObject({ status: 'ready', downloadUrl: null });
  });

  it('retries a failed copy, and gives up after five tries', async () => {
    await createLiveClass(ctx.db, { startsAt: minutesFromNow(-90), zoomMeetingId: '42', zoomJoinUrl: 'https://zoom.us/j/42' });
    await webhook(recordingCompleted('42'));

    for (let i = 0; i < 5; i++) {
      bunny.failNextFetch = true;
      await copyRecordings({ db: ctx.db, bunny });
    }

    const [row] = await ctx.db.select().from(classRecordings);
    expect(row).toMatchObject({ status: 'failed', attempts: 5, error: 'Bunny could not fetch the file' });
  });

  it('lets students with access watch a ready recording, and nobody else', async () => {
    const { course } = await createCourse(ctx.db);
    const c = await createLiveClass(ctx.db, { courseId: course.id, startsAt: minutesFromNow(-90), zoomMeetingId: '42', zoomJoinUrl: 'https://zoom.us/j/42' });
    await webhook(recordingCompleted('42'));
    const [rec] = await ctx.db.select().from(classRecordings);
    await ctx.db.update(classRecordings).set({ status: 'ready', bunnyVideoId: 'vid-9' }).where(eq(classRecordings.id, rec!.id));
    const student = await createStudent(ctx);
    const outsider = await createStudent(ctx);
    await enroll(ctx.db, { userId: student.id, courseId: course.id });

    const detail = (await ctx.app.inject({ method: 'GET', url: `/v1/live-classes/${c.id}`, headers: student.headers })).json();
    const watch = await ctx.app.inject({ method: 'GET', url: `/v1/recordings/${rec!.id}/playback`, headers: student.headers });
    const blocked = await ctx.app.inject({ method: 'GET', url: `/v1/recordings/${rec!.id}/playback`, headers: outsider.headers });

    expect(detail.recordings).toEqual([{ id: rec!.id, startedAt: '2026-11-25T14:00:00.000Z', durationSeconds: 3600 }]);
    expect(watch.statusCode).toBe(200);
    expect(watch.json().url).toBe('https://stream/x.m3u8');
    expect(blocked.statusCode).toBe(403);
  });
});

describe('Bunny signed playback', () => {
  it('signs the whole video folder so the player can fetch every HLS segment', async () => {
    const playback = createBunnyPlayback({ cdnHost: 'vz-abc.b-cdn.net', tokenKey: 'key-123', ttlSeconds: 3600, now: () => 1_800_000_000_000 });

    const { url, expiresAt } = await playback('video-guid');

    const expires = 1_800_000_000 + 3600;
    const token = createHmacFree('key-123' + '/video-guid/' + expires + 'token_path=/video-guid/');
    expect(url).toBe(`https://vz-abc.b-cdn.net/video-guid/playlist.m3u8?token=${token}&token_path=%2Fvideo-guid%2F&expires=${expires}`);
    expect(expiresAt.getTime()).toBe(expires * 1000);
  });

  it('tells the player which Referer to send when one is configured', async () => {
    const plain = createBunnyPlayback({ cdnHost: 'vz-abc.b-cdn.net', tokenKey: 'key-123' });
    const withReferer = createBunnyPlayback({ cdnHost: 'vz-abc.b-cdn.net', tokenKey: 'key-123', referer: 'https://flpworldwide.com/' });

    expect((await plain('video-guid')).headers).toBeUndefined();
    expect((await withReferer('video-guid')).headers).toEqual({ Referer: 'https://flpworldwide.com/' });
  });
});

// Bunny's token: base64url of the SHA-256 of the hashable string, without padding.
function createHmacFree(text: string) {
  return createHash('sha256').update(text).digest('base64url');
}

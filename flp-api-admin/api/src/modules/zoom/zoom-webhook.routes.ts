import { createHmac, timingSafeEqual } from 'node:crypto';
import { desc, eq, sql } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import type { Db } from '../../db/client.js';
import { classRecordings, liveClasses } from '../../db/schema/index.js';
import { AppError } from '../../lib/errors.js';

const MAX_AGE_S = 5 * 60;

// The recording students should watch: screen share with the speaker, else the best camera view.
const PREFERRED_VIEWS = [
  'shared_screen_with_speaker_view',
  'shared_screen_with_speaker_view(CC)',
  'active_speaker',
  'speaker_view',
  'shared_screen_with_gallery_view',
  'gallery_view',
  'shared_screen',
];

interface RecordingFile {
  id?: unknown;
  file_type?: unknown;
  recording_type?: unknown;
  download_url?: unknown;
  recording_start?: unknown;
  recording_end?: unknown;
  file_size?: unknown;
}

function sign(secret: string, text: string) {
  return createHmac('sha256', secret).update(text).digest('hex');
}

function sameText(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

const dateOrNull = (value: unknown) => (typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? new Date(value) : null);

// Zoom webhooks (Phase 3): cloud recordings of class meetings. Signed over the raw body.
export const zoomWebhookRoutes: FastifyPluginAsync<{ db: Db; secret?: string }> = async (app, { db, secret }) => {
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (request, body, done) => {
    request.rawBody = body as string;
    try {
      done(null, JSON.parse(body as string));
    } catch (err) {
      done(err as Error, undefined);
    }
  });

  app.post('/v1/webhooks/zoom', async (request) => {
    if (!secret) throw new AppError(503, 'WEBHOOK_NOT_CONFIGURED', 'Zoom webhooks are not set up');
    const timestamp = request.headers['x-zm-request-timestamp'];
    const signature = request.headers['x-zm-signature'];
    const raw = request.rawBody;
    const fresh = typeof timestamp === 'string' && Math.abs(Date.now() / 1000 - Number(timestamp)) <= MAX_AGE_S;
    if (!fresh || typeof signature !== 'string' || !raw || !sameText(signature, `v0=${sign(secret, `v0:${timestamp}:${raw}`)}`)) {
      throw new AppError(401, 'INVALID_SIGNATURE', 'Invalid webhook signature');
    }

    const event = request.body as {
      event?: string;
      download_token?: string;
      payload?: { plainToken?: string; object?: { id?: unknown; start_time?: unknown; recording_files?: RecordingFile[] } };
    };

    if (event.event === 'endpoint.url_validation' && typeof event.payload?.plainToken === 'string') {
      const plainToken = event.payload.plainToken;
      return { plainToken, encryptedToken: sign(secret, plainToken) };
    }

    if (event.event !== 'recording.completed') return { ok: true };
    const meeting = event.payload?.object;
    if (meeting?.id === undefined || meeting.id === null) return { ok: true };

    // The class for this meeting; a reused meeting ID picks the occurrence nearest the recording.
    const startedAt = dateOrNull(meeting.start_time) ?? new Date();
    const [liveClass] = await db
      .select({ id: liveClasses.id })
      .from(liveClasses)
      .where(eq(liveClasses.zoomMeetingId, String(meeting.id)))
      .orderBy(desc(sql`-abs(extract(epoch from ${liveClasses.startsAt} - ${startedAt.toISOString()}::timestamptz))`))
      .limit(1);
    if (!liveClass) {
      request.log.info({ meetingId: meeting.id }, 'Recording for a meeting that is not an FLP class');
      return { ok: true };
    }

    const mp4s = (meeting.recording_files ?? []).filter(
      (f) => f.file_type === 'MP4' && typeof f.id === 'string' && typeof f.download_url === 'string',
    );
    const view = PREFERRED_VIEWS.find((v) => mp4s.some((f) => f.recording_type === v)) ?? mp4s[0]?.recording_type;
    const files = mp4s.filter((f) => f.recording_type === view);
    const token = typeof event.download_token === 'string' ? event.download_token : null;

    if (files.length) {
      await db
        .insert(classRecordings)
        .values(
          files.map((f) => ({
            liveClassId: liveClass.id,
            zoomFileId: f.id as string,
            recordingType: String(f.recording_type ?? 'MP4'),
            downloadUrl: token ? `${f.download_url}?access_token=${token}` : (f.download_url as string),
            startedAt: dateOrNull(f.recording_start),
            endedAt: dateOrNull(f.recording_end),
            fileSize: typeof f.file_size === 'number' ? f.file_size : null,
          })),
        )
        .onConflictDoNothing({ target: classRecordings.zoomFileId });
    }
    return { ok: true };
  });
};

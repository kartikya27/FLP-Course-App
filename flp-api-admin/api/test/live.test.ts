import { jwtVerify } from 'jose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createZoomSigner } from '../src/modules/live/zoom.js';
import { createTestContext, type TestContext } from './helpers/app.js';
import { createCourse, createLiveClass, createStudent, enroll, minutesFromNow } from './helpers/factories.js';
import { resetDb } from './setup/db.js';

const SDK_SECRET = 'zoom-sdk-secret';

describe('live classes', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestContext({ zoom: createZoomSigner({ sdkKey: 'zoom-sdk-key', sdkSecret: SDK_SECRET }) });
  });

  beforeEach(async () => {
    await resetDb(ctx.db);
  });

  afterAll(async () => {
    await ctx.close();
  });

  const get = (url: string, headers: Record<string, string>) => ctx.app.inject({ method: 'GET', url, headers });
  const join = (id: string, headers: Record<string, string>) =>
    ctx.app.inject({ method: 'POST', url: `/v1/live-classes/${id}/join`, headers });

  it('lists upcoming classes in time order, with access and join flags', async () => {
    const student = await createStudent(ctx);
    const { course } = await createCourse(ctx.db, { title: 'Host course' });
    await enroll(ctx.db, { userId: student.id, courseId: course.id });
    await createLiveClass(ctx.db, { courseId: course.id, title: 'Tomorrow', startsAt: minutesFromNow(24 * 60) });
    await createLiveClass(ctx.db, { courseId: course.id, title: 'Live now', startsAt: minutesFromNow(-5) });
    const assigned = await createLiveClass(ctx.db, { title: 'Assigned', startsAt: minutesFromNow(120), pricePaise: 49900 });
    await enroll(ctx.db, { userId: student.id, liveClassId: assigned.id });
    await createLiveClass(ctx.db, { courseId: course.id, title: 'Finished', startsAt: minutesFromNow(-300) });

    const res = (await get('/v1/live-classes', student.headers)).json();

    expect(res.map((c: { title: string }) => c.title)).toEqual(['Live now', 'Assigned', 'Tomorrow']);
    expect(res[0]).toMatchObject({ status: 'live', hasAccess: true, canJoin: true, course: { title: 'Host course' } });
    expect(res[1]).toMatchObject({ hasAccess: true, canJoin: false, course: null });
    expect(res[2]).toMatchObject({ status: 'scheduled', hasAccess: true, canJoin: false });
    expect(res[0]).not.toHaveProperty('zoomPasscode');
  });

  it('hides classes of courses the student has not bought, and classes not assigned to them', async () => {
    const student = await createStudent(ctx);
    const { course: mine } = await createCourse(ctx.db, { title: 'Mine' });
    const { course: other } = await createCourse(ctx.db, { title: 'Other' });
    await enroll(ctx.db, { userId: student.id, courseId: mine.id });
    await enroll(ctx.db, { userId: student.id, courseId: other.id, expiresAt: minutesFromNow(-5) });
    await createLiveClass(ctx.db, { courseId: mine.id, title: 'Mine class', startsAt: minutesFromNow(60) });
    const otherClass = await createLiveClass(ctx.db, { courseId: other.id, title: 'Expired course class', startsAt: minutesFromNow(60) });
    await createLiveClass(ctx.db, { title: 'Someone else’s class', startsAt: minutesFromNow(60), pricePaise: 100 });

    const list = (await get('/v1/live-classes', student.headers)).json();
    const detail = await get(`/v1/live-classes/${otherClass.id}`, student.headers);

    expect(list.map((c: { title: string }) => c.title)).toEqual(['Mine class']);
    expect(detail.statusCode).toBe(404);
  });

  it('lists past classes the student had access to', async () => {
    const student = await createStudent(ctx);
    const { course } = await createCourse(ctx.db);
    await enroll(ctx.db, { userId: student.id, courseId: course.id });
    await createLiveClass(ctx.db, { courseId: course.id, title: 'Mine, past', startsAt: minutesFromNow(-300) });
    await createLiveClass(ctx.db, { title: 'Not mine, past', startsAt: minutesFromNow(-300), pricePaise: 100 });

    const res = (await get('/v1/live-classes?scope=past', student.headers)).json();

    expect(res.map((c: { title: string }) => c.title)).toEqual(['Mine, past']);
  });

  it('refuses to join a class not meant for the student (it is hidden from them)', async () => {
    const student = await createStudent(ctx);
    const c = await createLiveClass(ctx.db, { startsAt: minutesFromNow(-5), zoomMeetingId: '123' });

    const res = await join(c.id, student.headers);

    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ error: { code: 'LIVE_CLASS_NOT_FOUND' } });
  });

  it('opens joining 10 minutes before the start and closes it at the end', async () => {
    const student = await createStudent(ctx);
    const early = await createLiveClass(ctx.db, { startsAt: minutesFromNow(15), zoomMeetingId: '1' });
    const over = await createLiveClass(ctx.db, { startsAt: minutesFromNow(-61), durationMinutes: 60, zoomMeetingId: '2' });
    await enroll(ctx.db, { userId: student.id, liveClassId: early.id });
    await enroll(ctx.db, { userId: student.id, liveClassId: over.id });

    const tooEarly = await join(early.id, student.headers);
    const tooLate = await join(over.id, student.headers);

    expect(tooEarly.statusCode).toBe(409);
    expect(tooEarly.json()).toMatchObject({ error: { code: 'JOIN_NOT_OPEN' } });
    expect(tooLate.statusCode).toBe(409);
    expect(tooLate.json()).toMatchObject({ error: { code: 'CLASS_OVER' } });
  });

  it('refuses a cancelled class', async () => {
    const student = await createStudent(ctx);
    const c = await createLiveClass(ctx.db, { startsAt: minutesFromNow(-5), status: 'cancelled', zoomMeetingId: '1' });
    await enroll(ctx.db, { userId: student.id, liveClassId: c.id });

    const res = await join(c.id, student.headers);

    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ error: { code: 'CLASS_CANCELLED' } });
  });

  it('answers 503 when the class has no Zoom meeting yet', async () => {
    const student = await createStudent(ctx);
    const c = await createLiveClass(ctx.db, { startsAt: minutesFromNow(-5) });
    await enroll(ctx.db, { userId: student.id, liveClassId: c.id });

    const res = await join(c.id, student.headers);

    expect(res.statusCode).toBe(503);
    expect(res.json()).toMatchObject({ error: { code: 'LIVE_NOT_CONFIGURED' } });
  });

  it('gives an enrolled student a Meeting SDK signature for the meeting', async () => {
    const student = await createStudent(ctx, { fullName: 'Asha Verma' });
    const { course } = await createCourse(ctx.db);
    await enroll(ctx.db, { userId: student.id, courseId: course.id });
    const c = await createLiveClass(ctx.db, {
      courseId: course.id,
      startsAt: minutesFromNow(5),
      zoomMeetingId: '987654321',
      zoomPasscode: 'secret-pass',
    });

    const res = await join(c.id, student.headers);

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body).toMatchObject({
      meetingNumber: '987654321',
      passcode: 'secret-pass',
      sdkKey: 'zoom-sdk-key',
      displayName: 'Asha Verma',
    });
    const { payload } = await jwtVerify(body.signature, new TextEncoder().encode(SDK_SECRET));
    expect(payload).toMatchObject({ sdkKey: 'zoom-sdk-key', mn: '987654321', role: 0 });
  });
});

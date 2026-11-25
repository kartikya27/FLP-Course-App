import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { liveClasses } from '../src/db/schema/index.js';
import { endOverdueClasses } from '../src/jobs/end-classes.js';
import { createTestContext, type TestContext } from './helpers/app.js';
import { createFakeZoom, type FakeZoom } from './helpers/fakes.js';
import {
  createAdmin,
  createCourse,
  createLiveClass,
  createStudent,
  createTeacher,
  enroll,
  minutesFromNow,
  type TestTeacher,
  type TestUser,
} from './helpers/factories.js';
import { resetDb } from './setup/db.js';

describe('live classes: Zoom meetings and class time', () => {
  let ctx: TestContext;
  let zoom: FakeZoom;
  let admin: TestUser;
  let teacher: TestTeacher;

  beforeAll(async () => {
    zoom = createFakeZoom();
    ctx = await createTestContext({ zoomApi: zoom });
  });

  beforeEach(async () => {
    await resetDb(ctx.db);
    zoom.reset();
    admin = await createAdmin(ctx);
    teacher = await createTeacher(ctx, { fullName: 'Meera Kapoor', zoomUser: 'meera@zoom.flp.test' });
  });

  afterAll(async () => {
    await ctx.close();
  });

  const call = (user: TestUser, method: string, url: string, payload?: object) =>
    ctx.app.inject({ method: method as 'GET', url, headers: user.headers, payload });

  async function scheduleWithZoom(overrides: object = {}) {
    const { course } = await createCourse(ctx.db);
    const res = await call(admin, 'POST', '/v1/admin/live-classes', {
      title: 'Pricing basics',
      teacherId: teacher.teacherId,
      startsAt: minutesFromNow(60).toISOString(),
      durationMinutes: 60,
      courseId: course.id,
      autoZoom: true,
      ...overrides,
    });
    return { res, course };
  }

  it('creates the Zoom meeting under the teacher’s Zoom user when scheduling', async () => {
    const { res } = await scheduleWithZoom();

    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({
      instructorName: 'Meera Kapoor',
      teacher: { id: teacher.teacherId, fullName: 'Meera Kapoor' },
      zoomMeetingId: '900000001',
      zoomJoinUrl: 'https://zoom.us/j/900000001',
      hasZoomPasscode: true,
    });
    expect(zoom.created).toEqual([expect.objectContaining({ host: 'meera@zoom.flp.test', topic: 'Pricing basics', durationMinutes: 60 })]);
  });

  it('moves the Zoom meeting with the class, and deletes it when the class is cancelled', async () => {
    const created = (await scheduleWithZoom()).res.json();
    const later = minutesFromNow(180);

    await call(admin, 'PATCH', `/v1/admin/live-classes/${created.id}`, { startsAt: later.toISOString(), durationMinutes: 90 });
    await call(admin, 'POST', `/v1/admin/live-classes/${created.id}/cancel`);

    expect(zoom.updated).toEqual([
      { meetingId: '900000001', changes: expect.objectContaining({ startsAt: later, durationMinutes: 90 }) },
    ]);
    expect(zoom.deleted).toEqual(['900000001']);
  });

  it('gives the class teacher (and an admin) a fresh host link, and nobody else', async () => {
    const created = (await scheduleWithZoom()).res.json();
    const other = await createTeacher(ctx, { fullName: 'Other Teacher' });
    const student = await createStudent(ctx);

    const mine = await call(teacher, 'GET', `/v1/staff/live-classes/${created.id}/start`);
    const asAdmin = await call(admin, 'GET', `/v1/staff/live-classes/${created.id}/start`);

    expect(mine.statusCode).toBe(200);
    expect(mine.json()).toEqual({ startUrl: 'https://zoom.us/s/900000001?zak=host-token' });
    expect(asAdmin.statusCode).toBe(200);
    expect((await call(other, 'GET', `/v1/staff/live-classes/${created.id}/start`)).statusCode).toBe(403);
    expect((await call(student, 'GET', `/v1/staff/live-classes/${created.id}/start`)).statusCode).toBe(403);
  });

  it('lets students join until the end time, extended by the teacher, and not after', async () => {
    const student = await createStudent(ctx);
    const c = await createLiveClass(ctx.db, {
      startsAt: minutesFromNow(-55),
      durationMinutes: 60,
      zoomMeetingId: '555',
      teacherId: teacher.teacherId,
    });
    await enroll(ctx.db, { userId: student.id, liveClassId: c.id });

    const extended = await call(teacher, 'POST', `/v1/staff/live-classes/${c.id}/extend`, { minutes: 15 });
    expect(extended.statusCode).toBe(200);
    expect(extended.json()).toMatchObject({ extendedMinutes: 15 });
    const detail = (await call(student, 'GET', `/v1/live-classes/${c.id}`)).json();
    expect(new Date(detail.endsAt).getTime()).toBe(c.startsAt.getTime() + 75 * 60_000);

    await ctx.db.update(liveClasses).set({ startsAt: minutesFromNow(-80) }).where(eq(liveClasses.id, c.id));
    const late = await call(student, 'POST', `/v1/live-classes/${c.id}/join`);
    expect(late.statusCode).toBe(409);
    expect(late.json().error.code).toBe('CLASS_OVER');
    const tooLate = await call(teacher, 'POST', `/v1/staff/live-classes/${c.id}/extend`, { minutes: 15 });
    expect(tooLate.statusCode).toBe(409);
  });

  it('caps extensions at three hours in total', async () => {
    const c = await createLiveClass(ctx.db, { startsAt: minutesFromNow(-10), teacherId: teacher.teacherId });

    for (let i = 0; i < 3; i++) {
      expect((await call(teacher, 'POST', `/v1/staff/live-classes/${c.id}/extend`, { minutes: 60 })).statusCode).toBe(200);
    }
    const over = await call(teacher, 'POST', `/v1/staff/live-classes/${c.id}/extend`, { minutes: 5 });

    expect(over.statusCode).toBe(409);
    expect(over.json().error.code).toBe('EXTENSION_LIMIT');
  });

  it('ends a class early, with its Zoom meeting, and then refuses to join', async () => {
    const { res } = await scheduleWithZoom({ startsAt: minutesFromNow(5).toISOString() });
    const created = res.json();
    const student = await createStudent(ctx);
    await enroll(ctx.db, { userId: student.id, courseId: created.course.id });

    const ended = await call(teacher, 'POST', `/v1/staff/live-classes/${created.id}/end`);

    expect(ended.statusCode).toBe(200);
    expect(ended.json()).toMatchObject({ status: 'ended' });
    expect(zoom.ended).toEqual(['900000001']);
    expect((await call(student, 'POST', `/v1/live-classes/${created.id}/join`)).json().error.code).toBe('CLASS_OVER');
  });

  it('ends every overdue class once, closing the Zoom meetings it created', async () => {
    const overdue = await createLiveClass(ctx.db, { startsAt: minutesFromNow(-70), durationMinutes: 60, zoomMeetingId: '111', zoomJoinUrl: 'https://zoom.us/j/111' });
    const manual = await createLiveClass(ctx.db, { startsAt: minutesFromNow(-70), durationMinutes: 60, zoomMeetingId: '222' });
    const extended = await createLiveClass(ctx.db, { startsAt: minutesFromNow(-70), durationMinutes: 60, extendedMinutes: 30 });
    const cancelled = await createLiveClass(ctx.db, { startsAt: minutesFromNow(-70), status: 'cancelled' });

    expect(await endOverdueClasses({ db: ctx.db, zoom })).toBe(2);
    expect(await endOverdueClasses({ db: ctx.db, zoom })).toBe(0);

    const status = async (id: string) => (await ctx.db.select().from(liveClasses).where(eq(liveClasses.id, id)))[0]!.status;
    expect(await status(overdue.id)).toBe('ended');
    expect(await status(manual.id)).toBe('ended');
    expect(await status(extended.id)).toBe('scheduled');
    expect(await status(cancelled.id)).toBe('cancelled');
    expect(zoom.ended).toEqual(['111']);
  });

  it('refuses automatic Zoom meetings when Zoom is not connected', async () => {
    const plain = await createTestContext();
    try {
      const a = await createAdmin(plain);
      const t = await createTeacher(plain);
      const { course } = await createCourse(plain.db);
      const res = await plain.app.inject({
        method: 'POST',
        url: '/v1/admin/live-classes',
        headers: a.headers,
        payload: { title: 'x class', teacherId: t.teacherId, startsAt: minutesFromNow(60).toISOString(), durationMinutes: 60, courseId: course.id, autoZoom: true },
      });

      expect(res.statusCode).toBe(503);
      expect(res.json().error.code).toBe('ZOOM_NOT_CONFIGURED');
    } finally {
      await plain.close();
    }
  });
});

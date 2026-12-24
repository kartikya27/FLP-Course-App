import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestContext, type TestContext } from './helpers/app.js';
import { createAdmin, createCourse, createLiveClass, createStudent, enroll, minutesFromNow, type TestUser } from './helpers/factories.js';
import { resetDb } from './setup/db.js';

describe('admin: live classes', () => {
  let ctx: TestContext;
  let admin: TestUser;

  beforeAll(async () => {
    ctx = await createTestContext();
  });

  beforeEach(async () => {
    await resetDb(ctx.db);
    admin = await createAdmin(ctx);
  });

  afterAll(async () => {
    await ctx.close();
  });

  const call = (method: string, url: string, payload?: object) =>
    ctx.app.inject({ method: method as 'GET', url, headers: admin.headers, payload });
  const base = { title: 'Weekly Q&A', description: 'Ask anything', instructorName: 'Meera Kapoor', durationMinutes: 60 };

  it('schedules a class for a course and a priced standalone class', async () => {
    const { course } = await createCourse(ctx.db);

    const withCourse = await call('POST', '/v1/admin/live-classes', { ...base, courseId: course.id, startsAt: minutesFromNow(120).toISOString() });
    const standalone = await call('POST', '/v1/admin/live-classes', { ...base, pricePaise: 49900, startsAt: minutesFromNow(240).toISOString(), zoomMeetingId: '123456789', zoomPasscode: 'abc' });

    expect(withCourse.statusCode).toBe(201);
    expect(withCourse.json()).toMatchObject({ course: { id: course.id }, pricePaise: null, status: 'scheduled' });
    expect(standalone.json()).toMatchObject({ course: null, pricePaise: 49900, zoomMeetingId: '123456789', hasZoomPasscode: true });
  });

  it('needs a course or a price, and a start time in the future', async () => {
    const noPrice = await call('POST', '/v1/admin/live-classes', { ...base, startsAt: minutesFromNow(60).toISOString() });
    const past = await call('POST', '/v1/admin/live-classes', { ...base, pricePaise: 100, startsAt: minutesFromNow(-60).toISOString() });

    expect(noPrice.statusCode).toBe(400);
    expect(past.statusCode).toBe(400);
  });

  it('lists upcoming classes with how many students are booked', async () => {
    const student = await createStudent(ctx);
    const { course } = await createCourse(ctx.db);
    await enroll(ctx.db, { userId: student.id, courseId: course.id });
    await createLiveClass(ctx.db, { courseId: course.id, title: 'Course class', startsAt: minutesFromNow(60) });
    await createLiveClass(ctx.db, { title: 'Old', startsAt: minutesFromNow(-600) });

    const upcoming = (await call('GET', '/v1/admin/live-classes')).json();
    const past = (await call('GET', '/v1/admin/live-classes?scope=past')).json();

    expect(upcoming.map((c: { title: string }) => c.title)).toEqual(['Course class']);
    expect(upcoming[0].bookedCount).toBe(1);
    expect(past.map((c: { title: string }) => c.title)).toEqual(['Old']);
  });

  it('moves and cancels a class', async () => {
    const c = await createLiveClass(ctx.db, { startsAt: minutesFromNow(60) });
    const later = minutesFromNow(180).toISOString();

    const moved = await call('PATCH', `/v1/admin/live-classes/${c.id}`, { startsAt: later, title: 'Moved' });
    const cancelled = await call('POST', `/v1/admin/live-classes/${c.id}/cancel`);

    expect(moved.json()).toMatchObject({ title: 'Moved', startsAt: later });
    expect(cancelled.json()).toMatchObject({ status: 'cancelled' });
  });
});

import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { batches, courses, liveClasses, profiles, teachers } from '../src/db/schema/index.js';
import { createTestContext, type TestContext } from './helpers/app.js';
import { createFakeZoom, type FakeZoom } from './helpers/fakes.js';
import {
  addMember,
  createAdmin,
  createBatch,
  createCourse,
  createLiveClass,
  createPaidOrder,
  createStudent,
  createTeacher,
  enroll,
  type TestUser,
} from './helpers/factories.js';
import { resetDb } from './setup/db.js';

describe('admin: deleting things', () => {
  let ctx: TestContext;
  let zoom: FakeZoom;
  let admin: TestUser;

  beforeAll(async () => {
    zoom = createFakeZoom();
    ctx = await createTestContext({ zoomApi: zoom });
  });

  beforeEach(async () => {
    await resetDb(ctx.db);
    zoom.reset();
    admin = await createAdmin(ctx);
  });

  afterAll(async () => {
    await ctx.close();
  });

  const del = (url: string, user: TestUser = admin) => ctx.app.inject({ method: 'DELETE', url, headers: user.headers });
  const exists = async (table: typeof courses | typeof liveClasses | typeof batches | typeof teachers, id: string) =>
    (await ctx.db.select({ id: table.id }).from(table).where(eq(table.id, id))).length > 0;

  it('deletes a course nobody paid for, with its lessons, classes and their Zoom meetings', async () => {
    const { course } = await createCourse(ctx.db);
    const student = await createStudent(ctx);
    await enroll(ctx.db, { userId: student.id, courseId: course.id });
    const c = await createLiveClass(ctx.db, { courseId: course.id, zoomMeetingId: '77', zoomJoinUrl: 'https://zoom.us/j/77' });

    const res = await del(`/v1/admin/courses/${course.id}`);

    expect(res.statusCode).toBe(200);
    expect(await exists(courses, course.id)).toBe(false);
    expect(await exists(liveClasses, c.id)).toBe(false);
    expect(zoom.deleted).toEqual(['77']);
  });

  it('refuses to delete a course someone paid for', async () => {
    const { course } = await createCourse(ctx.db);
    const student = await createStudent(ctx);
    await createPaidOrder(ctx.db, { userId: student.id, courseId: course.id, amountPaise: 99900 });

    const res = await del(`/v1/admin/courses/${course.id}`);

    expect(res.statusCode).toBe(409);
    expect(res.json().error).toMatchObject({ code: 'HAS_PAYMENTS', message: expect.stringContaining('archive') });
    expect(await exists(courses, course.id)).toBe(true);
  });

  it('deletes a live class and its Zoom meeting', async () => {
    const c = await createLiveClass(ctx.db, { zoomMeetingId: '88', zoomJoinUrl: 'https://zoom.us/j/88' });

    expect((await del(`/v1/admin/live-classes/${c.id}`)).statusCode).toBe(200);

    expect(await exists(liveClasses, c.id)).toBe(false);
    expect(zoom.deleted).toEqual(['88']);
  });

  it('deletes a batch with its classes, members and chat', async () => {
    const teacher = await createTeacher(ctx);
    const batch = await createBatch(ctx.db, { teacherId: teacher.teacherId });
    const student = await createStudent(ctx);
    await addMember(ctx.db, batch.id, student.id);
    const session = await createLiveClass(ctx.db, { batchId: batch.id, zoomMeetingId: '99', zoomJoinUrl: 'https://zoom.us/j/99' });

    expect((await del(`/v1/admin/batches/${batch.id}`)).statusCode).toBe(200);

    expect(await exists(batches, batch.id)).toBe(false);
    expect(await exists(liveClasses, session.id)).toBe(false);
    expect(zoom.deleted).toEqual(['99']);
  });

  it('deletes a teacher and their login, but not one who still has a batch', async () => {
    const busy = await createTeacher(ctx, { fullName: 'Busy Teacher' });
    await createBatch(ctx.db, { teacherId: busy.teacherId });
    const free = await createTeacher(ctx, { fullName: 'Free Teacher' });
    const { course } = await createCourse(ctx.db, { teacherId: free.teacherId });

    const refused = await del(`/v1/admin/teachers/${busy.teacherId}`);
    const done = await del(`/v1/admin/teachers/${free.teacherId}`);

    expect(refused.statusCode).toBe(409);
    expect(refused.json().error.code).toBe('TEACHER_HAS_BATCHES');
    expect(done.statusCode).toBe(200);
    expect(await exists(teachers, free.teacherId)).toBe(false);
    expect(await ctx.db.select().from(profiles).where(eq(profiles.id, free.id))).toEqual([]);
    const [kept] = await ctx.db.select().from(courses).where(eq(courses.id, course.id));
    expect(kept!.teacherId).toBeNull();
  });

  it('deletes a student without payments, with their login; refuses one who paid', async () => {
    const plain = await createStudent(ctx, { fullName: 'Ravi Kumar' });
    const payer = await createStudent(ctx, { fullName: 'Asha Verma' });
    const { course } = await createCourse(ctx.db);
    await createPaidOrder(ctx.db, { userId: payer.id, courseId: course.id, amountPaise: 99900 });

    const done = await del(`/v1/admin/students/${plain.id}`);
    const refused = await del(`/v1/admin/students/${payer.id}`);

    expect(done.statusCode).toBe(200);
    const left = await ctx.db.execute<{ n: number }>(sql`select count(*)::int as n from auth.users where id = ${plain.id}`);
    expect(left[0]!.n).toBe(0);
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error).toMatchObject({ code: 'HAS_PAYMENTS', message: expect.stringContaining('Block') });
  });

  it('does not delete an admin through the students route, and keeps non-admins out', async () => {
    const other = await createAdmin(ctx, 'Other Admin');
    const student = await createStudent(ctx);
    const { course } = await createCourse(ctx.db);

    expect((await del(`/v1/admin/students/${other.id}`)).statusCode).toBe(404);
    expect((await del(`/v1/admin/courses/${course.id}`, student)).statusCode).toBe(403);
  });
});

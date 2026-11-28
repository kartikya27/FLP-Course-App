import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestContext, type TestContext } from './helpers/app.js';
import { addMember, createBatch, createCourse, createStudent, createTeacher, enroll } from './helpers/factories.js';
import { resetDb } from './setup/db.js';

describe('what teachers see and do', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestContext();
  });
  beforeEach(async () => {
    await resetDb(ctx.db);
  });
  afterAll(async () => {
    await ctx.close();
  });

  const get = (url: string, headers: Record<string, string>) => ctx.app.inject({ method: 'GET', url, headers });
  const post = (url: string, headers: Record<string, string>, payload: object) =>
    ctx.app.inject({ method: 'POST', url, headers, payload });

  it('does not give a teacher the phone numbers of batch students', async () => {
    const teacher = await createTeacher(ctx);
    const batch = await createBatch(ctx.db, { teacherId: teacher.teacherId });
    const student = await createStudent(ctx, { phone: '+919876500041' });
    await addMember(ctx.db, batch.id, student.id);

    const res = await get(`/v1/staff/batches/${batch.id}`, teacher.headers);

    expect(res.statusCode).toBe(200);
    expect(res.json().members).toEqual([expect.objectContaining({ fullName: 'Asha Verma', phone: null })]);
    expect(res.body).not.toContain('9876500041');
  });

  it('lets the course teacher list and answer its doubts, which marks them answered', async () => {
    const teacher = await createTeacher(ctx, { fullName: 'Meera Kapoor' });
    const { course } = await createCourse(ctx.db, { teacherId: teacher.teacherId });
    const { course: other } = await createCourse(ctx.db, { title: 'Someone else’s course' });
    const student = await createStudent(ctx);
    await enroll(ctx.db, { userId: student.id, courseId: course.id });
    await enroll(ctx.db, { userId: student.id, courseId: other.id });
    const mine = (
      await post(`/v1/courses/${course.id}/doubts`, student.headers, { title: 'How to price?', body: 'I am not sure how to price it.' })
    ).json();
    const notMine = (
      await post(`/v1/courses/${other.id}/doubts`, student.headers, { title: 'Other doubt', body: 'A question for another teacher.' })
    ).json();

    const list = await get('/v1/staff/doubts', teacher.headers);
    const reply = await post(`/v1/doubts/${mine.id}/replies`, teacher.headers, { body: 'Start from your costs.' });
    const thread = (await get(`/v1/doubts/${mine.id}`, student.headers)).json();
    const otherThread = await get(`/v1/doubts/${notMine.id}`, teacher.headers);

    expect(list.json().map((d: { id: string }) => d.id)).toEqual([mine.id]);
    expect(reply.statusCode).toBe(201);
    expect(thread.status).toBe('answered');
    expect(thread.replies).toEqual([
      expect.objectContaining({ body: 'Start from your costs.', author: { displayName: 'Meera Kapoor', isStaff: true } }),
    ]);
    expect(otherThread.statusCode).toBe(403);
  });

  it('lets a batch teacher answer doubts of the batch course', async () => {
    const teacher = await createTeacher(ctx);
    const { course } = await createCourse(ctx.db);
    await createBatch(ctx.db, { teacherId: teacher.teacherId, courseId: course.id });
    const student = await createStudent(ctx);
    await enroll(ctx.db, { userId: student.id, courseId: course.id });
    const doubt = (
      await post(`/v1/courses/${course.id}/doubts`, student.headers, { title: 'Batch doubt', body: 'Something from class today.' })
    ).json();

    const reply = await post(`/v1/doubts/${doubt.id}/replies`, teacher.headers, { body: 'Good question!' });

    expect(reply.statusCode).toBe(201);
  });

  it('keeps students out of the staff doubt list', async () => {
    const student = await createStudent(ctx);

    expect((await get('/v1/staff/doubts', student.headers)).statusCode).toBe(403);
  });
});

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestContext, type TestContext } from './helpers/app.js';
import { createAdmin, createCourse, createStudent, enroll, type TestCourse, type TestUser } from './helpers/factories.js';
import { resetDb } from './setup/db.js';

describe('doubts (public Q&A per course)', () => {
  let ctx: TestContext;
  let course: TestCourse;
  let asha: TestUser;
  let ravi: TestUser;
  let outsider: TestUser;

  beforeAll(async () => {
    ctx = await createTestContext();
  });

  beforeEach(async () => {
    await resetDb(ctx.db);
    course = await createCourse(ctx.db);
    asha = await createStudent(ctx, { fullName: 'Asha Verma', phone: '+919876543210' });
    ravi = await createStudent(ctx, { fullName: 'Ravi' });
    outsider = await createStudent(ctx, { fullName: 'Not Enrolled' });
    await enroll(ctx.db, { userId: asha.id, courseId: course.course.id });
    await enroll(ctx.db, { userId: ravi.id, courseId: course.course.id });
  });

  afterAll(async () => {
    await ctx.close();
  });

  const ask = (user: TestUser, payload: object, courseId = course.course.id) =>
    ctx.app.inject({ method: 'POST', url: `/v1/courses/${courseId}/doubts`, headers: user.headers, payload });
  const list = (user: TestUser, query = '') =>
    ctx.app.inject({ method: 'GET', url: `/v1/courses/${course.course.id}/doubts${query}`, headers: user.headers });
  const reply = (user: TestUser, doubtId: string, body: string) =>
    ctx.app.inject({ method: 'POST', url: `/v1/doubts/${doubtId}/replies`, headers: user.headers, payload: { body } });
  const valid = { title: 'How do I start?', body: 'I am stuck at the first step of the plan.' };

  it('lets an enrolled student ask, and every enrolled student see it', async () => {
    const created = await ask(asha, { ...valid, lessonId: course.lessons[1]!.id });

    expect(created.statusCode).toBe(201);
    const seen = (await list(ravi)).json();
    expect(seen.items).toHaveLength(1);
    expect(seen.items[0]).toMatchObject({
      title: 'How do I start?',
      status: 'open',
      replyCount: 0,
      isMine: false,
      author: { displayName: 'Asha V.', isStaff: false },
      lesson: { id: course.lessons[1]!.id, title: 'Your first step' },
    });
    expect(JSON.stringify(seen)).not.toContain('9876543210');
  });

  it('keeps students without the course out', async () => {
    await ask(asha, valid);

    const read = await list(outsider);
    const write = await ask(outsider, valid);

    expect(read.statusCode).toBe(403);
    expect(read.json()).toMatchObject({ error: { code: 'NO_ACCESS' } });
    expect(write.statusCode).toBe(403);
  });

  it('keeps students without the course out of a single doubt and its replies', async () => {
    const id = (await ask(asha, valid)).json().id;

    const read = await ctx.app.inject({ method: 'GET', url: `/v1/doubts/${id}`, headers: outsider.headers });
    const write = await reply(outsider, id, 'Let me in');

    expect(read.statusCode).toBe(403);
    expect(write.statusCode).toBe(403);
  });

  it('marks a doubt answered when the FLP team replies, and badges the reply', async () => {
    const admin = await createAdmin(ctx, 'Meera Kapoor');
    const id = (await ask(asha, valid)).json().id;

    await reply(ravi, id, 'Same question here');
    await reply(admin, id, 'Start with lesson two.');
    const detail = (await ctx.app.inject({ method: 'GET', url: `/v1/doubts/${id}`, headers: asha.headers })).json();

    expect(detail).toMatchObject({ status: 'answered', isMine: true, body: valid.body });
    expect(detail.replies).toEqual([
      expect.objectContaining({ body: 'Same question here', author: { displayName: 'Ravi', isStaff: false } }),
      expect.objectContaining({ body: 'Start with lesson two.', author: { displayName: 'Meera Kapoor', isStaff: true } }),
    ]);
    expect((await list(asha)).json().items[0]).toMatchObject({ status: 'answered', replyCount: 2 });
  });

  it('stays open when only students reply', async () => {
    const id = (await ask(asha, valid)).json().id;

    await reply(ravi, id, 'I think it is lesson two');

    expect((await list(asha)).json().items[0].status).toBe('open');
  });

  it('filters to my doubts and orders by latest activity', async () => {
    const first = (await ask(asha, { ...valid, title: 'First doubt' })).json().id;
    await ask(ravi, { ...valid, title: 'Second doubt' });
    await reply(ravi, first, 'Bumping this');

    const all = (await list(asha)).json().items.map((d: { title: string }) => d.title);
    const mine = (await list(asha, '?filter=mine')).json().items.map((d: { title: string }) => d.title);

    expect(all).toEqual(['First doubt', 'Second doubt']);
    expect(mine).toEqual(['First doubt']);
  });

  it('validates the title, details and lesson', async () => {
    const { lessons: otherLessons } = await createCourse(ctx.db);

    const shortTitle = await ask(asha, { ...valid, title: 'Hi' });
    const shortBody = await ask(asha, { ...valid, body: 'Help' });
    const foreignLesson = await ask(asha, { ...valid, lessonId: otherLessons[0]!.id });
    const emptyReply = await reply(asha, (await ask(asha, valid)).json().id, '   ');

    expect(shortTitle.statusCode).toBe(400);
    expect(shortBody.statusCode).toBe(400);
    expect(foreignLesson.statusCode).toBe(400);
    expect(foreignLesson.json()).toMatchObject({ error: { message: 'That lesson is not part of this course' } });
    expect(emptyReply.statusCode).toBe(400);
  });

  it('lets admins list open doubts across courses', async () => {
    const admin = await createAdmin(ctx);
    const answeredId = (await ask(asha, { ...valid, title: 'Answered one' })).json().id;
    await ask(asha, { ...valid, title: 'Open one' });
    await reply(admin, answeredId, 'Done');

    const res = await ctx.app.inject({ method: 'GET', url: '/v1/admin/doubts?status=open', headers: admin.headers });
    const asStudent = await ctx.app.inject({ method: 'GET', url: '/v1/admin/doubts', headers: asha.headers });

    expect(res.json().map((d: { title: string }) => d.title)).toEqual(['Open one']);
    expect(res.json()[0]).toMatchObject({ course: { id: course.course.id, title: course.course.title } });
    expect(asStudent.statusCode).toBe(403);
  });
});

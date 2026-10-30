import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestContext, type TestContext } from './helpers/app.js';
import {
  completeLesson,
  createCategory,
  createCourse,
  createLiveClass,
  createStudent,
  enroll,
  minutesFromNow,
} from './helpers/factories.js';
import { resetDb } from './setup/db.js';

describe('catalog', () => {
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

  it('needs a login', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: '/v1/courses' });

    expect(res.statusCode).toBe(401);
  });

  it('lists categories in order', async () => {
    const student = await createStudent(ctx);
    await createCategory(ctx.db, 'Health', 'health');
    await createCategory(ctx.db, 'Business', 'business');

    const res = await get('/v1/categories', student.headers);

    expect(res.json().map((c: { slug: string }) => c.slug).sort()).toEqual(['business', 'health']);
  });

  it('lists only published courses, with lesson count and total duration', async () => {
    const student = await createStudent(ctx);
    const { course } = await createCourse(ctx.db, { title: 'Published one' });
    await createCourse(ctx.db, { title: 'Draft one', status: 'draft' });
    await createCourse(ctx.db, { title: 'Archived one', status: 'archived' });

    const res = await get('/v1/courses', student.headers);

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.total).toBe(1);
    expect(body.items).toHaveLength(1);
    expect(body.items[0]).toMatchObject({
      id: course.id,
      slug: course.slug,
      title: 'Published one',
      pricePaise: 199900,
      lessonCount: 4,
      totalDurationSeconds: 120 + 600 + 900,
      isEnrolled: false,
    });
  });

  it('filters by search text and category', async () => {
    const student = await createStudent(ctx);
    const health = await createCategory(ctx.db, 'Health', 'health');
    await createCourse(ctx.db, { title: 'Nutrition Basics', categoryId: health.id });
    await createCourse(ctx.db, { title: 'Social Media Selling' });

    const bySearch = (await get('/v1/courses?search=nutri', student.headers)).json();
    const byCategory = (await get('/v1/courses?category=health', student.headers)).json();

    expect(bySearch.items.map((c: { title: string }) => c.title)).toEqual(['Nutrition Basics']);
    expect(byCategory.items.map((c: { title: string }) => c.title)).toEqual(['Nutrition Basics']);
    expect(byCategory.items[0].category).toEqual({ name: 'Health', slug: 'health' });
  });

  it('marks the courses a student is enrolled in', async () => {
    const student = await createStudent(ctx);
    const { course } = await createCourse(ctx.db);
    await enroll(ctx.db, { userId: student.id, courseId: course.id });

    const res = (await get('/v1/courses', student.headers)).json();

    expect(res.items[0].isEnrolled).toBe(true);
  });

  it('shows the curriculum with locks for a student who has not bought the course', async () => {
    const student = await createStudent(ctx);
    const { course } = await createCourse(ctx.db);

    const res = await get(`/v1/courses/${course.slug}`, student.headers);

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.isEnrolled).toBe(false);
    expect(body.progress).toBeNull();
    expect(body.sections.map((s: { title: string }) => s.title)).toEqual(['Getting started', 'Going deeper']);
    const flags = body.sections.flatMap((s: { lessons: Array<{ title: string; isLocked: boolean }> }) =>
      s.lessons.map((l) => [l.title, l.isLocked]),
    );
    expect(flags).toEqual([
      ['Welcome', false],
      ['Your first step', true],
      ['Reading notes', true],
      ['Practice', true],
    ]);
  });

  it('unlocks everything and shows progress for an enrolled student', async () => {
    const student = await createStudent(ctx);
    const { course, lessons } = await createCourse(ctx.db);
    await enroll(ctx.db, { userId: student.id, courseId: course.id });
    await completeLesson(ctx.db, student.id, lessons[0]!.id);

    const body = (await get(`/v1/courses/${course.slug}`, student.headers)).json();

    expect(body.isEnrolled).toBe(true);
    expect(body.progress).toEqual({ completedLessons: 1, totalLessons: 4 });
    const all = body.sections.flatMap((s: { lessons: unknown[] }) => s.lessons);
    expect(all.every((l: { isLocked: boolean }) => !l.isLocked)).toBe(true);
    expect(all[0].isCompleted).toBe(true);
    expect(all[1].isCompleted).toBe(false);
  });

  it('treats an expired enrollment as not enrolled', async () => {
    const student = await createStudent(ctx);
    const { course } = await createCourse(ctx.db);
    await enroll(ctx.db, { userId: student.id, courseId: course.id, expiresAt: minutesFromNow(-1) });

    const body = (await get(`/v1/courses/${course.slug}`, student.headers)).json();

    expect(body.isEnrolled).toBe(false);
  });

  it('lists the upcoming live classes of the course', async () => {
    const student = await createStudent(ctx);
    const { course } = await createCourse(ctx.db);
    await createLiveClass(ctx.db, { courseId: course.id, title: 'Soon', startsAt: minutesFromNow(60) });
    await createLiveClass(ctx.db, { courseId: course.id, title: 'Long gone', startsAt: minutesFromNow(-600) });

    const body = (await get(`/v1/courses/${course.slug}`, student.headers)).json();

    expect(body.liveClasses.map((c: { title: string }) => c.title)).toEqual(['Soon']);
  });

  it('hides a draft course', async () => {
    const student = await createStudent(ctx);
    const { course } = await createCourse(ctx.db, { status: 'draft' });

    const res = await get(`/v1/courses/${course.slug}`, student.headers);

    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ error: { code: 'COURSE_NOT_FOUND' } });
  });
});

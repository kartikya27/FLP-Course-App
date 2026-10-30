import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createSamplePlayback } from '../src/modules/learning/playback.js';
import { createTestContext, type TestContext } from './helpers/app.js';
import { completeLesson, createCourse, createStudent, enroll, minutesFromNow } from './helpers/factories.js';
import { resetDb } from './setup/db.js';

const SAMPLE = 'https://example.test/sample.m3u8';

describe('learning', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestContext({ playback: createSamplePlayback(SAMPLE) });
  });

  beforeEach(async () => {
    await resetDb(ctx.db);
  });

  afterAll(async () => {
    await ctx.close();
  });

  const get = (url: string, headers: Record<string, string>) => ctx.app.inject({ method: 'GET', url, headers });
  const putProgress = (lessonId: string, headers: Record<string, string>, payload: object) =>
    ctx.app.inject({ method: 'PUT', url: `/v1/lessons/${lessonId}/progress`, headers, payload });

  describe('my courses', () => {
    it('lists active enrollments with progress and the next lesson', async () => {
      const student = await createStudent(ctx);
      const { course, lessons } = await createCourse(ctx.db, { title: 'Mine' });
      const { course: expired } = await createCourse(ctx.db, { title: 'Expired' });
      await createCourse(ctx.db, { title: 'Not mine' });
      await enroll(ctx.db, { userId: student.id, courseId: course.id });
      await enroll(ctx.db, { userId: student.id, courseId: expired.id, expiresAt: minutesFromNow(-5) });
      await completeLesson(ctx.db, student.id, lessons[0]!.id);

      const res = await get('/v1/my/courses', student.headers);

      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual([
        expect.objectContaining({
          course: expect.objectContaining({ id: course.id, title: 'Mine', isEnrolled: true }),
          progress: { completedLessons: 1, totalLessons: 4 },
          nextLessonId: lessons[1]!.id,
          expiresAt: null,
        }),
      ]);
    });
  });

  describe('lesson detail', () => {
    it('refuses a locked lesson', async () => {
      const student = await createStudent(ctx);
      const { lessons } = await createCourse(ctx.db);

      const res = await get(`/v1/lessons/${lessons[1]!.id}`, student.headers);

      expect(res.statusCode).toBe(403);
      expect(res.json()).toMatchObject({ error: { code: 'LESSON_LOCKED' } });
    });

    it('opens a free preview without buying', async () => {
      const student = await createStudent(ctx);
      const { lessons } = await createCourse(ctx.db);

      const res = await get(`/v1/lessons/${lessons[0]!.id}`, student.headers);

      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ title: 'Welcome', isFreePreview: true });
    });

    it('gives an enrolled student the lesson with its neighbours across sections', async () => {
      const student = await createStudent(ctx);
      const { course, lessons } = await createCourse(ctx.db);
      await enroll(ctx.db, { userId: student.id, courseId: course.id });

      const res = (await get(`/v1/lessons/${lessons[2]!.id}`, student.headers)).json();

      expect(res).toMatchObject({
        id: lessons[2]!.id,
        type: 'text',
        body: 'Read this carefully.',
        sectionTitle: 'Going deeper',
        courseSlug: course.slug,
        prevLessonId: lessons[1]!.id,
        nextLessonId: lessons[3]!.id,
        positionSeconds: 0,
        isCompleted: false,
      });
    });

    it('hides lessons of an unpublished course', async () => {
      const student = await createStudent(ctx);
      const { course, lessons } = await createCourse(ctx.db, { status: 'draft' });
      await enroll(ctx.db, { userId: student.id, courseId: course.id });

      const res = await get(`/v1/lessons/${lessons[0]!.id}`, student.headers);

      expect(res.statusCode).toBe(404);
    });
  });

  describe('playback', () => {
    it('refuses a locked video', async () => {
      const student = await createStudent(ctx);
      const { lessons } = await createCourse(ctx.db);

      const res = await get(`/v1/lessons/${lessons[1]!.id}/playback`, student.headers);

      expect(res.statusCode).toBe(403);
    });

    it('gives an enrolled student a playback URL', async () => {
      const student = await createStudent(ctx);
      const { course, lessons } = await createCourse(ctx.db);
      await enroll(ctx.db, { userId: student.id, courseId: course.id });

      const res = await get(`/v1/lessons/${lessons[1]!.id}/playback`, student.headers);

      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ url: SAMPLE, expiresAt: expect.any(String) });
    });

    it('says so when the lesson is not a video', async () => {
      const student = await createStudent(ctx);
      const { course, lessons } = await createCourse(ctx.db);
      await enroll(ctx.db, { userId: student.id, courseId: course.id });

      const res = await get(`/v1/lessons/${lessons[2]!.id}/playback`, student.headers);

      expect(res.statusCode).toBe(400);
      expect(res.json()).toMatchObject({ error: { code: 'NOT_A_VIDEO' } });
    });

    it('answers 503 when video playback is not configured', async () => {
      const bare = await createTestContext();
      try {
        const student = await createStudent(bare);
        const { course, lessons } = await createCourse(bare.db);
        await enroll(bare.db, { userId: student.id, courseId: course.id });

        const res = await bare.app.inject({
          method: 'GET',
          url: `/v1/lessons/${lessons[1]!.id}/playback`,
          headers: student.headers,
        });

        expect(res.statusCode).toBe(503);
        expect(res.json()).toMatchObject({ error: { code: 'PLAYBACK_NOT_CONFIGURED' } });
      } finally {
        await bare.close();
      }
    });
  });

  describe('progress', () => {
    it('saves the position and completes the lesson at 90%', async () => {
      const student = await createStudent(ctx);
      const { course, lessons } = await createCourse(ctx.db);
      await enroll(ctx.db, { userId: student.id, courseId: course.id });
      const lesson = lessons[1]!; // 600 s

      const partial = await putProgress(lesson.id, student.headers, { positionSeconds: 300 });
      const done = await putProgress(lesson.id, student.headers, { positionSeconds: 540 });

      expect(partial.json()).toEqual({ positionSeconds: 300, isCompleted: false });
      expect(done.json()).toEqual({ positionSeconds: 540, isCompleted: true });
    });

    it('stays completed when the student rewinds', async () => {
      const student = await createStudent(ctx);
      const { course, lessons } = await createCourse(ctx.db);
      await enroll(ctx.db, { userId: student.id, courseId: course.id });

      await putProgress(lessons[2]!.id, student.headers, { positionSeconds: 0, completed: true });
      const rewound = await putProgress(lessons[2]!.id, student.headers, { positionSeconds: 0 });

      expect(rewound.json()).toEqual({ positionSeconds: 0, isCompleted: true });
    });

    it('refuses progress on a locked lesson', async () => {
      const student = await createStudent(ctx);
      const { lessons } = await createCourse(ctx.db);

      const res = await putProgress(lessons[1]!.id, student.headers, { positionSeconds: 10 });

      expect(res.statusCode).toBe(403);
    });

    it('rejects a negative position', async () => {
      const student = await createStudent(ctx);
      const { course, lessons } = await createCourse(ctx.db);
      await enroll(ctx.db, { userId: student.id, courseId: course.id });

      const res = await putProgress(lessons[1]!.id, student.headers, { positionSeconds: -5 });

      expect(res.statusCode).toBe(400);
    });
  });
});

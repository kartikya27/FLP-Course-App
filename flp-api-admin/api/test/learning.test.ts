import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { lessonProgress } from '../src/db/schema/index.js';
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
  // Pretend the student's last report was this many seconds ago.
  const rewindClock = (userId: string, lessonId: string, seconds: number) =>
    ctx.db
      .update(lessonProgress)
      .set({ creditedAt: sql`now() - make_interval(secs => ${seconds})` })
      .where(and(eq(lessonProgress.userId, userId), eq(lessonProgress.lessonId, lessonId)));
  // An enrolled student who has finished the lessons before `index`.
  const enrolledAt = async (index: number) => {
    const student = await createStudent(ctx);
    const { course, lessons } = await createCourse(ctx.db);
    await enroll(ctx.db, { userId: student.id, courseId: course.id });
    for (const l of lessons.slice(0, index)) await completeLesson(ctx.db, student.id, l.id);
    return { student, course, lessons };
  };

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
      const { student, course, lessons } = await enrolledAt(2);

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
        watchedSeconds: 0,
        isCompleted: false,
        isNextUnlocked: false,
      });
    });

    it('keeps a lesson locked until the one before it is finished', async () => {
      const { student, lessons } = await enrolledAt(1);

      const open = await get(`/v1/lessons/${lessons[1]!.id}`, student.headers);
      const locked = await get(`/v1/lessons/${lessons[2]!.id}`, student.headers);
      const lockedVideo = await get(`/v1/lessons/${lessons[3]!.id}/playback`, student.headers);

      expect(open.statusCode).toBe(200);
      expect(locked.statusCode).toBe(403);
      expect(locked.json()).toMatchObject({
        error: { code: 'FINISH_PREVIOUS_LESSON', message: 'Finish "Your first step" to unlock this lesson' },
      });
      expect(lockedVideo.statusCode).toBe(403);
    });

    it('lets an admin open any lesson', async () => {
      const admin = await createStudent(ctx);
      await ctx.db.execute(sql`update profiles set role = 'admin' where id = ${admin.id}`);
      const { lessons } = await createCourse(ctx.db);

      const res = await get(`/v1/lessons/${lessons[3]!.id}`, admin.headers);

      expect(res.statusCode).toBe(200);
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
      const { student, lessons } = await enrolledAt(1);

      const res = await get(`/v1/lessons/${lessons[1]!.id}/playback`, student.headers);

      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ url: SAMPLE, expiresAt: expect.any(String) });
    });

    it('says so when the lesson is not a video', async () => {
      const { student, lessons } = await enrolledAt(2);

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
        await completeLesson(bare.db, student.id, lessons[0]!.id);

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
    it('credits no more watching than 2.25x the time since the last report', async () => {
      const { student, lessons } = await enrolledAt(1);
      const lesson = lessons[1]!; // 600 s
      await get(`/v1/lessons/${lesson.id}`, student.headers); // opening starts the clock
      await rewindClock(student.id, lesson.id, 20);

      const first = await putProgress(lesson.id, student.headers, { positionSeconds: 30 });
      // Skipping to the end right away earns nothing.
      const skipped = await putProgress(lesson.id, student.headers, { positionSeconds: 600 });

      expect(first.json()).toEqual({ positionSeconds: 30, watchedSeconds: 30, isCompleted: false });
      expect(skipped.json()).toEqual({ positionSeconds: 30, watchedSeconds: 30, isCompleted: false });
    });

    it('caps the credit after a long pause, so pausing does not bank time for a skip', async () => {
      const { student, lessons } = await enrolledAt(1);
      const lesson = lessons[1]!;
      await get(`/v1/lessons/${lesson.id}`, student.headers);
      await rewindClock(student.id, lesson.id, 3600);

      const res = await putProgress(lesson.id, student.headers, { positionSeconds: 500 });

      expect(res.json()).toMatchObject({ watchedSeconds: 135, isCompleted: false }); // 60 s x 2.25
    });

    it('completes a video once it is watched to the end, and unlocks the next lesson', async () => {
      const { student, lessons } = await enrolledAt(1);
      const lesson = lessons[1]!; // 600 s
      await ctx.db
        .insert(lessonProgress)
        .values({ userId: student.id, lessonId: lesson.id, positionSeconds: 560, watchedSeconds: 560 });
      await rewindClock(student.id, lesson.id, 30);

      const done = await putProgress(lesson.id, student.headers, { positionSeconds: 600, durationSeconds: 600 });
      const next = await get(`/v1/lessons/${lessons[2]!.id}`, student.headers);

      expect(done.json()).toEqual({ positionSeconds: 600, watchedSeconds: 600, isCompleted: true });
      expect(next.statusCode).toBe(200);
    });

    it('ignores "completed" for a video', async () => {
      const { student, lessons } = await enrolledAt(1);
      await get(`/v1/lessons/${lessons[1]!.id}`, student.headers);

      const res = await putProgress(lessons[1]!.id, student.headers, { positionSeconds: 0, completed: true });

      expect(res.json()).toEqual({ positionSeconds: 0, watchedSeconds: 0, isCompleted: false });
    });

    it('does not believe a reported length far below the real one', async () => {
      const { student, lessons } = await enrolledAt(1);
      const lesson = lessons[1]!; // 600 s
      await get(`/v1/lessons/${lesson.id}`, student.headers);
      await rewindClock(student.id, lesson.id, 30);

      const res = await putProgress(lesson.id, student.headers, { positionSeconds: 60, durationSeconds: 60 });

      expect(res.json()).toMatchObject({ isCompleted: false });
    });

    it('uses the player\'s length when the admin entered none', async () => {
      const student = await createStudent(ctx);
      const { course, lessons } = await createCourse(ctx.db, {
        sections: [{ title: 'Only', lessons: [{ title: 'Untimed', durationSeconds: null }] }],
      });
      await enroll(ctx.db, { userId: student.id, courseId: course.id });
      await get(`/v1/lessons/${lessons[0]!.id}`, student.headers);
      await rewindClock(student.id, lessons[0]!.id, 30);

      const res = await putProgress(lessons[0]!.id, student.headers, { positionSeconds: 50, durationSeconds: 50 });

      expect(res.json()).toMatchObject({ watchedSeconds: 50, isCompleted: true });
    });

    it('lets the student mark a reading lesson done', async () => {
      const { student, lessons } = await enrolledAt(2);

      const res = await putProgress(lessons[2]!.id, student.headers, { positionSeconds: 0, completed: true });

      expect(res.json()).toMatchObject({ isCompleted: true });
    });

    it('stays completed, and seeks freely, when the student rewatches', async () => {
      const { student, lessons } = await enrolledAt(2); // lessons 0 and 1 finished

      const rewound = await putProgress(lessons[1]!.id, student.headers, { positionSeconds: 0 });
      const jumped = await putProgress(lessons[1]!.id, student.headers, { positionSeconds: 400 });

      expect(rewound.json()).toMatchObject({ positionSeconds: 0, isCompleted: true });
      expect(jumped.json()).toMatchObject({ positionSeconds: 400, isCompleted: true });
    });

    it('refuses progress on a locked lesson', async () => {
      const student = await createStudent(ctx);
      const { lessons } = await createCourse(ctx.db);

      const res = await putProgress(lessons[1]!.id, student.headers, { positionSeconds: 10 });

      expect(res.statusCode).toBe(403);
    });

    it('rejects a negative position', async () => {
      const { student, lessons } = await enrolledAt(1);

      const res = await putProgress(lessons[1]!.id, student.headers, { positionSeconds: -5 });

      expect(res.statusCode).toBe(400);
    });
  });
});

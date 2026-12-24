import { and, eq, inArray } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Db } from '../../db/client.js';
import {
  courseSections,
  courses,
  lessonProgress,
  lessons,
  type Profile,
} from '../../db/schema/index.js';
import { AppError } from '../../lib/errors.js';
import { activeCourseEnrollment, activeCourseEnrollments } from '../access/access.repo.js';
import { courseCardSchema, progressSchema } from '../catalog/catalog.dto.js';
import {
  completedLessonIds,
  findCoursesByIds,
  orderedLessons,
  toCourseCard,
} from '../catalog/catalog.repo.js';
import type { FileStorage } from '../files/bunny-storage.js';
import { playbackSchema, type PlaybackProvider } from './playback.js';
import { creditWatch, isWatchedToEnd, openLessonIds, videoLength } from './watch.js';

const lessonParams = z.object({ id: z.uuid() });

// The lesson, its course and section, and whether this student may open it: the course must be
// bought (or the lesson a free preview), and every earlier lesson finished.
async function loadLesson(db: Db, profile: Profile, lessonId: string) {
  const [row] = await db
    .select({ lesson: lessons, course: courses, sectionTitle: courseSections.title })
    .from(lessons)
    .innerJoin(courseSections, eq(lessons.sectionId, courseSections.id))
    .innerJoin(courses, eq(courseSections.courseId, courses.id))
    .where(and(eq(lessons.id, lessonId), inArray(courses.status, ['published', 'archived'])));
  if (!row) throw new AppError(404, 'LESSON_NOT_FOUND', 'This lesson is not available');

  const isAdmin = profile.role === 'admin';
  const enrolled = Boolean(await activeCourseEnrollment(db, profile.id, row.course.id));
  if (!row.lesson.isFreePreview && !enrolled && !isAdmin) {
    throw new AppError(403, 'LESSON_LOCKED', 'Buy the course to unlock this lesson');
  }

  const ordered = (await orderedLessons(db, [row.course.id])).map((o) => o.lesson);
  const completed = await completedLessonIds(db, profile.id, ordered.map((l) => l.id));
  const open = isAdmin ? new Set(ordered.map((l) => l.id)) : openLessonIds(ordered, completed);
  if (!open.has(row.lesson.id)) {
    const blocking = ordered.find((l) => !completed.has(l.id));
    throw new AppError(
      403,
      'FINISH_PREVIOUS_LESSON',
      blocking ? `Finish "${blocking.title}" to unlock this lesson` : 'Finish the earlier lessons to unlock this one',
    );
  }
  return { ...row, ordered, completed, open, isAdmin };
}

async function findProgress(db: Db, userId: string, lessonId: string) {
  const [progress] = await db
    .select()
    .from(lessonProgress)
    .where(and(eq(lessonProgress.userId, userId), eq(lessonProgress.lessonId, lessonId)));
  return progress;
}

export const learningRoutes: FastifyPluginAsyncZod<{
  db: Db;
  playback?: PlaybackProvider;
  storage?: FileStorage;
}> = async (app, { db, playback, storage }) => {
  app.get(
    '/v1/my/courses',
    {
      onRequest: app.authenticate,
      schema: {
        response: {
          200: z.array(
            z.object({
              course: courseCardSchema,
              progress: progressSchema,
              nextLessonId: z.uuid().nullable(),
              expiresAt: z.date().nullable(),
            }),
          ),
        },
      },
    },
    async (request) => {
      const enrollments = await activeCourseEnrollments(db, request.profile.id);
      const courseIds = enrollments.map((e) => e.courseId!);
      const rows = await findCoursesByIds(db, courseIds);
      const ordered = await orderedLessons(db, courseIds);
      const completed = await completedLessonIds(
        db,
        request.profile.id,
        ordered.map((o) => o.lesson.id),
      );

      return rows.map((row) => {
        const courseLessons = ordered.filter((o) => o.courseId === row.course.id);
        const done = courseLessons.filter((o) => completed.has(o.lesson.id)).length;
        const next = courseLessons.find((o) => !completed.has(o.lesson.id));
        return {
          course: toCourseCard(row, true),
          progress: { completedLessons: done, totalLessons: courseLessons.length },
          nextLessonId: next?.lesson.id ?? null,
          expiresAt: enrollments.find((e) => e.courseId === row.course.id)?.expiresAt ?? null,
        };
      });
    },
  );

  app.get(
    '/v1/lessons/:id',
    {
      onRequest: app.authenticate,
      schema: {
        params: lessonParams,
        response: {
          200: z.object({
            id: z.uuid(),
            title: z.string(),
            type: z.enum(['video', 'pdf', 'text']),
            body: z.string().nullable(),
            durationSeconds: z.number().int().nullable(),
            isFreePreview: z.boolean(),
            courseId: z.uuid(),
            courseSlug: z.string(),
            courseTitle: z.string(),
            sectionTitle: z.string(),
            prevLessonId: z.uuid().nullable(),
            nextLessonId: z.uuid().nullable(),
            positionSeconds: z.number().int(),
            // How far the student has really watched; the player won't seek past it.
            watchedSeconds: z.number().int(),
            isCompleted: z.boolean(),
            // Whether the next lesson can be opened now (false until this one is finished).
            isNextUnlocked: z.boolean(),
          }),
        },
      },
    },
    async (request) => {
      const { lesson, course, sectionTitle, ordered: orderedRows, completed, isAdmin } = await loadLesson(
        db,
        request.profile,
        request.params.id,
      );
      const ordered = orderedRows.map((l) => l.id);
      const index = ordered.indexOf(lesson.id);
      let progress = await findProgress(db, request.profile.id, lesson.id);
      if (!progress && lesson.type === 'video') {
        // Opening a video starts the watch clock.
        [progress] = await db
          .insert(lessonProgress)
          .values({ userId: request.profile.id, lessonId: lesson.id, creditedAt: new Date() })
          .onConflictDoNothing()
          .returning();
      }
      const isCompleted = Boolean(progress?.completedAt);
      const watchedSeconds = progress?.watchedSeconds ?? 0;
      const nextId = index >= 0 && index < ordered.length - 1 ? ordered[index + 1]! : null;
      const nextRow = nextId ? orderedRows[index + 1]! : null;

      return {
        id: lesson.id,
        title: lesson.title,
        type: lesson.type,
        body: lesson.body,
        durationSeconds: lesson.durationSeconds,
        isFreePreview: lesson.isFreePreview,
        courseId: course.id,
        courseSlug: course.slug,
        courseTitle: course.title,
        sectionTitle,
        prevLessonId: index > 0 ? ordered[index - 1]! : null,
        nextLessonId: nextId,
        // Resume where they stopped, but never past what they have watched.
        positionSeconds: isCompleted
          ? (progress?.positionSeconds ?? 0)
          : Math.min(progress?.positionSeconds ?? 0, watchedSeconds),
        watchedSeconds,
        isCompleted,
        isNextUnlocked: Boolean(
          nextRow && (isAdmin || nextRow.isFreePreview || openLessonIds(orderedRows, completed).has(nextRow.id)),
        ),
      };
    },
  );

  app.get(
    '/v1/lessons/:id/playback',
    {
      onRequest: app.authenticate,
      schema: {
        params: lessonParams,
        response: { 200: playbackSchema },
      },
    },
    async (request) => {
      const { lesson } = await loadLesson(db, request.profile, request.params.id);
      if (lesson.type !== 'video') throw new AppError(400, 'NOT_A_VIDEO', 'This lesson is not a video');
      if (!playback) {
        throw new AppError(503, 'PLAYBACK_NOT_CONFIGURED', 'Video playback is not set up yet');
      }
      return playback(lesson.bunnyVideoId);
    },
  );

  // The PDF of a PDF lesson, read in the app. It has no public address: only a student who may
  // open the lesson gets the bytes, and nothing tells the phone to keep a copy.
  app.get(
    '/v1/lessons/:id/document',
    { onRequest: app.authenticate, schema: { params: lessonParams } },
    async (request, reply) => {
      const { lesson } = await loadLesson(db, request.profile, request.params.id);
      if (lesson.type !== 'pdf') throw new AppError(400, 'NOT_A_PDF', 'This lesson is not a PDF');
      if (!lesson.filePath) throw new AppError(404, 'FILE_NOT_READY', "This PDF hasn't been uploaded yet");
      if (!storage) throw new AppError(503, 'STORAGE_NOT_CONFIGURED', 'PDF lessons are not set up yet');
      const file = await storage.get(lesson.filePath);
      return reply
        .header('content-type', 'application/pdf')
        .header('content-disposition', 'inline')
        .header('cache-control', 'private, no-store')
        .send(file);
    },
  );

  app.put(
    '/v1/lessons/:id/progress',
    {
      onRequest: app.authenticate,
      schema: {
        params: lessonParams,
        body: z.object({
          positionSeconds: z.number().int().min(0).max(24 * 60 * 60),
          // The video's length as the player measured it.
          durationSeconds: z.number().int().min(1).max(24 * 60 * 60).optional(),
          // Reading lessons (text, PDF) are marked done by the student. A video completes only
          // by being watched; this flag is ignored for videos.
          completed: z.boolean().optional(),
        }),
        response: {
          200: z.object({
            positionSeconds: z.number().int(),
            watchedSeconds: z.number().int(),
            isCompleted: z.boolean(),
          }),
        },
      },
    },
    async (request) => {
      const { lesson } = await loadLesson(db, request.profile, request.params.id);
      const { positionSeconds, durationSeconds, completed } = request.body;
      const userId = request.profile.id;
      const isVideo = lesson.type === 'video';

      const row = await db.transaction(async (tx) => {
        // Lock the row so two reports sent at once can't both claim the same time.
        const [current] = await tx
          .select()
          .from(lessonProgress)
          .where(and(eq(lessonProgress.userId, userId), eq(lessonProgress.lessonId, lesson.id)))
          .for('update');
        const now = new Date();
        const wasCompleted = Boolean(current?.completedAt);
        const watchedSeconds = isVideo
          ? wasCompleted
            ? Math.max(current!.watchedSeconds, positionSeconds)
            : creditWatch({
                watchedSeconds: current?.watchedSeconds ?? 0,
                creditedAt: current?.creditedAt ?? null,
                positionSeconds,
                now,
              })
          : 0;
        const finished = isVideo
          ? isWatchedToEnd(watchedSeconds, videoLength(lesson.durationSeconds, durationSeconds))
          : Boolean(completed);
        const completedAt = current?.completedAt ?? (finished ? now : null);
        const values = {
          positionSeconds: isVideo && !completedAt ? Math.min(positionSeconds, watchedSeconds) : positionSeconds,
          watchedSeconds,
          creditedAt: now,
          completedAt,
          updatedAt: now,
        };
        const [saved] = current
          ? await tx
              .update(lessonProgress)
              .set(values)
              .where(and(eq(lessonProgress.userId, userId), eq(lessonProgress.lessonId, lesson.id)))
              .returning()
          : await tx
              .insert(lessonProgress)
              .values({ userId, lessonId: lesson.id, ...values })
              .returning();
        return saved!;
      });
      return {
        positionSeconds: row.positionSeconds,
        watchedSeconds: row.watchedSeconds,
        isCompleted: Boolean(row.completedAt),
      };
    },
  );
};

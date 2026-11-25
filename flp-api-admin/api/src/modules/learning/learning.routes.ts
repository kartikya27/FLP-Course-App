import { and, eq, inArray, sql } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Db } from '../../db/client.js';
import {
  courseSections,
  courses,
  lessonProgress,
  lessons,
  type Lesson,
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
import type { PlaybackProvider } from './playback.js';

const lessonParams = z.object({ id: z.uuid() });

// The lesson, its course and section, and whether this student may open it.
async function loadLesson(db: Db, profile: Profile, lessonId: string) {
  const [row] = await db
    .select({ lesson: lessons, course: courses, sectionTitle: courseSections.title })
    .from(lessons)
    .innerJoin(courseSections, eq(lessons.sectionId, courseSections.id))
    .innerJoin(courses, eq(courseSections.courseId, courses.id))
    .where(and(eq(lessons.id, lessonId), inArray(courses.status, ['published', 'archived'])));
  if (!row) throw new AppError(404, 'LESSON_NOT_FOUND', 'This lesson is not available');

  const enrolled = Boolean(await activeCourseEnrollment(db, profile.id, row.course.id));
  if (!row.lesson.isFreePreview && !enrolled && profile.role !== 'admin') {
    throw new AppError(403, 'LESSON_LOCKED', 'Buy the course to unlock this lesson');
  }
  return row;
}

function completesAt(lesson: Lesson, positionSeconds: number): boolean {
  return Boolean(lesson.durationSeconds) && positionSeconds >= 0.9 * (lesson.durationSeconds ?? 0);
}

export const learningRoutes: FastifyPluginAsyncZod<{ db: Db; playback?: PlaybackProvider }> = async (
  app,
  { db, playback },
) => {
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
            isCompleted: z.boolean(),
          }),
        },
      },
    },
    async (request) => {
      const { lesson, course, sectionTitle } = await loadLesson(db, request.profile, request.params.id);
      const ordered = (await orderedLessons(db, [course.id])).map((o) => o.lesson.id);
      const index = ordered.indexOf(lesson.id);
      const [progress] = await db
        .select()
        .from(lessonProgress)
        .where(and(eq(lessonProgress.userId, request.profile.id), eq(lessonProgress.lessonId, lesson.id)));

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
        nextLessonId: index >= 0 && index < ordered.length - 1 ? ordered[index + 1]! : null,
        positionSeconds: progress?.positionSeconds ?? 0,
        isCompleted: Boolean(progress?.completedAt),
      };
    },
  );

  app.get(
    '/v1/lessons/:id/playback',
    {
      onRequest: app.authenticate,
      schema: {
        params: lessonParams,
        response: { 200: z.object({ url: z.string(), expiresAt: z.date() }) },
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

  app.put(
    '/v1/lessons/:id/progress',
    {
      onRequest: app.authenticate,
      schema: {
        params: lessonParams,
        body: z.object({
          positionSeconds: z.number().int().min(0).max(24 * 60 * 60),
          completed: z.boolean().optional(),
        }),
        response: { 200: z.object({ positionSeconds: z.number().int(), isCompleted: z.boolean() }) },
      },
    },
    async (request) => {
      const { lesson } = await loadLesson(db, request.profile, request.params.id);
      const { positionSeconds, completed } = request.body;
      const completedAt = completed || completesAt(lesson, positionSeconds) ? new Date() : null;

      const [row] = await db
        .insert(lessonProgress)
        .values({ userId: request.profile.id, lessonId: lesson.id, positionSeconds, completedAt })
        .onConflictDoUpdate({
          target: [lessonProgress.userId, lessonProgress.lessonId],
          set: {
            positionSeconds,
            // Once completed, a lesson stays completed.
            completedAt: sql`coalesce(${lessonProgress.completedAt}, excluded.completed_at)`,
            updatedAt: sql`now()`,
          },
        })
        .returning();
      return { positionSeconds: row!.positionSeconds, isCompleted: Boolean(row!.completedAt) };
    },
  );
};

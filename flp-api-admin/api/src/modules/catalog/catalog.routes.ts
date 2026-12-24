import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Db } from '../../db/client.js';
import { liveClasses, teachers } from '../../db/schema/index.js';
import { AppError } from '../../lib/errors.js';
import { activeCourseEnrollment, enrolledCourseIds } from '../access/access.repo.js';
import { courseCardSchema, courseDetailSchema } from './catalog.dto.js';
import { openLessonIds } from '../learning/watch.js';
import { MAX_ATTEMPTS, QUIZ_SIZE, quizStates } from '../quiz/quiz.service.js';
import {
  completedLessonIds,
  findPublishedCourse,
  getCurriculum,
  listCategories,
  listPublishedCourses,
  toCourseCard,
} from './catalog.repo.js';

const PAGE_SIZE = 20;

export const catalogRoutes: FastifyPluginAsyncZod<{ db: Db }> = async (app, { db }) => {
  app.get(
    '/v1/categories',
    {
      onRequest: app.authenticate,
      schema: {
        response: { 200: z.array(z.object({ id: z.uuid(), name: z.string(), slug: z.string() })) },
      },
    },
    async () => listCategories(db),
  );

  app.get(
    '/v1/courses',
    {
      onRequest: app.authenticate,
      schema: {
        querystring: z.object({
          category: z.string().max(100).optional(),
          search: z.string().trim().max(100).optional(),
          page: z.coerce.number().int().min(1).max(1000).default(1),
        }),
        response: {
          200: z.object({
            items: z.array(courseCardSchema),
            page: z.number().int(),
            pageSize: z.number().int(),
            total: z.number().int(),
          }),
        },
      },
    },
    async (request) => {
      const { category, search, page } = request.query;
      const { rows, total } = await listPublishedCourses(db, {
        categorySlug: category || undefined,
        search: search || undefined,
        page,
        pageSize: PAGE_SIZE,
      });
      const enrolled = await enrolledCourseIds(
        db,
        request.profile.id,
        rows.map((r) => r.course.id),
      );
      return {
        items: rows.map((r) => toCourseCard(r, enrolled.has(r.course.id))),
        page,
        pageSize: PAGE_SIZE,
        total,
      };
    },
  );

  app.get(
    '/v1/courses/:slug',
    {
      onRequest: app.authenticate,
      schema: {
        params: z.object({ slug: z.string().max(200) }),
        response: { 200: courseDetailSchema },
      },
    },
    async (request) => {
      const row = await findPublishedCourse(db, request.params.slug);
      if (!row) throw new AppError(404, 'COURSE_NOT_FOUND', 'This course is not available');
      const course = row.course;

      const enrollment = await activeCourseEnrollment(db, request.profile.id, course.id);
      const unlocked = Boolean(enrollment) || request.profile.role === 'admin';
      const sections = await getCurriculum(db, course.id);
      const allLessons = sections.flatMap((s) => s.lessons);
      const completed = enrollment
        ? await completedLessonIds(db, request.profile.id, allLessons.map((l) => l.id))
        : new Set<string>();
      // Bought lessons open in order: each needs the earlier ones finished.
      const open =
        request.profile.role === 'admin' ? new Set(allLessons.map((l) => l.id)) : openLessonIds(allLessons, completed);
      const lockReason = (l: { id: string; isFreePreview: boolean }) =>
        !unlocked && !l.isFreePreview ? ('buy' as const) : open.has(l.id) || !unlocked ? null : ('finish_previous' as const);

      // A course's live classes are for its students only.
      const upcoming = !unlocked
        ? []
        : await db
            .select()
            .from(liveClasses)
            .where(
              and(
                eq(liveClasses.courseId, course.id),
                inArray(liveClasses.status, ['scheduled', 'live']),
                sql`${liveClasses.startsAt} + make_interval(mins => ${liveClasses.durationMinutes} + 30) > now()`,
              ),
            )
            .orderBy(asc(liveClasses.startsAt));

      // Chapter quizzes, for the course's students.
      const quizzes = enrollment ? await quizStates(db, request.profile.id, sections.map((s) => s.id)) : new Map();
      const quizOf = (s: (typeof sections)[number]) => {
        const q = quizzes.get(s.id);
        if (!q || (!q.questions && !q.attempts)) return null;
        const last = q.last;
        const marked = last?.status === 'graded';
        return {
          questions: Math.min(q.questions, QUIZ_SIZE),
          unlocked: s.lessons.every((l) => completed.has(l.id)),
          attemptsUsed: q.attempts,
          attemptsLeft: Math.max(MAX_ATTEMPTS - q.attempts, 0),
          last: last
            ? { id: last.id, status: last.status, correct: marked ? last.correct : null, partly: marked ? last.partly : null, total: last.total }
            : null,
        };
      };

      const [teacher] = course.teacherId
        ? await db
            .select({ name: teachers.fullName, headline: teachers.headline, bio: teachers.bio, photoUrl: teachers.photoUrl })
            .from(teachers)
            .where(eq(teachers.id, course.teacherId))
        : [];

      return {
        ...toCourseCard(row, Boolean(enrollment)),
        description: course.description,
        teacher: teacher ?? null,
        expiresAt: enrollment?.expiresAt ?? null,
        progress: enrollment
          ? { completedLessons: completed.size, totalLessons: allLessons.length }
          : null,
        sections: sections.map((s) => ({
          id: s.id,
          title: s.title,
          quiz: quizOf(s),
          lessons: s.lessons.map((l) => ({
            id: l.id,
            title: l.title,
            type: l.type,
            durationSeconds: l.durationSeconds,
            isFreePreview: l.isFreePreview,
            isLocked: lockReason(l) !== null,
            lockReason: lockReason(l),
            isCompleted: completed.has(l.id),
          })),
        })),
        liveClasses: upcoming.map((c) => ({
          id: c.id,
          title: c.title,
          startsAt: c.startsAt,
          durationMinutes: c.durationMinutes,
          status: c.status,
        })),
      };
    },
  );
};

import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Db } from '../../db/client.js';
import type { Course } from '../../db/schema/index.js';
import { AppError } from '../../lib/errors.js';
import { listStudentCourses, listTeachingCourses } from './courses.repo.js';

const cardSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  slug: z.string(),
  shortDescription: z.string().nullable(),
  thumbnailUrl: z.string().nullable(),
  instructorName: z.string().nullable(),
});

function toCard(course: Course): z.infer<typeof cardSchema> {
  const { id, title, slug, shortDescription, thumbnailUrl, instructorName } = course;
  return { id, title, slug, shortDescription, thumbnailUrl, instructorName };
}

export const myCoursesRoutes: FastifyPluginAsyncZod<{ db: Db }> = async (app, { db }) => {
  app.get(
    '/v1/my/courses',
    {
      onRequest: app.authenticate,
      schema: {
        response: {
          200: z.object({ items: z.array(cardSchema.extend({ expiresAt: z.string().nullable() })) }),
        },
      },
    },
    async (request) => {
      const rows = await listStudentCourses(db, request.profile.id);
      return {
        items: rows.map((row) => ({
          ...toCard(row.course),
          expiresAt: row.expiresAt?.toISOString() ?? null,
        })),
      };
    },
  );

  app.get(
    '/v1/teaching/courses',
    {
      onRequest: app.authenticate,
      schema: {
        response: {
          200: z.object({
            items: z.array(
              cardSchema.extend({
                status: z.enum(['draft', 'published', 'archived']),
                studentsCount: z.number().int(),
              }),
            ),
          }),
        },
      },
    },
    async (request) => {
      if (request.profile.role !== 'teacher') {
        throw new AppError(403, 'FORBIDDEN', 'You do not have access to this.');
      }
      const rows = await listTeachingCourses(db, request.profile.id);
      return {
        items: rows.map((row) => ({
          ...toCard(row.course),
          status: row.course.status,
          studentsCount: row.studentsCount,
        })),
      };
    },
  );
};

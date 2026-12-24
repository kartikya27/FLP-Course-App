import { and, asc, eq } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Db } from '../../db/client.js';
import { courseTeachers, profiles, type Course, type Profile } from '../../db/schema/index.js';
import { AppError } from '../../lib/errors.js';
import { findIntegrationClient, type IntegrationKey } from '../../lib/integration-keys.js';
import { createCourse, getCourse, listCoursesWithCounts, updateCourse } from '../courses/courses.repo.js';
import { enroll, listCourseStudents, revoke } from './enrollments.service.js';
import {
  ensurePerson,
  getTeacher,
  listTeachers,
  removeTeacherAccess,
  type CreatePhoneUser,
} from './people.service.js';

declare module 'fastify' {
  interface FastifyRequest {
    integrationClient: string;
  }
}

const personInput = z.object({
  phone: z.string().regex(/^\+[1-9]\d{7,14}$/, 'Phone must look like +919876543210'),
  fullName: z.string().trim().min(1, 'Name is required').max(80, 'Name can have at most 80 characters'),
});

const personDto = z.object({
  id: z.uuid(),
  fullName: z.string().nullable(),
  phone: z.string().nullable(),
  role: z.enum(['student', 'admin', 'teacher']),
  status: z.enum(['active', 'blocked']),
});

const courseFields = z.object({
  title: z.string().trim().min(3, 'Title must have at least 3 characters').max(120),
  shortDescription: z.string().trim().max(200).nullable(),
  description: z.string().trim().max(10_000).nullable(),
  thumbnailUrl: z.url({ protocol: /^https$/, error: 'Thumbnail must be an https link' }).nullable(),
  instructorName: z.string().trim().max(80).nullable(),
  pricePaise: z.int().min(0),
  validityDays: z.int().min(1).max(3650).nullable(),
  status: z.enum(['draft', 'published', 'archived']),
});

const courseDto = courseFields.extend({
  id: z.uuid(),
  title: z.string(),
  slug: z.string(),
  shortDescription: z.string().nullable(),
  description: z.string().nullable(),
  thumbnailUrl: z.string().nullable(),
  instructorName: z.string().nullable(),
  createdAt: z.string(),
});

function toPerson(p: Profile): z.infer<typeof personDto> {
  return { id: p.id, fullName: p.fullName, phone: p.phone, role: p.role, status: p.status };
}

function toCourse(c: Course): z.infer<typeof courseDto> {
  const { publishedAt: _published, updatedAt: _updated, createdAt, ...rest } = c;
  return { ...rest, createdAt: createdAt.toISOString() };
}

const idParams = z.object({ id: z.uuid() });
const courseUserParams = z.object({ id: z.uuid(), userId: z.uuid() });
const done = z.object({ ok: z.literal(true) });

/**
 * Server-to-server API for external systems such as the LMS. See docs/integration-api.md.
 * The caller proves itself with an API key; no user of the app is involved.
 */
export const integrationRoutes: FastifyPluginAsyncZod<{
  db: Db;
  keys: IntegrationKey[];
  createPhoneUser?: CreatePhoneUser;
}> = async (root, { db, keys, createPhoneUser }) => {
  await root.register(
    async (instance) => {
      const app = instance.withTypeProvider<import('fastify-type-provider-zod').ZodTypeProvider>();
      app.decorateRequest('integrationClient', '');

      app.addHook('onRequest', async (request) => {
        const header = request.headers.authorization;
        const key = header?.startsWith('Bearer ') ? header.slice('Bearer '.length).trim() : '';
        const client = key ? findIntegrationClient(keys, key) : null;
        if (!client) throw new AppError(401, 'INVALID_KEY', 'The integration key is not valid.');
        request.integrationClient = client;
      });

      app.get(
        '/ping',
        { schema: { response: { 200: z.object({ app: z.string(), client: z.string(), canCreateLogins: z.boolean() }) } } },
        async (request) => ({
          app: 'FLP Course App',
          client: request.integrationClient,
          canCreateLogins: Boolean(createPhoneUser),
        }),
      );

      // --- Teachers ---
      app.get(
        '/teachers',
        { schema: { response: { 200: z.object({ items: z.array(personDto) }) } } },
        async () => ({ items: (await listTeachers(db)).map(toPerson) }),
      );

      app.post(
        '/teachers',
        { schema: { body: personInput, response: { 200: personDto } } },
        async (request) => toPerson(await ensurePerson(db, request.body, 'teacher', createPhoneUser)),
      );

      app.delete(
        '/teachers/:id',
        { schema: { params: idParams, response: { 200: done } } },
        async (request) => {
          await removeTeacherAccess(db, request.params.id);
          return { ok: true as const };
        },
      );

      // --- Courses ---
      app.get(
        '/courses',
        {
          schema: {
            response: {
              200: z.object({
                items: z.array(
                  courseDto.extend({
                    studentsCount: z.number().int(),
                    teachers: z.array(z.object({ id: z.uuid(), fullName: z.string().nullable() })),
                  }),
                ),
              }),
            },
          },
        },
        async () => {
          const [list, teachers] = await Promise.all([
            listCoursesWithCounts(db),
            db
              .select({ courseId: courseTeachers.courseId, id: profiles.id, fullName: profiles.fullName })
              .from(courseTeachers)
              .innerJoin(profiles, eq(profiles.id, courseTeachers.userId))
              .orderBy(asc(profiles.fullName)),
          ]);
          return {
            items: list.map(({ studentsCount, ...course }) => ({
              ...toCourse(course),
              studentsCount,
              teachers: teachers
                .filter((t) => t.courseId === course.id)
                .map(({ id, fullName }) => ({ id, fullName })),
            })),
          };
        },
      );

      app.post(
        '/courses',
        {
          schema: {
            body: courseFields.partial().required({ title: true }),
            response: { 201: courseDto },
          },
        },
        async (request, reply) => reply.status(201).send(toCourse(await createCourse(db, request.body))),
      );

      app.patch(
        '/courses/:id',
        { schema: { params: idParams, body: courseFields.partial(), response: { 200: courseDto } } },
        async (request) => toCourse(await updateCourse(db, request.params.id, request.body)),
      );

      app.put(
        '/courses/:id/teachers/:userId',
        { schema: { params: courseUserParams, response: { 200: done } } },
        async (request) => {
          const course = await getCourse(db, request.params.id);
          const teacher = await getTeacher(db, request.params.userId);
          await db
            .insert(courseTeachers)
            .values({ courseId: course.id, userId: teacher.id })
            .onConflictDoNothing();
          return { ok: true as const };
        },
      );

      app.delete(
        '/courses/:id/teachers/:userId',
        { schema: { params: courseUserParams, response: { 200: done } } },
        async (request) => {
          await db
            .delete(courseTeachers)
            .where(
              and(eq(courseTeachers.courseId, request.params.id), eq(courseTeachers.userId, request.params.userId)),
            );
          return { ok: true as const };
        },
      );

      // --- Students of a course ---
      app.get(
        '/courses/:id/students',
        {
          schema: {
            params: idParams,
            response: {
              200: z.object({
                items: z.array(
                  z.object({
                    id: z.uuid(),
                    fullName: z.string().nullable(),
                    phone: z.string().nullable(),
                    source: z.enum(['purchase', 'admin_assigned', 'lms_assigned']),
                    startsAt: z.string(),
                    expiresAt: z.string().nullable(),
                  }),
                ),
              }),
            },
          },
        },
        async (request) => {
          const course = await getCourse(db, request.params.id);
          const students = await listCourseStudents(db, course.id);
          return {
            items: students.map((s) => ({
              ...s,
              startsAt: s.startsAt.toISOString(),
              expiresAt: s.expiresAt?.toISOString() ?? null,
            })),
          };
        },
      );

      // Creates missing logins and enrolls. One wrong number does not stop the others.
      app.post(
        '/courses/:id/students',
        {
          schema: {
            params: idParams,
            body: z.object({ students: z.array(personInput).min(1).max(50) }),
            response: {
              200: z.object({
                results: z.array(
                  z.object({
                    phone: z.string(),
                    id: z.uuid().nullable(),
                    result: z.enum(['added', 'already_added', 'failed']),
                    message: z.string().nullable(),
                  }),
                ),
              }),
            },
          },
        },
        async (request) => {
          const course = await getCourse(db, request.params.id);
          const { students } = request.body;

          const addOne = async (student: (typeof students)[number]) => {
            const { phone } = student;
            try {
              const person = await ensurePerson(db, student, 'student', createPhoneUser);
              const added = await enroll(db, course, person.id, request.integrationClient);
              const result = added ? ('added' as const) : ('already_added' as const);
              return { phone, id: person.id, result, message: null };
            } catch (err) {
              if (!(err instanceof AppError)) request.log.error({ err }, 'Enrolling a student failed');
              const message = err instanceof AppError ? err.message : 'Something went wrong. Please try again.';
              return { phone, id: null, result: 'failed' as const, message };
            }
          };

          // A few at a time: each new login is a call to Supabase.
          const results: Awaited<ReturnType<typeof addOne>>[] = [];
          for (let i = 0; i < students.length; i += 5) {
            results.push(...(await Promise.all(students.slice(i, i + 5).map(addOne))));
          }
          return { results };
        },
      );

      app.delete(
        '/courses/:id/students/:userId',
        { schema: { params: courseUserParams, response: { 200: done } } },
        async (request) => {
          await revoke(db, request.params.id, request.params.userId);
          return { ok: true as const };
        },
      );
    },
    { prefix: '/v1/integration' },
  );
};

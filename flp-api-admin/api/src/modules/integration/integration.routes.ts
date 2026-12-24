import { desc, eq, sql } from 'drizzle-orm';
import type { FastifyPluginAsyncZod, ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Db } from '../../db/client.js';
import { courses, enrollments, teachers, type Course, type Teacher } from '../../db/schema/index.js';
import { AppError } from '../../lib/errors.js';
import { findIntegrationClient, type IntegrationKey } from '../../lib/integration-keys.js';
import { slugify } from '../../lib/slug.js';
import { uniqueSlug } from '../admin/courses.admin.routes.js';
import type { ProvisionAuthUser } from '../auth/demo-auth.js';
import { teacherWelcomeEmail } from '../messaging/emails.js';
import { emailQuietly } from '../messaging/messaging.js';
import { assignableTeacher } from '../teachers/teachers.repo.js';
import {
  activeTeachers,
  courseStudents,
  findCourse,
  giveCourse,
  giveTeacherAccess,
  recordClientAudit,
  removeTeacherAccess,
  takeCourse,
} from './integration.service.js';

declare module 'fastify' {
  interface FastifyRequest {
    integrationClient: string;
  }
}

const fullName = z.string().trim().min(2, 'Enter the full name').transform((name) => name.slice(0, 80));

const teacherDto = z.object({ id: z.uuid(), fullName: z.string(), email: z.string().nullable(), phone: z.string().nullable() });
const toTeacher = (t: Teacher) => ({ id: t.id, fullName: t.fullName, email: t.email, phone: t.phone });

const text = (max: number) => z.string().trim().max(max).nullable();
// The same limits as the admin panel.
const courseFields = z.object({
  title: z.string().trim().min(3, 'Title must be 3–150 characters').max(150, 'Title must be 3–150 characters'),
  shortDescription: text(300),
  description: text(10_000),
  thumbnailUrl: z.url({ protocol: /^https$/, error: 'The picture must be an https link' }).nullable(),
  instructorName: z.string().trim().min(2, 'Instructor name is required').max(100),
  pricePaise: z.int().min(0, 'Price cannot be negative').max(10_000_000, 'The price can be at most ₹1,00,000'),
  validityDays: z.int().min(1).max(3650).nullable(),
  status: z.enum(['draft', 'published', 'archived']),
});

const courseDto = z.object({
  id: z.uuid(),
  title: z.string(),
  slug: z.string(),
  shortDescription: z.string(),
  description: z.string(),
  thumbnailUrl: z.string().nullable(),
  instructorName: z.string(),
  pricePaise: z.number().int(),
  validityDays: z.number().int().nullable(),
  status: z.enum(['draft', 'published', 'archived']),
});
const toCourse = (c: Course) => ({
  id: c.id,
  title: c.title,
  slug: c.slug,
  shortDescription: c.shortDescription,
  description: c.description,
  thumbnailUrl: c.thumbnailUrl,
  instructorName: c.instructorName,
  pricePaise: c.pricePaise,
  validityDays: c.validityDays,
  status: c.status,
});

// An emptied text is '' in the database, not null.
function courseValues({ shortDescription, description, ...rest }: Partial<z.infer<typeof courseFields>>) {
  return {
    ...rest,
    ...(shortDescription !== undefined ? { shortDescription: shortDescription ?? '' } : {}),
    ...(description !== undefined ? { description: description ?? '' } : {}),
  };
}

const id = z.object({ id: z.uuid() });
const ok = { 200: z.object({ ok: z.literal(true) }) };

/**
 * Server-to-server API for an external system such as the LMS: docs/integration-api.md.
 * The caller proves itself with a key; no user of the app is involved. Off without keys.
 */
export const integrationRoutes: FastifyPluginAsyncZod<{
  db: Db;
  keys?: IntegrationKey[];
  provisionAuthUser?: ProvisionAuthUser;
}> = async (root, { db, keys = [], provisionAuthUser }) => {
  if (keys.length === 0) return;

  await root.register(
    async (instance) => {
      const app = instance.withTypeProvider<ZodTypeProvider>();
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
          canCreateLogins: Boolean(provisionAuthUser),
        }),
      );

      // --- Teachers: they log in to the teacher panel with their email ---
      app.get('/teachers', { schema: { response: { 200: z.object({ items: z.array(teacherDto) }) } } }, async () => ({
        items: (await activeTeachers(db)).map(toTeacher),
      }));

      app.post(
        '/teachers',
        {
          schema: {
            body: z.object({
              email: z.email('Enter a valid email').trim().toLowerCase(),
              fullName,
              phone: z.string().max(20).nullable().optional(),
            }),
            response: { 200: teacherDto },
          },
        },
        async (request) => {
          const { teacher, created } = await giveTeacherAccess(db, request.body, provisionAuthUser);
          await recordClientAudit(db, request.integrationClient, {
            action: created ? 'teacher.create' : 'teacher.activate',
            entityType: 'teacher',
            entityId: teacher.id,
          });
          if (created) {
            void emailQuietly(
              app.mailer,
              request.log,
              teacherWelcomeEmail({ to: request.body.email, name: teacher.fullName, loginUrl: app.adminPanelUrl ?? undefined }),
            );
          }
          return toTeacher(teacher);
        },
      );

      app.delete('/teachers/:id', { schema: { params: id, response: ok } }, async (request) => {
        await removeTeacherAccess(db, request.params.id);
        await recordClientAudit(db, request.integrationClient, {
          action: 'teacher.deactivate',
          entityType: 'teacher',
          entityId: request.params.id,
        });
        return { ok: true as const };
      });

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
                    teacher: z.object({ id: z.uuid(), fullName: z.string() }).nullable(),
                  }),
                ),
              }),
            },
          },
        },
        async () => {
          const rows = await db
            .select({
              course: courses,
              teacher: teachers,
              studentsCount: sql<number>`(select count(distinct e.user_id)::int from ${enrollments} e where e.course_id = "courses"."id"
                and e.status = 'active' and (e.expires_at is null or e.expires_at > now()))`,
            })
            .from(courses)
            .leftJoin(teachers, eq(teachers.id, courses.teacherId))
            .orderBy(desc(courses.createdAt), courses.id);
          return {
            items: rows.map(({ course, teacher, studentsCount }) => ({
              ...toCourse(course),
              studentsCount,
              teacher: teacher ? { id: teacher.id, fullName: teacher.fullName } : null,
            })),
          };
        },
      );

      app.post(
        '/courses',
        {
          schema: {
            body: courseFields.partial().required({ title: true, instructorName: true }),
            response: { 201: courseDto },
          },
        },
        async (request, reply) => {
          const { title, instructorName, ...rest } = request.body;
          const [course] = await db
            .insert(courses)
            .values({
              pricePaise: 0,
              ...courseValues(rest),
              title,
              instructorName,
              slug: await uniqueSlug(db, slugify(title)),
              publishedAt: rest.status === 'published' ? new Date() : null,
            })
            .returning();
          await recordClientAudit(db, request.integrationClient, {
            action: 'course.create',
            entityType: 'course',
            entityId: course!.id,
            details: { title },
          });
          return reply.status(201).send(toCourse(course!));
        },
      );

      app.patch(
        '/courses/:id',
        { schema: { params: id, body: courseFields.partial(), response: { 200: courseDto } } },
        async (request) => {
          const before = await findCourse(db, request.params.id);
          const { instructorName, ...body } = request.body;
          const [course] = await db
            .update(courses)
            .set({
              ...courseValues(body),
              // With a teacher, the name shown is the teacher's.
              ...(instructorName && !before.teacherId ? { instructorName } : {}),
              ...(body.status === 'published' && !before.publishedAt ? { publishedAt: new Date() } : {}),
              updatedAt: sql`now()`,
            })
            .where(eq(courses.id, before.id))
            .returning();
          await recordClientAudit(db, request.integrationClient, {
            action: 'course.update',
            entityType: 'course',
            entityId: before.id,
            details: request.body,
          });
          return toCourse(course!);
        },
      );

      // The course's teacher, or null for none.
      app.put(
        '/courses/:id/teacher',
        { schema: { params: id, body: z.object({ teacherId: z.uuid().nullable() }), response: ok } },
        async (request) => {
          const course = await findCourse(db, request.params.id);
          const teacher = request.body.teacherId ? await assignableTeacher(db, request.body.teacherId) : null;
          await db
            .update(courses)
            .set({
              teacherId: teacher?.id ?? null,
              ...(teacher ? { instructorName: teacher.fullName } : {}),
              updatedAt: sql`now()`,
            })
            .where(eq(courses.id, course.id));
          await recordClientAudit(db, request.integrationClient, {
            action: 'course.update',
            entityType: 'course',
            entityId: course.id,
            details: request.body,
          });
          return { ok: true as const };
        },
      );

      // --- Students of a course: they log in to the app with their mobile number ---
      app.get(
        '/courses/:id/students',
        {
          schema: {
            params: id,
            response: {
              200: z.object({
                items: z.array(
                  z.object({
                    id: z.uuid(),
                    fullName: z.string().nullable(),
                    phone: z.string().nullable(),
                    source: z.enum(['purchase', 'free', 'admin_assigned', 'lms_assigned']),
                    startsAt: z.date(),
                    expiresAt: z.date().nullable(),
                  }),
                ),
              }),
            },
          },
        },
        async (request) => {
          const course = await findCourse(db, request.params.id);
          return { items: await courseStudents(db, course.id) };
        },
      );

      // One wrong number does not stop the others.
      app.post(
        '/courses/:id/students',
        {
          schema: {
            params: id,
            body: z.object({
              students: z.array(z.object({ phone: z.string().max(20), fullName })).min(1).max(50),
            }),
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
          const course = await findCourse(db, request.params.id);
          const { students } = request.body;

          const addOne = async (student: (typeof students)[number]) => {
            const { phone } = student;
            try {
              const given = await giveCourse(db, course, student, request.integrationClient, provisionAuthUser);
              return { phone, id: given.id, result: given.added ? ('added' as const) : ('already_added' as const), message: null };
            } catch (err) {
              if (!(err instanceof AppError)) request.log.error({ err }, 'Giving a student the course failed');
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
        { schema: { params: z.object({ id: z.uuid(), userId: z.uuid() }), response: ok } },
        async (request) => {
          await takeCourse(db, request.params.id, request.params.userId, request.integrationClient);
          return { ok: true as const };
        },
      );
    },
    { prefix: '/v1/integration' },
  );
};

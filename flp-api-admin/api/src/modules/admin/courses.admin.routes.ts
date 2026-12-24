import { and, asc, desc, eq, inArray, like, or, sql } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Db } from '../../db/client.js';
import { categories, courseSections, courses, enrollments, lessons, type Course } from '../../db/schema/index.js';
import { AppError } from '../../lib/errors.js';
import { slugify, slugPattern } from '../../lib/slug.js';
import { recordAudit } from './audit.js';
import { assignableTeacher } from '../teachers/teachers.repo.js';
import { assertSameSet } from './reorder.js';

const id = z.object({ id: z.uuid() });
const MAX_PRICE_PAISE = 10_000_000; // ₹1,00,000

const courseFields = {
  title: z.string().trim().min(3, 'Title must be 3–150 characters').max(150, 'Title must be 3–150 characters'),
  slug: z.string().trim().max(100).regex(slugPattern, 'Use lowercase letters, numbers and dashes'),
  categoryId: z.uuid().nullable(),
  shortDescription: z.string().trim().max(300),
  description: z.string().trim().max(10_000),
  thumbnailUrl: z.url().nullable(),
  instructorName: z.string().trim().min(2, 'Instructor name is required').max(100),
  teacherId: z.uuid().nullable(),
  pricePaise: z.number().int().min(0, 'Price cannot be negative').max(MAX_PRICE_PAISE),
  validityDays: z.number().int().min(1).max(3650).nullable(),
  status: z.enum(['draft', 'published', 'archived']),
};

const createCourseBody = z.object({
  ...courseFields,
  instructorName: courseFields.instructorName.optional(),
  teacherId: courseFields.teacherId.optional(),
  slug: courseFields.slug.optional(),
  categoryId: courseFields.categoryId.optional(),
  shortDescription: courseFields.shortDescription.default(''),
  description: courseFields.description.default(''),
  thumbnailUrl: courseFields.thumbnailUrl.optional(),
  validityDays: courseFields.validityDays.optional(),
  status: courseFields.status.default('draft'),
}).refine((b) => b.teacherId || b.instructorName, { message: 'Choose a teacher', path: ['teacherId'] });
const updateCourseBody = z.object(courseFields).partial();

// A chosen teacher also sets the name shown to students.
async function teacherFields(db: Db, body: { teacherId?: string | null; instructorName?: string }) {
  if (!body.teacherId) return {};
  const teacher = await assignableTeacher(db, body.teacherId);
  return { teacherId: teacher.id, instructorName: teacher.fullName };
}

const lessonSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  type: z.enum(['video', 'pdf', 'text']),
  durationSeconds: z.number().int().nullable(),
  isFreePreview: z.boolean(),
  bunnyVideoId: z.string().nullable(),
  // A PDF lesson's file has been uploaded.
  hasFile: z.boolean(),
  body: z.string().nullable(),
  sortOrder: z.number().int(),
});

const courseDetailSchema = z.object({
  id: z.uuid(),
  slug: z.string(),
  title: z.string(),
  shortDescription: z.string(),
  description: z.string(),
  thumbnailUrl: z.string().nullable(),
  instructorName: z.string(),
  teacherId: z.uuid().nullable(),
  pricePaise: z.number().int(),
  validityDays: z.number().int().nullable(),
  status: z.enum(['draft', 'published', 'archived']),
  publishedAt: z.date().nullable(),
  categoryId: z.uuid().nullable(),
  createdAt: z.date(),
  updatedAt: z.date(),
  sections: z.array(z.object({ id: z.uuid(), title: z.string(), sortOrder: z.number().int(), lessons: z.array(lessonSchema) })),
});

const lessonFields = {
  title: z.string().trim().min(1, 'Title is required').max(150),
  type: z.enum(['video', 'pdf', 'text']),
  durationSeconds: z.number().int().min(0).max(24 * 60 * 60).nullable(),
  isFreePreview: z.boolean(),
  body: z.string().max(20_000).nullable(),
  bunnyVideoId: z.string().trim().max(200).nullable(),
};

export async function uniqueSlug(db: Db, base: string): Promise<string> {
  const rows = await db
    .select({ slug: courses.slug })
    .from(courses)
    .where(or(eq(courses.slug, base), like(courses.slug, `${base}-%`)));
  const taken = new Set(rows.map((r) => r.slug));
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`;
}

async function assertCategory(db: Db, categoryId: string | null | undefined) {
  if (!categoryId) return;
  const [row] = await db.select({ id: categories.id }).from(categories).where(eq(categories.id, categoryId));
  if (!row) throw new AppError(400, 'VALIDATION_ERROR', 'That category does not exist');
}

async function loadCourse(db: Db, courseId: string): Promise<Course> {
  const [course] = await db.select().from(courses).where(eq(courses.id, courseId));
  if (!course) throw new AppError(404, 'COURSE_NOT_FOUND', 'Course not found');
  return course;
}

async function courseDetail(db: Db, courseId: string) {
  const course = await loadCourse(db, courseId);
  const sections = await db
    .select()
    .from(courseSections)
    .where(eq(courseSections.courseId, courseId))
    .orderBy(asc(courseSections.sortOrder), asc(courseSections.title));
  const sectionIds = sections.map((s) => s.id);
  const rows = sectionIds.length
    ? await db.select().from(lessons).where(inArray(lessons.sectionId, sectionIds)).orderBy(asc(lessons.sortOrder))
    : [];
  return {
    ...course,
    sections: sections.map((s) => ({
      id: s.id,
      title: s.title,
      sortOrder: s.sortOrder,
      lessons: rows
        .filter((l) => l.sectionId === s.id)
        .map((l) => ({
          id: l.id,
          title: l.title,
          type: l.type,
          durationSeconds: l.durationSeconds,
          isFreePreview: l.isFreePreview,
          bunnyVideoId: l.bunnyVideoId,
          hasFile: Boolean(l.filePath),
          body: l.body,
          sortOrder: l.sortOrder,
        })),
    })),
  };
}

async function sectionCourseId(db: Db, sectionId: string): Promise<string> {
  const [row] = await db.select({ courseId: courseSections.courseId }).from(courseSections).where(eq(courseSections.id, sectionId));
  if (!row) throw new AppError(404, 'SECTION_NOT_FOUND', 'Section not found');
  return row.courseId;
}

const touchCourse = (db: Db, courseId: string) =>
  db.update(courses).set({ updatedAt: sql`now()` }).where(eq(courses.id, courseId));

export const adminCoursesRoutes: FastifyPluginAsyncZod<{ db: Db }> = async (app, { db }) => {
  const admin = { onRequest: [app.authenticate, app.requireAdmin] };
  const audit = (adminId: string, action: string, entityType: string, entityId: string, details?: unknown) =>
    recordAudit(db, { adminId, action, entityType, entityId, details });

  app.get(
    '/v1/admin/courses',
    {
      ...admin,
      schema: {
        response: {
          200: z.array(
            z.object({
              id: z.uuid(),
              slug: z.string(),
              title: z.string(),
              status: z.enum(['draft', 'published', 'archived']),
              pricePaise: z.number().int(),
              instructorName: z.string(),
              teacherId: z.uuid().nullable(),
              category: z.object({ id: z.uuid(), name: z.string() }).nullable(),
              lessonCount: z.number().int(),
              studentCount: z.number().int(),
              updatedAt: z.date(),
            }),
          ),
        },
      },
    },
    async () => {
      const rows = await db
        .select({
          course: courses,
          categoryName: categories.name,
          lessonCount: sql<number>`(select count(*)::int from ${lessons} l join ${courseSections} s on s.id = l.section_id where s.course_id = ${courses.id})`,
          studentCount: sql<number>`(select count(distinct e.user_id)::int from ${enrollments} e where e.course_id = ${courses.id} and e.status = 'active' and (e.expires_at is null or e.expires_at > now()))`,
        })
        .from(courses)
        .leftJoin(categories, eq(courses.categoryId, categories.id))
        .orderBy(desc(courses.updatedAt));
      return rows.map((r) => ({
        id: r.course.id,
        slug: r.course.slug,
        title: r.course.title,
        status: r.course.status,
        pricePaise: r.course.pricePaise,
        instructorName: r.course.instructorName,
        teacherId: r.course.teacherId,
        category: r.course.categoryId && r.categoryName ? { id: r.course.categoryId, name: r.categoryName } : null,
        lessonCount: r.lessonCount,
        studentCount: r.studentCount,
        updatedAt: r.course.updatedAt,
      }));
    },
  );

  app.post(
    '/v1/admin/courses',
    { ...admin, schema: { body: createCourseBody, response: { 201: courseDetailSchema } } },
    async (request, reply) => {
      const body = request.body;
      await assertCategory(db, body.categoryId);
      if (body.slug) {
        const [taken] = await db.select({ id: courses.id }).from(courses).where(eq(courses.slug, body.slug));
        if (taken) throw new AppError(409, 'SLUG_TAKEN', 'Another course already uses this web address');
      }
      const slug = body.slug ?? (await uniqueSlug(db, slugify(body.title)));
      const teacher = await teacherFields(db, body);
      const [course] = await db
        .insert(courses)
        .values({
          ...body,
          instructorName: body.instructorName ?? '',
          ...teacher,
          slug,
          categoryId: body.categoryId ?? null,
          thumbnailUrl: body.thumbnailUrl ?? null,
          validityDays: body.validityDays ?? null,
          publishedAt: body.status === 'published' ? new Date() : null,
        })
        .returning();
      await audit(request.profile.id, 'course.create', 'course', course!.id, { title: course!.title });
      return reply.status(201).send(await courseDetail(db, course!.id));
    },
  );

  app.get(
    '/v1/admin/courses/:id',
    { ...admin, schema: { params: id, response: { 200: courseDetailSchema } } },
    async (request) => courseDetail(db, request.params.id),
  );

  app.patch(
    '/v1/admin/courses/:id',
    { ...admin, schema: { params: id, body: updateCourseBody, response: { 200: courseDetailSchema } } },
    async (request) => {
      const course = await loadCourse(db, request.params.id);
      const body = request.body;
      await assertCategory(db, body.categoryId);
      if (body.slug && body.slug !== course.slug) {
        const [taken] = await db.select({ id: courses.id }).from(courses).where(eq(courses.slug, body.slug));
        if (taken) throw new AppError(409, 'SLUG_TAKEN', 'Another course already uses this web address');
      }
      await db
        .update(courses)
        .set({
          ...body,
          ...(await teacherFields(db, body)),
          ...(body.status === 'published' && !course.publishedAt ? { publishedAt: new Date() } : {}),
          updatedAt: sql`now()`,
        })
        .where(eq(courses.id, course.id));
      await audit(request.profile.id, 'course.update', 'course', course.id, body);
      return courseDetail(db, course.id);
    },
  );

  app.post(
    '/v1/admin/courses/:id/sections',
    {
      ...admin,
      schema: {
        params: id,
        body: z.object({ title: z.string().trim().min(1, 'Title is required').max(150) }),
        response: { 201: z.object({ id: z.uuid(), title: z.string(), sortOrder: z.number().int() }) },
      },
    },
    async (request, reply) => {
      const course = await loadCourse(db, request.params.id);
      const [max] = await db
        .select({ value: sql<number>`coalesce(max(${courseSections.sortOrder}), -1)::int` })
        .from(courseSections)
        .where(eq(courseSections.courseId, course.id));
      const [section] = await db
        .insert(courseSections)
        .values({ courseId: course.id, title: request.body.title, sortOrder: (max?.value ?? -1) + 1 })
        .returning();
      await touchCourse(db, course.id);
      await audit(request.profile.id, 'section.create', 'section', section!.id, { courseId: course.id });
      return reply.status(201).send({ id: section!.id, title: section!.title, sortOrder: section!.sortOrder });
    },
  );

  app.patch(
    '/v1/admin/sections/:id',
    {
      ...admin,
      schema: { params: id, body: z.object({ title: z.string().trim().min(1).max(150) }) },
    },
    async (request) => {
      const courseId = await sectionCourseId(db, request.params.id);
      const [section] = await db
        .update(courseSections)
        .set({ title: request.body.title })
        .where(eq(courseSections.id, request.params.id))
        .returning();
      await touchCourse(db, courseId);
      await audit(request.profile.id, 'section.update', 'section', section!.id, request.body);
      return { id: section!.id, title: section!.title, sortOrder: section!.sortOrder };
    },
  );

  app.delete('/v1/admin/sections/:id', { ...admin, schema: { params: id } }, async (request) => {
    const courseId = await sectionCourseId(db, request.params.id);
    await db.delete(courseSections).where(eq(courseSections.id, request.params.id));
    await touchCourse(db, courseId);
    await audit(request.profile.id, 'section.delete', 'section', request.params.id, { courseId });
    return { ok: true };
  });

  app.put(
    '/v1/admin/courses/:id/sections/order',
    { ...admin, schema: { params: id, body: z.object({ sectionIds: z.array(z.uuid()).min(1).max(500) }) } },
    async (request) => {
      const course = await loadCourse(db, request.params.id);
      const existing = await db
        .select({ id: courseSections.id })
        .from(courseSections)
        .where(eq(courseSections.courseId, course.id));
      assertSameSet(request.body.sectionIds, existing.map((s) => s.id));
      await db.transaction(async (tx) => {
        for (const [index, sectionId] of request.body.sectionIds.entries()) {
          await tx.update(courseSections).set({ sortOrder: index }).where(eq(courseSections.id, sectionId));
        }
      });
      await touchCourse(db, course.id);
      await audit(request.profile.id, 'section.reorder', 'course', course.id, request.body);
      return { ok: true };
    },
  );

  app.post(
    '/v1/admin/sections/:id/lessons',
    {
      ...admin,
      schema: {
        params: id,
        body: z.object({
          ...lessonFields,
          durationSeconds: lessonFields.durationSeconds.optional(),
          isFreePreview: lessonFields.isFreePreview.default(false),
          body: lessonFields.body.optional(),
          bunnyVideoId: lessonFields.bunnyVideoId.optional(),
        }),
        response: { 201: lessonSchema },
      },
    },
    async (request, reply) => {
      const courseId = await sectionCourseId(db, request.params.id);
      const [max] = await db
        .select({ value: sql<number>`coalesce(max(${lessons.sortOrder}), -1)::int` })
        .from(lessons)
        .where(eq(lessons.sectionId, request.params.id));
      const b = request.body;
      const [lesson] = await db
        .insert(lessons)
        .values({
          sectionId: request.params.id,
          title: b.title,
          type: b.type,
          durationSeconds: b.durationSeconds ?? null,
          isFreePreview: b.isFreePreview,
          body: b.body ?? null,
          bunnyVideoId: b.bunnyVideoId || null,
          sortOrder: (max?.value ?? -1) + 1,
        })
        .returning();
      await touchCourse(db, courseId);
      await audit(request.profile.id, 'lesson.create', 'lesson', lesson!.id, { courseId, title: lesson!.title });
      return reply.status(201).send({ ...lesson!, hasFile: Boolean(lesson!.filePath) });
    },
  );

  async function lessonCourseId(lessonId: string): Promise<string> {
    const [row] = await db
      .select({ courseId: courseSections.courseId })
      .from(lessons)
      .innerJoin(courseSections, eq(lessons.sectionId, courseSections.id))
      .where(eq(lessons.id, lessonId));
    if (!row) throw new AppError(404, 'LESSON_NOT_FOUND', 'Lesson not found');
    return row.courseId;
  }

  app.patch(
    '/v1/admin/lessons/:id',
    { ...admin, schema: { params: id, body: z.object(lessonFields).partial(), response: { 200: lessonSchema } } },
    async (request) => {
      const courseId = await lessonCourseId(request.params.id);
      const b = request.body;
      const [lesson] = await db
        .update(lessons)
        .set({ ...b, ...(b.bunnyVideoId !== undefined ? { bunnyVideoId: b.bunnyVideoId || null } : {}) })
        .where(eq(lessons.id, request.params.id))
        .returning();
      await touchCourse(db, courseId);
      await audit(request.profile.id, 'lesson.update', 'lesson', lesson!.id, b);
      return { ...lesson!, hasFile: Boolean(lesson!.filePath) };
    },
  );

  app.delete('/v1/admin/lessons/:id', { ...admin, schema: { params: id } }, async (request) => {
    const courseId = await lessonCourseId(request.params.id);
    await db.delete(lessons).where(eq(lessons.id, request.params.id));
    await touchCourse(db, courseId);
    await audit(request.profile.id, 'lesson.delete', 'lesson', request.params.id, { courseId });
    return { ok: true };
  });

  app.put(
    '/v1/admin/sections/:id/lessons/order',
    { ...admin, schema: { params: id, body: z.object({ lessonIds: z.array(z.uuid()).min(1).max(500) }) } },
    async (request) => {
      const courseId = await sectionCourseId(db, request.params.id);
      const existing = await db.select({ id: lessons.id }).from(lessons).where(eq(lessons.sectionId, request.params.id));
      assertSameSet(request.body.lessonIds, existing.map((l) => l.id));
      await db.transaction(async (tx) => {
        for (const [index, lessonId] of request.body.lessonIds.entries()) {
          await tx.update(lessons).set({ sortOrder: index }).where(and(eq(lessons.id, lessonId), eq(lessons.sectionId, request.params.id)));
        }
      });
      await touchCourse(db, courseId);
      await audit(request.profile.id, 'lesson.reorder', 'section', request.params.id, request.body);
      return { ok: true };
    },
  );
};

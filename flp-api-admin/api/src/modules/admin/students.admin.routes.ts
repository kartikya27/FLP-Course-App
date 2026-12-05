import { and, desc, eq, ilike, isNull, like, or, sql, type SQL } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Db } from '../../db/client.js';
import { batches, batchMembers, courses, enrollments, liveClasses, orders, profiles, type Enrollment } from '../../db/schema/index.js';
import { AppError } from '../../lib/errors.js';
import { normalizeIndianPhone } from '../../lib/phone.js';
import { activeCourseEnrollment, hasLiveClassAccess } from '../access/access.repo.js';
import type { ProvisionAuthUser } from '../auth/demo-auth.js';
import { ensureProfile, updateProfile } from '../profiles/profiles.repo.js';
import { assertBranch } from '../branches/branches.admin.routes.js';
import { recordAudit } from './audit.js';
import { adminOrderRows, adminOrderSchema, toAdminOrder } from './orders.admin.js';

const PAGE_SIZE = 20;
const id = z.object({ id: z.uuid() });

const studentSchema = z.object({
  id: z.uuid(),
  fullName: z.string().nullable(),
  phone: z.string().nullable(),
  email: z.string().nullable(),
  status: z.enum(['active', 'blocked']),
  branchId: z.uuid().nullable(),
  createdAt: z.date(),
  enrollmentCount: z.number().int(),
});

const enrollmentSchema = z.object({
  id: z.uuid(),
  item: z.object({ type: z.enum(['course', 'live_class']), id: z.uuid(), title: z.string() }),
  source: z.enum(['purchase', 'free', 'admin_assigned']),
  status: z.enum(['active', 'revoked']),
  startsAt: z.date(),
  expiresAt: z.date().nullable(),
  isActive: z.boolean(),
});

const studentBatchSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  status: z.enum(['active', 'completed', 'archived']),
  mode: z.enum(['online', 'offline']),
  addedAt: z.date(),
});

// Who has a course: one row per active access record (bought, free or given by the admin).
const courseStudentSchema = z.object({
  enrollmentId: z.uuid(),
  student: z.object({ id: z.uuid(), fullName: z.string().nullable(), phone: z.string().nullable() }),
  source: z.enum(['purchase', 'free', 'admin_assigned']),
  startsAt: z.date(),
  expiresAt: z.date().nullable(),
  isActive: z.boolean(),
});

const enrollmentCount = sql<number>`(select count(*)::int from ${enrollments} e where e.user_id = ${profiles.id}
  and e.status = 'active' and (e.expires_at is null or e.expires_at > now()))`;

async function loadStudent(db: Db, studentId: string) {
  const [row] = await db
    .select({ profile: profiles, enrollmentCount })
    .from(profiles)
    .where(and(eq(profiles.id, studentId), eq(profiles.role, 'student')));
  if (!row) throw new AppError(404, 'STUDENT_NOT_FOUND', 'Student not found');
  return toStudent(row);
}

function toStudent(r: { profile: typeof profiles.$inferSelect; enrollmentCount: number }) {
  const p = r.profile;
  return {
    id: p.id,
    fullName: p.fullName,
    phone: p.phone,
    email: p.email,
    status: p.status,
    branchId: p.branchId,
    createdAt: p.createdAt,
    enrollmentCount: r.enrollmentCount,
  };
}

async function enrollmentDtos(db: Db, where: SQL) {
  const rows = await db
    .select({ enrollment: enrollments, courseTitle: courses.title, liveClassTitle: liveClasses.title })
    .from(enrollments)
    .leftJoin(courses, eq(enrollments.courseId, courses.id))
    .leftJoin(liveClasses, eq(enrollments.liveClassId, liveClasses.id))
    .where(where)
    .orderBy(desc(enrollments.createdAt));
  return rows.map((r) => toEnrollment(r.enrollment, r.courseTitle ?? r.liveClassTitle ?? 'Removed item'));
}

function toEnrollment(e: Enrollment, title: string) {
  return {
    id: e.id,
    item: e.courseId
      ? { type: 'course' as const, id: e.courseId, title }
      : { type: 'live_class' as const, id: e.liveClassId!, title },
    source: e.source,
    status: e.status,
    startsAt: e.startsAt,
    expiresAt: e.expiresAt,
    isActive: e.status === 'active' && (!e.expiresAt || e.expiresAt.getTime() > Date.now()),
  };
}

export const adminStudentsRoutes: FastifyPluginAsyncZod<{ db: Db; provisionAuthUser?: ProvisionAuthUser }> = async (
  app,
  { db, provisionAuthUser },
) => {
  const admin = { onRequest: [app.authenticate, app.requireAdmin] };

  app.get(
    '/v1/admin/students',
    {
      ...admin,
      schema: {
        querystring: z.object({
          search: z.string().trim().max(100).optional(),
          // A branch's students, or 'none' for students not yet given a branch.
          branchId: z.union([z.uuid(), z.literal('none')]).optional(),
          page: z.coerce.number().int().min(1).max(1000).default(1),
        }),
        response: {
          200: z.object({ items: z.array(studentSchema), total: z.number().int(), page: z.number().int(), pageSize: z.number().int() }),
        },
      },
    },
    async (request) => {
      const { search, page, branchId } = request.query;
      const conditions: SQL[] = [eq(profiles.role, 'student')];
      if (branchId) conditions.push(branchId === 'none' ? isNull(profiles.branchId) : eq(profiles.branchId, branchId));
      if (search) {
        const digits = search.replace(/\D/g, '');
        const matches: SQL[] = [ilike(profiles.fullName, `%${search.replace(/[\\%_]/g, (c) => `\\${c}`)}%`)];
        if (digits.length >= 3) matches.push(like(profiles.phone, `%${digits}%`));
        conditions.push(or(...matches)!);
      }
      const where = and(...conditions);
      const rows = await db
        .select({ profile: profiles, enrollmentCount })
        .from(profiles)
        .where(where)
        .orderBy(desc(profiles.createdAt))
        .limit(PAGE_SIZE)
        .offset((page - 1) * PAGE_SIZE);
      const [count] = await db.select({ total: sql<number>`count(*)::int` }).from(profiles).where(where);
      return { items: rows.map(toStudent), total: count?.total ?? 0, page, pageSize: PAGE_SIZE };
    },
  );

  app.post(
    '/v1/admin/students',
    {
      ...admin,
      schema: {
        body: z.object({
          phone: z.string().max(20),
          fullName: z.string().trim().min(2, 'Enter the full name').max(80),
          email: z.email().nullable().optional(),
          branchId: z.uuid().nullable().optional(),
        }),
        response: { 201: studentSchema },
      },
    },
    async (request, reply) => {
      const phone = normalizeIndianPhone(request.body.phone);
      if (!phone) throw new AppError(400, 'VALIDATION_ERROR', 'Enter a valid 10-digit mobile number');
      const [existing] = await db.select({ id: profiles.id }).from(profiles).where(eq(profiles.phone, phone));
      if (existing) throw new AppError(409, 'STUDENT_EXISTS', 'A student with this number already exists');
      await assertBranch(db, request.body.branchId);
      if (!provisionAuthUser) {
        throw new AppError(503, 'ACCOUNTS_NOT_CONFIGURED', 'Adding students needs the Supabase service-role key');
      }
      const studentId = await provisionAuthUser({ phone });
      await ensureProfile(db, { id: studentId, phone, email: request.body.email ?? null });
      await updateProfile(db, studentId, { fullName: request.body.fullName });
      if (request.body.branchId) {
        await db.update(profiles).set({ branchId: request.body.branchId }).where(eq(profiles.id, studentId));
      }
      await recordAudit(db, {
        adminId: request.profile.id,
        action: 'student.create',
        entityType: 'student',
        entityId: studentId,
        details: { phone },
      });
      return reply.status(201).send(await loadStudent(db, studentId));
    },
  );

  app.get(
    '/v1/admin/students/:id',
    {
      ...admin,
      schema: {
        params: id,
        response: {
          200: z.object({
            student: studentSchema,
            enrollments: z.array(enrollmentSchema),
            batches: z.array(studentBatchSchema),
            orders: z.array(adminOrderSchema),
          }),
        },
      },
    },
    async (request) => {
      const student = await loadStudent(db, request.params.id);
      const orderRows = await adminOrderRows(db).where(eq(orders.userId, student.id)).limit(100);
      const batchRows = await db
        .select({ id: batches.id, name: batches.name, status: batches.status, mode: batchMembers.mode, addedAt: batchMembers.addedAt })
        .from(batchMembers)
        .innerJoin(batches, eq(batchMembers.batchId, batches.id))
        .where(eq(batchMembers.userId, student.id))
        .orderBy(desc(batchMembers.addedAt));
      return {
        student,
        enrollments: await enrollmentDtos(db, eq(enrollments.userId, student.id)),
        batches: batchRows,
        orders: orderRows.map(toAdminOrder),
      };
    },
  );

  app.patch(
    '/v1/admin/students/:id',
    {
      ...admin,
      schema: {
        params: id,
        body: z.object({
          status: z.enum(['active', 'blocked']).optional(),
          fullName: z.string().trim().min(2).max(80).optional(),
          branchId: z.uuid().nullable().optional(),
        }),
        response: { 200: studentSchema },
      },
    },
    async (request) => {
      const student = await loadStudent(db, request.params.id);
      await assertBranch(db, request.body.branchId);
      await db
        .update(profiles)
        .set({ ...request.body, updatedAt: sql`now()` })
        .where(eq(profiles.id, student.id));
      await recordAudit(db, {
        adminId: request.profile.id,
        action: 'student.update',
        entityType: 'student',
        entityId: student.id,
        details: request.body,
      });
      return loadStudent(db, student.id);
    },
  );

  app.post(
    '/v1/admin/students/:id/enrollments',
    {
      ...admin,
      schema: {
        params: id,
        body: z
          .object({
            courseId: z.uuid().optional(),
            liveClassId: z.uuid().optional(),
            expiresAt: z.coerce.date().nullable().optional(),
          })
          .refine((b) => Boolean(b.courseId) !== Boolean(b.liveClassId), { message: 'Choose one course or one live class' }),
        response: { 201: enrollmentSchema },
      },
    },
    async (request, reply) => {
      const student = await loadStudent(db, request.params.id);
      const { courseId, liveClassId, expiresAt } = request.body;
      if (expiresAt && expiresAt.getTime() <= Date.now()) {
        throw new AppError(400, 'VALIDATION_ERROR', 'The expiry date must be in the future');
      }

      let title: string;
      if (courseId) {
        const [course] = await db.select().from(courses).where(eq(courses.id, courseId));
        if (!course) throw new AppError(404, 'COURSE_NOT_FOUND', 'Course not found');
        if (await activeCourseEnrollment(db, student.id, courseId)) {
          throw new AppError(409, 'ALREADY_ENROLLED', 'This student already has this course');
        }
        title = course.title;
      } else {
        const [liveClass] = await db.select().from(liveClasses).where(eq(liveClasses.id, liveClassId!));
        if (!liveClass) throw new AppError(404, 'LIVE_CLASS_NOT_FOUND', 'Live class not found');
        const [profile] = await db.select().from(profiles).where(eq(profiles.id, student.id));
        if (await hasLiveClassAccess(db, profile!, liveClass)) {
          throw new AppError(409, 'ALREADY_ENROLLED', 'This student already has this live class');
        }
        title = liveClass.title;
      }

      const [created] = await db
        .insert(enrollments)
        .values({
          userId: student.id,
          courseId: courseId ?? null,
          liveClassId: liveClassId ?? null,
          source: 'admin_assigned',
          grantedBy: request.profile.id,
          expiresAt: expiresAt ?? null,
        })
        .onConflictDoNothing()
        .returning();
      if (!created) throw new AppError(409, 'ALREADY_ENROLLED', 'This student already has access');
      await recordAudit(db, {
        adminId: request.profile.id,
        action: 'enrollment.create',
        entityType: 'enrollment',
        entityId: created.id,
        details: { studentId: student.id, courseId, liveClassId, expiresAt },
      });
      return reply.status(201).send(toEnrollment(created, title));
    },
  );

  app.get(
    '/v1/admin/courses/:id/students',
    { ...admin, schema: { params: id, response: { 200: z.array(courseStudentSchema) } } },
    async (request) => {
      const [course] = await db.select({ id: courses.id }).from(courses).where(eq(courses.id, request.params.id));
      if (!course) throw new AppError(404, 'COURSE_NOT_FOUND', 'Course not found');
      const rows = await db
        .select({ enrollment: enrollments, fullName: profiles.fullName, phone: profiles.phone })
        .from(enrollments)
        .innerJoin(profiles, eq(enrollments.userId, profiles.id))
        .where(and(eq(enrollments.courseId, course.id), eq(enrollments.status, 'active')))
        .orderBy(desc(enrollments.createdAt))
        .limit(1000);
      return rows.map(({ enrollment: e, fullName, phone }) => {
        const dto = toEnrollment(e, '');
        return {
          enrollmentId: e.id,
          student: { id: e.userId, fullName, phone },
          source: dto.source,
          startsAt: dto.startsAt,
          expiresAt: dto.expiresAt,
          isActive: dto.isActive,
        };
      });
    },
  );

  app.delete('/v1/admin/enrollments/:id', { ...admin, schema: { params: id } }, async (request) => {
    const [found] = await db.select().from(enrollments).where(eq(enrollments.id, request.params.id));
    if (!found) throw new AppError(404, 'ENROLLMENT_NOT_FOUND', 'Access record not found');
    if (found.status === 'active') {
      await db.update(enrollments).set({ status: 'revoked' }).where(eq(enrollments.id, found.id));
      await recordAudit(db, {
        adminId: request.profile.id,
        action: 'enrollment.revoke',
        entityType: 'enrollment',
        entityId: found.id,
        details: { studentId: found.userId },
      });
    }
    return { ok: true };
  });
};


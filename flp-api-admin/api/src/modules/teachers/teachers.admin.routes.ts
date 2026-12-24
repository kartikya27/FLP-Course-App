import { and, asc, eq, gt, inArray, isNull, sql } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { teacherWelcomeEmail } from '../messaging/emails.js';
import { emailQuietly } from '../messaging/messaging.js';
import type { Db } from '../../db/client.js';
import { batchMembers, batches, courses, liveClasses, teachers, type Teacher } from '../../db/schema/index.js';
import { AppError } from '../../lib/errors.js';
import { normalizeIndianPhone } from '../../lib/phone.js';
import { recordAudit } from '../admin/audit.js';
import { assertBranch } from '../branches/branches.admin.routes.js';
import type { ProvisionAuthUser } from '../auth/demo-auth.js';
import { ensureTeacherLogin, findTeacher, syncTeacherName } from './teachers.repo.js';
import { teacherSchema, toTeacherDto } from './teachers.dto.js';

const id = z.object({ id: z.uuid() });

const fields = {
  fullName: z.string().trim().min(2, 'Enter the full name').max(80),
  email: z.email('Enter a valid email').trim().toLowerCase().nullable(),
  phone: z.string().trim().max(20).nullable(),
  headline: z.string().trim().max(120),
  bio: z.string().trim().max(3000),
  photoUrl: z.url('Enter a full image link (https://…)').nullable(),
  zoomUser: z.string().trim().max(200).nullable(),
  branchId: z.uuid().nullable(),
};

function phoneOrNull(phone: string | null | undefined): string | null | undefined {
  if (phone === undefined || phone === null || phone === '') return phone === '' ? null : phone;
  const normalized = normalizeIndianPhone(phone);
  if (!normalized) throw new AppError(400, 'VALIDATION_ERROR', 'Enter a valid 10-digit mobile number');
  return normalized;
}

async function assertEmailFree(db: Db, email: string | null | undefined, exceptId?: string) {
  if (!email) return;
  const [row] = await db.select({ id: teachers.id }).from(teachers).where(eq(sql`lower(${teachers.email})`, email.toLowerCase()));
  if (row && row.id !== exceptId) throw new AppError(409, 'TEACHER_EXISTS', 'A teacher with this email already exists');
}

// Subqueries name outer tables explicitly: drizzle leaves columns unqualified in single-table selects.
const listItem = teacherSchema.extend({ courseCount: z.number().int(), batchCount: z.number().int() });

export const teachersAdminRoutes: FastifyPluginAsyncZod<{ db: Db; provisionAuthUser?: ProvisionAuthUser }> = async (
  app,
  { db, provisionAuthUser },
) => {
  const admin = { onRequest: [app.authenticate, app.requireAdmin] };

  app.get(
    '/v1/admin/teachers',
    {
      ...admin,
      schema: {
        querystring: z.object({
          status: z.enum(['active', 'inactive']).optional(),
          branchId: z.union([z.uuid(), z.literal('none')]).optional(),
        }),
        response: { 200: z.array(listItem) },
      },
    },
    async (request) => {
      const rows = await db
        .select({
          teacher: teachers,
          courseCount: sql<number>`(select count(*)::int from ${courses} c where c.teacher_id = "teachers"."id")`,
          batchCount: sql<number>`(select count(*)::int from ${batches} b where b.teacher_id = "teachers"."id" and b.status <> 'archived')`,
        })
        .from(teachers)
        .where(
          and(
            request.query.status ? eq(teachers.status, request.query.status) : undefined,
            request.query.branchId
              ? request.query.branchId === 'none'
                ? isNull(teachers.branchId)
                : eq(teachers.branchId, request.query.branchId)
              : undefined,
          ),
        )
        .orderBy(asc(teachers.status), asc(teachers.fullName));
      return rows.map((r) => ({ ...toTeacherDto(r.teacher), courseCount: r.courseCount, batchCount: r.batchCount }));
    },
  );

  app.post(
    '/v1/admin/teachers',
    {
      ...admin,
      schema: {
        body: z.object({
          fullName: fields.fullName,
          email: fields.email.optional(),
          phone: fields.phone.optional(),
          headline: fields.headline.default(''),
          bio: fields.bio.default(''),
          photoUrl: fields.photoUrl.optional(),
          zoomUser: fields.zoomUser.optional(),
          branchId: fields.branchId.optional(),
        }),
        response: { 201: teacherSchema },
      },
    },
    async (request, reply) => {
      const b = request.body;
      await assertEmailFree(db, b.email);
      await assertBranch(db, b.branchId);
      const [created] = await db
        .insert(teachers)
        .values({
          fullName: b.fullName,
          email: b.email ?? null,
          phone: phoneOrNull(b.phone) ?? null,
          headline: b.headline,
          bio: b.bio,
          photoUrl: b.photoUrl ?? null,
          zoomUser: b.zoomUser || null,
          branchId: b.branchId ?? null,
        })
        .returning();
      const login = await ensureTeacherLogin(db, created!, provisionAuthUser);
      await recordAudit(db, { adminId: request.profile.id, action: 'teacher.create', entityType: 'teacher', entityId: created!.id });
      // With email login codes on, the teacher hears how to log in.
      if (login && created!.email) {
        void emailQuietly(
          app.mailer,
          request.log,
          teacherWelcomeEmail({ to: created!.email, name: created!.fullName, loginUrl: app.adminPanelUrl ?? undefined }),
        );
      }
      reply.code(201);
      return toTeacherDto(await findTeacher(db, created!.id));
    },
  );

  app.get(
    '/v1/admin/teachers/:id',
    {
      ...admin,
      schema: {
        params: id,
        response: {
          200: z.object({
            teacher: teacherSchema,
            courses: z.array(z.object({ id: z.uuid(), title: z.string(), status: z.string() })),
            batches: z.array(z.object({ id: z.uuid(), name: z.string(), status: z.string(), memberCount: z.number().int() })),
            upcomingClasses: z.array(z.object({ id: z.uuid(), title: z.string(), startsAt: z.date(), durationMinutes: z.number().int() })),
          }),
        },
      },
    },
    async (request) => {
      const teacher = await findTeacher(db, request.params.id);
      const [courseRows, batchRows, classRows] = await Promise.all([
        db.select({ id: courses.id, title: courses.title, status: courses.status }).from(courses).where(eq(courses.teacherId, teacher.id)).orderBy(asc(courses.title)),
        db
          .select({
            id: batches.id,
            name: batches.name,
            status: batches.status,
            memberCount: sql<number>`(select count(*)::int from ${batchMembers} m where m.batch_id = "batches"."id")`,
          })
          .from(batches)
          .where(eq(batches.teacherId, teacher.id))
          .orderBy(asc(batches.name)),
        db
          .select({ id: liveClasses.id, title: liveClasses.title, startsAt: liveClasses.startsAt, durationMinutes: liveClasses.durationMinutes })
          .from(liveClasses)
          .where(and(eq(liveClasses.teacherId, teacher.id), inArray(liveClasses.status, ['scheduled', 'live']), gt(liveClasses.startsAt, sql`now() - interval '1 day'`)))
          .orderBy(asc(liveClasses.startsAt))
          .limit(10),
      ]);
      return { teacher: toTeacherDto(teacher), courses: courseRows, batches: batchRows, upcomingClasses: classRows };
    },
  );

  app.patch(
    '/v1/admin/teachers/:id',
    {
      ...admin,
      schema: {
        params: id,
        body: z.object({ ...fields, status: z.enum(['active', 'inactive']) }).partial(),
        response: { 200: teacherSchema },
      },
    },
    async (request) => {
      const before = await findTeacher(db, request.params.id);
      const b = request.body;
      await assertEmailFree(db, b.email, before.id);
      await assertBranch(db, b.branchId);
      const patch: Partial<Teacher> = {};
      if (b.fullName !== undefined) patch.fullName = b.fullName;
      if (b.email !== undefined) patch.email = b.email;
      if (b.phone !== undefined) patch.phone = phoneOrNull(b.phone) ?? null;
      if (b.headline !== undefined) patch.headline = b.headline;
      if (b.bio !== undefined) patch.bio = b.bio;
      if (b.photoUrl !== undefined) patch.photoUrl = b.photoUrl;
      if (b.zoomUser !== undefined) patch.zoomUser = b.zoomUser || null;
      if (b.status !== undefined) patch.status = b.status;
      if (b.branchId !== undefined) patch.branchId = b.branchId;

      const [updated] = await db
        .update(teachers)
        .set({ ...patch, updatedAt: sql`now()` })
        .where(eq(teachers.id, before.id))
        .returning();
      if (patch.fullName && patch.fullName !== before.fullName) await syncTeacherName(db, before.id, patch.fullName);
      if (updated!.status === 'active') await ensureTeacherLogin(db, updated!, provisionAuthUser);
      await recordAudit(db, {
        adminId: request.profile.id,
        action: 'teacher.update',
        entityType: 'teacher',
        entityId: before.id,
        details: { fields: Object.keys(patch) },
      });
      return toTeacherDto(await findTeacher(db, before.id));
    },
  );
};

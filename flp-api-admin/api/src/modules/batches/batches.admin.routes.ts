import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Db } from '../../db/client.js';
import { batchMembers, batches, courses, liveClasses, profiles, teachers, type Batch } from '../../db/schema/index.js';
import { AppError } from '../../lib/errors.js';
import { recordAudit } from '../admin/audit.js';
import { assertBranch } from '../branches/branches.admin.routes.js';
import { assignableTeacher } from '../teachers/teachers.repo.js';
import { findBatch } from './batches.repo.js';

const id = z.object({ id: z.uuid() });
const isoDate = z.iso.date('Use a date like 2030-01-31');

const fields = {
  name: z.string().trim().min(2, 'Enter a batch name').max(100),
  description: z.string().trim().max(2000),
  courseId: z.uuid().nullable(),
  teacherId: z.uuid(),
  startsOn: isoDate,
  endsOn: isoDate.nullable(),
  capacity: z.number().int().min(1).max(500).nullable(),
  branchId: z.uuid().nullable(),
};

export const batchListItemSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  description: z.string(),
  course: z.object({ id: z.uuid(), title: z.string() }).nullable(),
  teacher: z.object({ id: z.uuid(), fullName: z.string() }),
  startsOn: z.string(),
  endsOn: z.string().nullable(),
  capacity: z.number().int().nullable(),
  status: z.enum(['active', 'completed', 'archived']),
  branchId: z.uuid().nullable(),
  memberCount: z.number().int(),
  nextClassAt: z.date().nullable(),
});

const memberCount = sql<number>`(select count(*)::int from batch_members m where m.batch_id = "batches"."id")`;
const nextClassAt = sql<Date | null>`(select min(l.starts_at) from live_classes l where l.batch_id = "batches"."id"
  and l.status in ('scheduled', 'live') and l.starts_at + make_interval(mins => l.duration_minutes + l.extended_minutes) > now())`;

export function batchRows(db: Db) {
  return db
    .select({
      batch: batches,
      courseTitle: courses.title,
      teacherName: teachers.fullName,
      memberCount,
      nextClassAt: sql<string | null>`${nextClassAt}`,
    })
    .from(batches)
    .innerJoin(teachers, eq(batches.teacherId, teachers.id))
    .leftJoin(courses, eq(batches.courseId, courses.id))
    .$dynamic();
}

export function toBatchListItem(r: Awaited<ReturnType<ReturnType<typeof batchRows>['execute']>>[number]) {
  const b = r.batch;
  return {
    id: b.id,
    name: b.name,
    description: b.description,
    course: b.courseId && r.courseTitle ? { id: b.courseId, title: r.courseTitle } : null,
    teacher: { id: b.teacherId, fullName: r.teacherName },
    startsOn: b.startsOn,
    endsOn: b.endsOn,
    capacity: b.capacity,
    status: b.status,
    branchId: b.branchId,
    memberCount: r.memberCount,
    nextClassAt: r.nextClassAt ? new Date(r.nextClassAt) : null,
  };
}

async function assertCourse(db: Db, courseId: string | null | undefined) {
  if (!courseId) return;
  const [row] = await db.select({ id: courses.id }).from(courses).where(eq(courses.id, courseId));
  if (!row) throw new AppError(400, 'VALIDATION_ERROR', 'That course does not exist');
}

export const batchesAdminRoutes: FastifyPluginAsyncZod<{ db: Db }> = async (app, { db }) => {
  const admin = { onRequest: [app.authenticate, app.requireAdmin] };
  const load = async (batchId: string) => {
    const [row] = await batchRows(db).where(eq(batches.id, batchId));
    if (!row) throw new AppError(404, 'BATCH_NOT_FOUND', 'Batch not found');
    return toBatchListItem(row);
  };

  app.get(
    '/v1/admin/batches',
    {
      ...admin,
      schema: {
        querystring: z.object({
          status: z.enum(['active', 'completed', 'archived']).optional(),
          branchId: z.union([z.uuid(), z.literal('none')]).optional(),
        }),
        response: { 200: z.array(batchListItemSchema) },
      },
    },
    async (request) => {
      const { status, branchId } = request.query;
      const found = await batchRows(db)
        .where(
          and(
            status ? eq(batches.status, status) : undefined,
            branchId ? (branchId === 'none' ? isNull(batches.branchId) : eq(batches.branchId, branchId)) : undefined,
          ),
        )
        .orderBy(asc(batches.status), asc(batches.startsOn), asc(batches.name));
      return found.map(toBatchListItem);
    },
  );

  app.post(
    '/v1/admin/batches',
    {
      ...admin,
      schema: {
        body: z.object({
          ...fields,
          description: fields.description.default(''),
          courseId: fields.courseId.optional(),
          endsOn: fields.endsOn.optional(),
          capacity: fields.capacity.optional(),
          branchId: fields.branchId.optional(),
        }),
        response: { 201: batchListItemSchema },
      },
    },
    async (request, reply) => {
      const b = request.body;
      await assertCourse(db, b.courseId);
      await assignableTeacher(db, b.teacherId);
      await assertBranch(db, b.branchId);
      if (b.endsOn && b.endsOn < b.startsOn) throw new AppError(400, 'VALIDATION_ERROR', 'The end date is before the start date');
      const [created] = await db
        .insert(batches)
        .values({ ...b, courseId: b.courseId ?? null, endsOn: b.endsOn ?? null, capacity: b.capacity ?? null, branchId: b.branchId ?? null })
        .returning();
      await recordAudit(db, { adminId: request.profile.id, action: 'batch.create', entityType: 'batch', entityId: created!.id, details: { name: b.name } });
      return reply.status(201).send(await load(created!.id));
    },
  );

  app.patch(
    '/v1/admin/batches/:id',
    {
      ...admin,
      schema: {
        params: id,
        body: z.object({ ...fields, status: z.enum(['active', 'completed', 'archived']) }).partial(),
        response: { 200: batchListItemSchema },
      },
    },
    async (request) => {
      const current = await findBatch(db, request.params.id);
      const b = request.body;
      await assertCourse(db, b.courseId);
      if (b.teacherId) await assignableTeacher(db, b.teacherId);
      await assertBranch(db, b.branchId);
      const startsOn = b.startsOn ?? current.startsOn;
      const endsOn = b.endsOn !== undefined ? b.endsOn : current.endsOn;
      if (endsOn && endsOn < startsOn) throw new AppError(400, 'VALIDATION_ERROR', 'The end date is before the start date');
      await db.update(batches).set({ ...b, updatedAt: sql`now()` }).where(eq(batches.id, current.id));
      // Upcoming sessions follow the batch to its new teacher.
      if (b.teacherId && b.teacherId !== current.teacherId) {
        const [teacher] = await db.select().from(teachers).where(eq(teachers.id, b.teacherId));
        await db
          .update(liveClasses)
          .set({ teacherId: teacher!.id, instructorName: teacher!.fullName })
          .where(and(eq(liveClasses.batchId, current.id), sql`${liveClasses.startsAt} > now()`));
      }
      await recordAudit(db, { adminId: request.profile.id, action: 'batch.update', entityType: 'batch', entityId: current.id, details: b });
      return load(current.id);
    },
  );

  app.post(
    '/v1/admin/batches/:id/members',
    {
      ...admin,
      schema: {
        params: id,
        // offline: the student comes to the classroom; the teacher marks their attendance.
        body: z.object({ userId: z.uuid(), mode: z.enum(['online', 'offline']).default('online') }),
        response: { 201: z.object({ ok: z.literal(true) }) },
      },
    },
    async (request, reply) => {
      const batch: Batch = await findBatch(db, request.params.id);
      const [student] = await db.select().from(profiles).where(eq(profiles.id, request.body.userId));
      if (!student || student.role !== 'student') {
        throw new AppError(400, 'VALIDATION_ERROR', 'Only students can be added to a batch');
      }
      await db.transaction(async (tx) => {
        // Lock the batch so two admins can't both take the last place.
        await tx.execute(sql`select id from ${batches} where id = ${batch.id} for update`);
        const [existing] = await tx
          .select({ userId: batchMembers.userId })
          .from(batchMembers)
          .where(and(eq(batchMembers.batchId, batch.id), eq(batchMembers.userId, student.id)));
        if (existing) throw new AppError(409, 'ALREADY_MEMBER', 'This student is already in the batch');
        if (batch.capacity !== null) {
          const [count] = await tx
            .select({ n: sql<number>`count(*)::int` })
            .from(batchMembers)
            .where(eq(batchMembers.batchId, batch.id));
          if (count!.n >= batch.capacity) throw new AppError(409, 'BATCH_FULL', `This batch is full (${batch.capacity} students)`);
        }
        await tx
          .insert(batchMembers)
          .values({ batchId: batch.id, userId: student.id, addedBy: request.profile.id, mode: request.body.mode });
      });
      await recordAudit(db, {
        adminId: request.profile.id,
        action: 'batch.member_add',
        entityType: 'batch',
        entityId: batch.id,
        details: { userId: student.id, mode: request.body.mode },
      });
      return reply.status(201).send({ ok: true as const });
    },
  );

  app.delete(
    '/v1/admin/batches/:id/members/:userId',
    {
      ...admin,
      schema: { params: z.object({ id: z.uuid(), userId: z.uuid() }), response: { 200: z.object({ ok: z.literal(true) }) } },
    },
    async (request) => {
      const batch = await findBatch(db, request.params.id);
      const removed = await db
        .delete(batchMembers)
        .where(and(eq(batchMembers.batchId, batch.id), eq(batchMembers.userId, request.params.userId)))
        .returning();
      if (!removed.length) throw new AppError(404, 'NOT_A_MEMBER', 'This student is not in the batch');
      await recordAudit(db, {
        adminId: request.profile.id,
        action: 'batch.member_remove',
        entityType: 'batch',
        entityId: batch.id,
        details: { userId: request.params.userId },
      });
      return { ok: true as const };
    },
  );
};

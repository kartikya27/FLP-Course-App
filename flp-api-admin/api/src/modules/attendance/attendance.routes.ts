import { and, desc, eq, or, sql } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Db } from '../../db/client.js';
import { batchMembers, batches, classAttendance, liveClasses, type LiveClass } from '../../db/schema/index.js';
import { AppError } from '../../lib/errors.js';
import { recordAudit } from '../admin/audit.js';
import { assertTeachesBatch, findBatch } from '../batches/batches.repo.js';
import { classWindow, effectiveStatus } from '../live/live-time.js';
import { staffRows } from '../live/live.staff.dto.js';
import {
  batchRegister,
  chooseMode,
  classRoster,
  markingOpen,
  MARKING_OPENS_MS,
  rosterCounts,
  saveMarks,
} from './attendance.repo.js';
import { detailedReport, registerReport } from './attendance.report.js';

const id = z.object({ id: z.uuid() });
const mode = z.enum(['online', 'offline']);
const status = z.enum(['present', 'absent']);

const countsSchema = z.object({
  total: z.number().int(),
  present: z.number().int(),
  absent: z.number().int(),
  unmarked: z.number().int(),
  offline: z.number().int(),
});

const sheetSchema = z.object({
  liveClass: z.object({
    id: z.uuid(),
    title: z.string(),
    startsAt: z.date(),
    endsAt: z.date(),
    status: z.enum(['scheduled', 'live', 'ended', 'cancelled']),
    batch: z.object({ id: z.uuid(), name: z.string() }).nullable(),
    teacherName: z.string().nullable(),
  }),
  // Marking opens 15 minutes before the start; never for a cancelled class.
  canMark: z.boolean(),
  counts: countsSchema,
  students: z.array(
    z.object({
      userId: z.uuid(),
      fullName: z.string().nullable(),
      memberMode: mode.nullable(),
      mode,
      modeChosen: z.boolean(),
      status: status.nullable(),
      auto: z.boolean(),
      markedByName: z.string().nullable(),
      markedAt: z.date().nullable(),
      joinedAt: z.date().nullable(),
    }),
  ),
});

export const attendanceRoutes: FastifyPluginAsyncZod<{ db: Db }> = async (app, { db }) => {
  const staff = { onRequest: [app.authenticate, app.requireStaff] };

  // A teacher works with the classes they teach, directly or through their batch.
  async function ownClass(request: { profile: { role: string }; teacher: { id: string } | null }, classId: string) {
    const [row] = await staffRows(db).where(eq(liveClasses.id, classId));
    if (!row) throw new AppError(404, 'LIVE_CLASS_NOT_FOUND', 'Live class not found');
    if (request.profile.role !== 'admin') {
      const teacherId = request.teacher?.id;
      if (row.liveClass.teacherId !== teacherId && row.batchTeacherId !== teacherId) {
        throw new AppError(403, 'FORBIDDEN', 'This class belongs to another teacher');
      }
    }
    return row;
  }

  async function sheet(row: Awaited<ReturnType<typeof ownClass>>) {
    const c = row.liveClass;
    const roster = await classRoster(db, c);
    return {
      liveClass: {
        id: c.id,
        title: c.title,
        startsAt: c.startsAt,
        endsAt: new Date(classWindow(c).end),
        status: effectiveStatus(c, Date.now()),
        batch: c.batchId && row.batchName ? { id: c.batchId, name: row.batchName } : null,
        teacherName: row.teacherName,
      },
      canMark: markingOpen(c),
      counts: rosterCounts(roster),
      students: roster,
    };
  }

  // Classes to take attendance for: started (or about to), newest first.
  app.get(
    '/v1/staff/attendance/classes',
    {
      ...staff,
      schema: {
        querystring: z.object({ batchId: z.uuid().optional() }),
        response: {
          200: z.array(
            z.object({
              id: z.uuid(),
              title: z.string(),
              startsAt: z.date(),
              endsAt: z.date(),
              status: z.enum(['scheduled', 'live', 'ended', 'cancelled']),
              batch: z.object({ id: z.uuid(), name: z.string() }).nullable(),
              teacherName: z.string().nullable(),
              students: z.number().int(),
              present: z.number().int(),
              absent: z.number().int(),
            }),
          ),
        },
      },
    },
    async (request) => {
      const teacherId = request.teacher?.id;
      const counted = (s: 'present' | 'absent') =>
        sql<number>`(select count(*)::int from ${classAttendance} a where a.live_class_id = ${liveClasses.id} and a.status = ${s})`;
      const rows = await staffRows(db)
        .where(
          and(
            teacherId ? or(eq(liveClasses.teacherId, teacherId), eq(batches.teacherId, teacherId)) : undefined,
            request.query.batchId ? eq(liveClasses.batchId, request.query.batchId) : undefined,
            sql`${liveClasses.status} <> 'cancelled'`,
            sql`${liveClasses.startsAt} <= now() + make_interval(secs => ${MARKING_OPENS_MS / 1000})`,
          ),
        )
        .orderBy(desc(liveClasses.startsAt))
        .limit(100);
      const ids = rows.map((r) => r.liveClass.id);
      const counts = ids.length
        ? await db
            .select({ id: liveClasses.id, present: counted('present'), absent: counted('absent') })
            .from(liveClasses)
            .where(sql`${liveClasses.id} in ${ids}`)
        : [];
      const byId = new Map(counts.map((c) => [c.id, c]));
      return rows.map((r) => {
        const c = r.liveClass;
        return {
          id: c.id,
          title: c.title,
          startsAt: c.startsAt,
          endsAt: new Date(classWindow(c).end),
          status: effectiveStatus(c, Date.now()),
          batch: c.batchId && r.batchName ? { id: c.batchId, name: r.batchName } : null,
          teacherName: r.teacherName,
          students: c.batchId ? r.bookedCount : (byId.get(c.id)?.present ?? 0) + (byId.get(c.id)?.absent ?? 0),
          present: byId.get(c.id)?.present ?? 0,
          absent: byId.get(c.id)?.absent ?? 0,
        };
      });
    },
  );

  app.get(
    '/v1/staff/live-classes/:id/attendance',
    { ...staff, schema: { params: id, response: { 200: sheetSchema } } },
    async (request) => sheet(await ownClass(request, request.params.id)),
  );

  app.put(
    '/v1/staff/live-classes/:id/attendance',
    {
      ...staff,
      schema: {
        params: id,
        body: z.object({
          marks: z
            .array(z.object({ userId: z.uuid(), status: status.nullable(), mode: mode.optional() }))
            .min(1, 'Mark at least one student')
            .max(500),
        }),
        response: { 200: sheetSchema },
      },
    },
    async (request) => {
      const row = await ownClass(request, request.params.id);
      const c = row.liveClass;
      if (c.status === 'cancelled') throw new AppError(409, 'CLASS_CANCELLED', 'This class was cancelled');
      if (!markingOpen(c)) {
        throw new AppError(409, 'NOT_STARTED', 'Attendance opens 15 minutes before the class starts');
      }
      const roster = new Set((await classRoster(db, c)).map((r) => r.userId));
      const outsider = request.body.marks.find((m) => !roster.has(m.userId));
      if (outsider) throw new AppError(400, 'VALIDATION_ERROR', 'That student is not in this class');
      await saveMarks(db, c.id, request.profile.id, request.body.marks);
      await recordAudit(db, {
        adminId: request.profile.id,
        action: 'attendance.mark',
        entityType: 'live_class',
        entityId: c.id,
        details: { marks: request.body.marks.length },
      });
      return sheet(await ownClass(request, c.id));
    },
  );

  // The batch register: every member's marks across the batch's classes.
  app.get(
    '/v1/staff/batches/:id/attendance',
    {
      ...staff,
      schema: {
        params: id,
        response: {
          200: z.object({
            classes: z.array(z.object({ id: z.uuid(), title: z.string(), startsAt: z.date(), held: z.boolean() })),
            students: z.array(
              z.object({
                userId: z.uuid(),
                fullName: z.string().nullable(),
                mode,
                held: z.number().int(),
                present: z.number().int(),
                absent: z.number().int(),
                percent: z.number().int().nullable(),
                marks: z.record(z.string(), z.object({ status: status.nullable(), mode })),
              }),
            ),
          }),
        },
      },
    },
    async (request) => {
      const batch = await findBatch(db, request.params.id);
      assertTeachesBatch(request, batch);
      return batchRegister(db, batch.id);
    },
  );

  // Attendance report as a CSV download. detailed: one row per student per class. register: one
  // row per student of a batch, one column per class. Dates are IST days, inclusive.
  app.get(
    '/v1/staff/attendance/report',
    {
      ...staff,
      config: { rateLimit: { max: 30, timeWindow: '1 minute', keyGenerator: (req) => req.profile?.id ?? req.ip } },
      schema: {
        querystring: z.object({
          format: z.enum(['detailed', 'register']).default('detailed'),
          batchId: z.uuid().optional(),
          from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'from looks like 2026-11-01'),
          to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'to looks like 2026-11-30'),
        }),
      },
    },
    async (request, reply) => {
      const q = request.query;
      if (q.batchId) assertTeachesBatch(request, await findBatch(db, q.batchId));
      const scope = { teacherId: request.teacher?.id ?? null, withPhones: request.profile.role === 'admin', batchId: q.batchId, from: q.from, to: q.to };
      if (q.format === 'register' && !q.batchId) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Choose a batch for the register');
      }
      const csv = q.format === 'register' ? await registerReport(db, { ...scope, batchId: q.batchId! }) : await detailedReport(db, scope);
      const name = `flp-attendance-${q.format}-${q.from}-to-${q.to}.csv`;
      return reply
        .header('content-type', 'text/csv; charset=utf-8')
        .header('content-disposition', `attachment; filename="${name}"`)
        .header('cache-control', 'no-store')
        .send(csv);
    },
  );

  // A member's usual mode: online (joins from the app) or offline (in the classroom).
  app.patch(
    '/v1/staff/batches/:id/members/:userId',
    {
      ...staff,
      schema: {
        params: z.object({ id: z.uuid(), userId: z.uuid() }),
        body: z.object({ mode }),
        response: { 200: z.object({ userId: z.uuid(), mode }) },
      },
    },
    async (request) => {
      const batch = await findBatch(db, request.params.id);
      assertTeachesBatch(request, batch);
      const [updated] = await db
        .update(batchMembers)
        .set({ mode: request.body.mode })
        .where(and(eq(batchMembers.batchId, batch.id), eq(batchMembers.userId, request.params.userId)))
        .returning({ userId: batchMembers.userId, mode: batchMembers.mode });
      if (!updated) throw new AppError(404, 'MEMBER_NOT_FOUND', 'This student is not in the batch');
      await recordAudit(db, {
        adminId: request.profile.id,
        action: 'batch.member_mode',
        entityType: 'batch',
        entityId: batch.id,
        details: { userId: updated.userId, mode: updated.mode },
      });
      return updated;
    },
  );

  // A student says how they'll attend one class of their batch: online, or offline in the
  // classroom (the teacher then marks them).
  app.put(
    '/v1/live-classes/:id/attendance-mode',
    {
      onRequest: app.authenticate,
      config: { rateLimit: { max: 30, timeWindow: '1 minute', keyGenerator: (req) => req.profile?.id ?? req.ip } },
      schema: {
        params: id,
        body: z.object({ mode }),
        response: { 200: z.object({ mode, modeChosen: z.boolean(), status: status.nullable(), canChangeMode: z.boolean() }) },
      },
    },
    async (request) => {
      const [c] = await db.select().from(liveClasses).where(eq(liveClasses.id, request.params.id));
      if (!c) throw new AppError(404, 'LIVE_CLASS_NOT_FOUND', 'This live class is not available');
      const member = c.batchId ? await memberOf(c) : undefined;
      if (!member) throw new AppError(403, 'NOT_A_MEMBER', 'Only students in this batch can choose how to attend');
      if (c.status === 'cancelled') throw new AppError(409, 'CLASS_CANCELLED', 'This class was cancelled');
      if (c.status === 'ended' || Date.now() >= classWindow(c).end) {
        throw new AppError(409, 'CLASS_OVER', 'This class has ended');
      }
      if (!(await chooseMode(db, c.id, request.profile.id, request.body.mode))) {
        throw new AppError(409, 'ALREADY_MARKED', 'Your teacher has already marked your attendance for this class');
      }
      const [row] = await db
        .select()
        .from(classAttendance)
        .where(and(eq(classAttendance.liveClassId, c.id), eq(classAttendance.userId, request.profile.id)));
      return { mode: row!.mode ?? member.mode, modeChosen: true, status: row!.status, canChangeMode: true };

      async function memberOf(liveClass: LiveClass) {
        const [m] = await db
          .select({ mode: batchMembers.mode })
          .from(batchMembers)
          .where(and(eq(batchMembers.batchId, liveClass.batchId!), eq(batchMembers.userId, request.profile.id)));
        return m;
      }
    },
  );
};

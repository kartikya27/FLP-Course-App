import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Db } from '../../db/client.js';
import { batchMembers, batchMessages, batches, courses, liveClasses, teachers } from '../../db/schema/index.js';
import { AppError } from '../../lib/errors.js';
import { isBatchMember } from '../access/access.repo.js';
import { classHeld, myAttendance, studentAttendance } from '../attendance/attendance.repo.js';
import type { AttendanceMode } from '../../db/schema/index.js';
import { classWindow, effectiveStatus } from '../live/live-time.js';
import { publicTeacherSchema } from '../teachers/teachers.dto.js';
import {
  listMessages,
  loadMessages,
  markRead,
  pageQuery,
  replyPreviews,
  studentMessageSchema,
  studentUnread,
  toStudentMessage,
  unreadCountSql,
  visibleToStudent,
} from './chat.js';

const id = z.object({ id: z.uuid() });

const sessionSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  startsAt: z.date(),
  endsAt: z.date(),
  status: z.enum(['scheduled', 'live', 'ended', 'cancelled']),
  canJoin: z.boolean(),
  recordingCount: z.number().int(),
  // How the student attends this class and whether they were marked.
  attendance: z.object({
    mode: z.enum(['online', 'offline']),
    modeChosen: z.boolean(),
    status: z.enum(['present', 'absent']).nullable(),
    canChangeMode: z.boolean(),
  }),
});

const batchSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  description: z.string(),
  course: z.object({ id: z.uuid(), slug: z.string(), title: z.string() }).nullable(),
  teacher: publicTeacherSchema,
  startsOn: z.string(),
  endsOn: z.string().nullable(),
  status: z.enum(['active', 'completed', 'archived']),
  nextClass: sessionSchema.nullable(),
  unreadCount: z.number().int(),
  lastMessage: z.object({ body: z.string(), at: z.date(), fromTeacher: z.boolean() }).nullable(),
  // The student's usual way of attending this batch, and their totals over classes that are over.
  myMode: z.enum(['online', 'offline']),
  attendance: z.object({ held: z.number().int(), present: z.number().int(), absent: z.number().int() }),
});

export const batchesStudentRoutes: FastifyPluginAsyncZod<{ db: Db }> = async (app, { db }) => {
  const student = { onRequest: app.authenticate };

  async function memberBatch(userId: string, batchId: string) {
    if (!(await isBatchMember(db, userId, batchId))) {
      throw new AppError(403, 'NOT_A_MEMBER', 'You are not in this batch');
    }
  }

  async function sessions(batchIds: string[]) {
    if (!batchIds.length) return [];
    return db
      .select({
        liveClass: liveClasses,
        recordingCount: sql<number>`(select count(*)::int from class_recordings r where r.live_class_id = "live_classes"."id" and r.status = 'ready')`,
      })
      .from(liveClasses)
      .where(and(inArray(liveClasses.batchId, batchIds), sql`${liveClasses.status} <> 'cancelled'`))
      .orderBy(asc(liveClasses.startsAt));
  }

  type MyMarks = Awaited<ReturnType<typeof myAttendance>>;

  function toSession(s: Awaited<ReturnType<typeof sessions>>[number], now: number, memberMode: AttendanceMode, marks: MyMarks) {
    const c = s.liveClass;
    const w = classWindow(c);
    const status = effectiveStatus(c, now);
    return {
      id: c.id,
      title: c.title,
      startsAt: c.startsAt,
      endsAt: new Date(w.end),
      status,
      canJoin: (status === 'scheduled' || status === 'live') && now >= w.opens && now < w.end,
      recordingCount: s.recordingCount,
      attendance: studentAttendance(c, marks.get(c.id), memberMode, now),
    };
  }

  async function myBatches(userId: string, onlyId?: string) {
    const rows = await db
      .select({
        batch: batches,
        course: { id: courses.id, slug: courses.slug, title: courses.title },
        teacher: { id: teachers.id, fullName: teachers.fullName, headline: teachers.headline, photoUrl: teachers.photoUrl },
        unreadCount: unreadCountSql(userId, studentUnread(userId)),
        memberMode: batchMembers.mode,
      })
      .from(batchMembers)
      .innerJoin(batches, eq(batchMembers.batchId, batches.id))
      .innerJoin(teachers, eq(batches.teacherId, teachers.id))
      .leftJoin(courses, eq(batches.courseId, courses.id))
      .where(and(eq(batchMembers.userId, userId), onlyId ? eq(batches.id, onlyId) : sql`${batches.status} <> 'archived'`))
      .orderBy(asc(batches.status), asc(batches.name));
    const now = Date.now();
    const all = await sessions(rows.map((r) => r.batch.id));
    const marks = await myAttendance(db, userId, all.map((s) => s.liveClass.id));
    const result = [];
    for (const r of rows) {
      const [last] = await listMessages(db, visibleToStudent(r.batch.id, userId), {}).then((m) => m.slice(-1));
      const next = all.find((s) => s.liveClass.batchId === r.batch.id && now < classWindow(s.liveClass).end && s.liveClass.status !== 'ended');
      const held = all.filter((s) => s.liveClass.batchId === r.batch.id && classHeld(s.liveClass, now));
      result.push({
        id: r.batch.id,
        name: r.batch.name,
        description: r.batch.description,
        course: r.course?.id ? r.course : null,
        teacher: r.teacher,
        startsOn: r.batch.startsOn,
        endsOn: r.batch.endsOn,
        status: r.batch.status,
        nextClass: next ? toSession(next, now, r.memberMode, marks) : null,
        unreadCount: r.unreadCount,
        lastMessage: last
          ? { body: last.message.body.slice(0, 140), at: last.message.createdAt, fromTeacher: last.message.senderId !== userId }
          : null,
        myMode: r.memberMode,
        attendance: {
          held: held.length,
          present: held.filter((h) => marks.get(h.liveClass.id)?.status === 'present').length,
          absent: held.filter((h) => marks.get(h.liveClass.id)?.status === 'absent').length,
        },
      });
    }
    return { result, sessionRows: all, marks, modes: new Map(rows.map((r) => [r.batch.id, r.memberMode])) };
  }

  app.get('/v1/batches', { ...student, schema: { response: { 200: z.array(batchSchema) } } }, async (request) => {
    return (await myBatches(request.profile.id)).result;
  });

  app.get(
    '/v1/batches/:id',
    {
      ...student,
      schema: { params: id, response: { 200: batchSchema.extend({ sessions: z.array(sessionSchema) }) } },
    },
    async (request) => {
      await memberBatch(request.profile.id, request.params.id);
      const { result, sessionRows, marks, modes } = await myBatches(request.profile.id, request.params.id);
      const now = Date.now();
      return {
        ...result[0]!,
        sessions: sessionRows.map((s) => toSession(s, now, modes.get(s.liveClass.batchId!) ?? 'online', marks)),
      };
    },
  );

  app.get(
    '/v1/batches/:id/messages',
    { ...student, schema: { params: id, querystring: pageQuery, response: { 200: z.array(studentMessageSchema) } } },
    async (request) => {
      await memberBatch(request.profile.id, request.params.id);
      const visible = visibleToStudent(request.params.id, request.profile.id);
      const found = await listMessages(db, visible, request.query);
      const previews = await replyPreviews(db, found, visible);
      return found.map((r) => toStudentMessage(r, request.profile.id, previews));
    },
  );

  app.post(
    '/v1/batches/:id/messages',
    {
      ...student,
      config: { rateLimit: { max: 20, timeWindow: '1 minute', keyGenerator: (request) => `chat:${request.profile?.id ?? request.ip}` } },
      schema: {
        params: id,
        body: z.object({
          body: z.string().trim().min(1, 'Write a message').max(2000, 'Keep it under 2000 characters'),
          replyToId: z.uuid().optional(),
        }),
        response: { 201: studentMessageSchema },
      },
    },
    async (request, reply) => {
      const batchId = request.params.id;
      const me = request.profile.id;
      await memberBatch(me, batchId);
      const visible = visibleToStudent(batchId, me);
      if (request.body.replyToId) {
        const [target] = await loadMessages(db, and(eq(batchMessages.id, request.body.replyToId), visible)!);
        if (!target) throw new AppError(404, 'MESSAGE_NOT_FOUND', 'Message not found');
      }
      // A student's message always goes to the teacher only.
      const [created] = await db
        .insert(batchMessages)
        .values({ batchId, senderId: me, kind: 'to_teacher', replyToId: request.body.replyToId ?? null, body: request.body.body })
        .returning();
      const rows = await loadMessages(db, eq(batchMessages.id, created!.id));
      const previews = await replyPreviews(db, rows, visible);
      return reply.status(201).send(toStudentMessage(rows[0]!, me, previews));
    },
  );

  app.post(
    '/v1/batches/:id/read',
    { ...student, schema: { params: id, response: { 200: z.object({ ok: z.literal(true) }) } } },
    async (request) => {
      await memberBatch(request.profile.id, request.params.id);
      await markRead(db, request.params.id, request.profile.id);
      return { ok: true as const };
    },
  );
};


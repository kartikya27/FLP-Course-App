import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Db } from '../../db/client.js';
import { batchMembers, batchMessages, batches, liveClasses, profiles, teachers } from '../../db/schema/index.js';
import { AppError } from '../../lib/errors.js';
import { formatIstDateTime } from '../../lib/ist.js';
import { recordAudit } from '../admin/audit.js';
import { batchRegister } from '../attendance/attendance.repo.js';
import { staffLiveClassSchema, staffRows, toStaffDto } from '../live/live.staff.dto.js';
import { createClassMeeting, meetingColumns, requireZoom } from '../live/zoom-meetings.js';
import type { ZoomApi, ZoomMeeting } from '../zoom/zoom-api.js';
import { batchListItemSchema, batchRows, toBatchListItem } from './batches.admin.routes.js';
import { assertTeachesBatch, findBatch } from './batches.repo.js';
import {
  liveInBatch,
  listMessages,
  loadMessages,
  markRead,
  pageQuery,
  replyPreviews,
  staffMessageSchema,
  staffUnread,
  toStaffMessage,
  unreadCountSql,
} from './chat.js';
import { MAX_SESSIONS, sessionStarts } from './sessions.js';

const id = z.object({ id: z.uuid() });
const POST_LIMIT = { max: 30, timeWindow: '1 minute' };

export const batchesStaffRoutes: FastifyPluginAsyncZod<{ db: Db; zoomApi?: ZoomApi }> = async (app, { db, zoomApi }) => {
  const staff = { onRequest: [app.authenticate, app.requireStaff] };

  async function ownBatch(request: Parameters<typeof assertTeachesBatch>[0], batchId: string) {
    const batch = await findBatch(db, batchId);
    assertTeachesBatch(request, batch);
    return batch;
  }

  app.get(
    '/v1/staff/batches',
    {
      ...staff,
      schema: { response: { 200: z.array(batchListItemSchema.extend({ unreadCount: z.number().int() })) } },
    },
    async (request) => {
      const teacherId = request.teacher?.id;
      const found = await batchRows(db)
        .where(teacherId ? eq(batches.teacherId, teacherId) : undefined)
        .orderBy(asc(batches.status), asc(batches.name));
      const unread = await db
        .select({ id: batches.id, n: unreadCountSql(request.profile.id, staffUnread) })
        .from(batches)
        .where(teacherId ? eq(batches.teacherId, teacherId) : undefined);
      const unreadById = new Map(unread.map((u) => [u.id, u.n]));
      return found.map((r) => ({ ...toBatchListItem(r), unreadCount: unreadById.get(r.batch.id) ?? 0 }));
    },
  );

  app.get(
    '/v1/staff/batches/:id',
    {
      ...staff,
      schema: {
        params: id,
        response: {
          200: z.object({
            batch: batchListItemSchema,
            members: z.array(
              z.object({
                id: z.uuid(),
                fullName: z.string().nullable(),
                phone: z.string().nullable(),
                addedAt: z.date(),
                // Usual way of attending: online (app) or offline (classroom).
                mode: z.enum(['online', 'offline']),
                // Over the batch's classes that are over.
                attendance: z.object({ held: z.number().int(), present: z.number().int(), percent: z.number().int().nullable() }),
              }),
            ),
            sessions: z.array(staffLiveClassSchema),
          }),
        },
      },
    },
    async (request) => {
      const batch = await ownBatch(request, request.params.id);
      const [[row], members, sessions] = await Promise.all([
        batchRows(db).where(eq(batches.id, batch.id)),
        db
          .select({
            id: profiles.id,
            fullName: profiles.fullName,
            phone: profiles.phone,
            addedAt: batchMembers.addedAt,
            mode: batchMembers.mode,
          })
          .from(batchMembers)
          .innerJoin(profiles, eq(batchMembers.userId, profiles.id))
          .where(eq(batchMembers.batchId, batch.id))
          .orderBy(asc(profiles.fullName)),
        staffRows(db).where(eq(liveClasses.batchId, batch.id)).orderBy(asc(liveClasses.startsAt)),
      ]);
      const register = await batchRegister(db, batch.id);
      const totals = new Map(register.students.map((s) => [s.userId, { held: s.held, present: s.present, percent: s.percent }]));
      const withAttendance = members.map((m) => ({ ...m, attendance: totals.get(m.id) ?? { held: 0, present: 0, percent: null } }));
      // Teachers don't get students' phone numbers; only the admin does.
      const visibleMembers = request.teacher ? withAttendance.map((m) => ({ ...m, phone: null })) : withAttendance;
      return { batch: toBatchListItem(row!), members: visibleMembers, sessions: sessions.map((s) => toStaffDto(s)) };
    },
  );

  app.post(
    '/v1/staff/batches/:id/sessions',
    {
      ...staff,
      schema: {
        params: id,
        body: z.object({
          title: z.string().trim().min(3, 'Title must be 3–150 characters').max(150),
          description: z.string().trim().max(5000).default(''),
          startsAt: z.coerce.date(),
          durationMinutes: z.number().int().min(15, 'At least 15 minutes').max(600),
          repeat: z
            .object({
              weekdays: z.array(z.number().int().min(0).max(6)).min(1, 'Pick at least one day').max(7),
              count: z.number().int().min(1).max(MAX_SESSIONS),
            })
            .optional(),
          // Defaults to on when Zoom is connected.
          autoZoom: z.boolean().optional(),
        }),
        response: { 201: z.array(staffLiveClassSchema) },
      },
    },
    async (request, reply) => {
      const batch = await ownBatch(request, request.params.id);
      if (batch.status !== 'active') throw new AppError(409, 'BATCH_CLOSED', 'This batch is no longer active');
      const b = request.body;
      if (b.startsAt.getTime() <= Date.now()) throw new AppError(400, 'VALIDATION_ERROR', 'The start time must be in the future');
      const starts = sessionStarts(b.startsAt, b.repeat);
      if (!starts.length) throw new AppError(400, 'VALIDATION_ERROR', 'No class falls on the chosen days');
      const [teacher] = await db.select().from(teachers).where(eq(teachers.id, batch.teacherId));
      const autoZoom = b.autoZoom ?? Boolean(zoomApi);
      const zoom = autoZoom ? requireZoom(zoomApi) : undefined;

      // Create every Zoom meeting first; if Zoom fails part-way, remove the ones already made.
      const meetings: ZoomMeeting[] = [];
      if (zoom) {
        try {
          for (const startsAt of starts) {
            meetings.push(
              await createClassMeeting(db, zoom, {
                title: `${batch.name}: ${b.title}`,
                description: b.description,
                startsAt,
                durationMinutes: b.durationMinutes,
                teacherId: teacher!.id,
              }),
            );
          }
        } catch (err) {
          for (const m of meetings) await zoom.deleteMeeting(m.id).catch(() => undefined);
          throw err;
        }
      }

      const created = await db
        .insert(liveClasses)
        .values(
          starts.map((startsAt, i) => ({
            batchId: batch.id,
            title: b.title,
            description: b.description,
            teacherId: teacher!.id,
            instructorName: teacher!.fullName,
            startsAt,
            durationMinutes: b.durationMinutes,
            ...(meetings[i] ? meetingColumns(meetings[i]) : {}),
          })),
        )
        .returning({ id: liveClasses.id });
      await recordAudit(db, {
        adminId: request.profile.id,
        action: 'batch.sessions_create',
        entityType: 'batch',
        entityId: batch.id,
        details: { count: created.length, zoom: Boolean(zoom) },
      });
      const rows = await staffRows(db)
        .where(and(eq(liveClasses.batchId, batch.id), inArray(liveClasses.id, created.map((c) => c.id))))
        .orderBy(asc(liveClasses.startsAt));

      const members = await db.select({ userId: batchMembers.userId }).from(batchMembers).where(eq(batchMembers.batchId, batch.id));
      await app.notifier.notify(
        members.map((m) => m.userId),
        {
          kind: 'class_scheduled',
          title: starts.length > 1 ? `${starts.length} new classes scheduled` : 'New class scheduled',
          body: `${b.title} · ${formatIstDateTime(starts[0]!)}${starts.length > 1 ? ' and more' : ''} (${batch.name})`,
          data: { screen: 'Batch', batchId: batch.id },
        },
      );
      return reply.status(201).send(rows.map((r) => toStaffDto(r)));
    },
  );

  app.get(
    '/v1/staff/batches/:id/messages',
    { ...staff, schema: { params: id, querystring: pageQuery, response: { 200: z.array(staffMessageSchema) } } },
    async (request) => {
      const batch = await ownBatch(request, request.params.id);
      const visible = liveInBatch(batch.id);
      const found = await listMessages(db, visible, request.query);
      const previews = await replyPreviews(db, found, visible);
      return found.map((r) => toStaffMessage(r, request.profile.id, previews));
    },
  );

  app.post(
    '/v1/staff/batches/:id/messages',
    {
      ...staff,
      config: { rateLimit: { ...POST_LIMIT, keyGenerator: (request) => `chat:${request.profile?.id ?? request.ip}` } },
      schema: {
        params: id,
        body: z.object({
          body: z.string().trim().min(1, 'Write a message').max(2000, 'Keep it under 2000 characters'),
          kind: z.enum(['announcement', 'to_student']).optional(),
          recipientId: z.uuid().optional(),
          replyToId: z.uuid().optional(),
        }),
        response: { 201: staffMessageSchema },
      },
    },
    async (request, reply) => {
      const batch = await ownBatch(request, request.params.id);
      const b = request.body;
      let kind = b.kind;
      let recipientId = b.recipientId ?? null;

      if (b.replyToId) {
        const [target] = await loadMessages(db, and(eq(batchMessages.id, b.replyToId), liveInBatch(batch.id))!);
        if (!target) throw new AppError(404, 'MESSAGE_NOT_FOUND', 'That message is not in this batch');
        const m = target.message;
        // Replying to a student goes to that student only, unless the teacher names someone else.
        const privateTo = m.kind === 'to_teacher' ? m.senderId : m.kind === 'to_student' ? m.recipientId : null;
        if (privateTo) {
          if (kind === 'announcement') {
            throw new AppError(400, 'VALIDATION_ERROR', "An announcement can't quote a student's private message");
          }
          kind = 'to_student';
          recipientId = recipientId ?? privateTo;
        }
      }
      kind = kind ?? (recipientId ? 'to_student' : 'announcement');
      if (kind === 'announcement') recipientId = null;
      if (kind === 'to_student') {
        if (!recipientId) throw new AppError(400, 'VALIDATION_ERROR', 'Choose the student to message');
        const [member] = await db
          .select({ userId: batchMembers.userId })
          .from(batchMembers)
          .where(and(eq(batchMembers.batchId, batch.id), eq(batchMembers.userId, recipientId)));
        if (!member) throw new AppError(400, 'VALIDATION_ERROR', 'That student is not in this batch');
      }

      const [created] = await db
        .insert(batchMessages)
        .values({ batchId: batch.id, senderId: request.profile.id, kind, recipientId, replyToId: b.replyToId ?? null, body: b.body })
        .returning();
      const rows = await loadMessages(db, eq(batchMessages.id, created!.id));
      const previews = await replyPreviews(db, rows, liveInBatch(batch.id));

      // An announcement reaches every member; a private message, only its student.
      const to =
        kind === 'announcement'
          ? (await db.select({ userId: batchMembers.userId }).from(batchMembers).where(eq(batchMembers.batchId, batch.id))).map(
              (m) => m.userId,
            )
          : [recipientId!];
      const sender = request.teacher?.fullName ?? 'Your teacher';
      await app.notifier.notify(to, {
        kind: 'batch_message',
        title: kind === 'announcement' ? `${batch.name}: new announcement` : `${sender} sent you a message`,
        body: b.body.length > 140 ? `${b.body.slice(0, 137)}…` : b.body,
        data: { screen: 'Batch', batchId: batch.id },
      });
      return reply.status(201).send(toStaffMessage(rows[0]!, request.profile.id, previews));
    },
  );

  app.post(
    '/v1/staff/batches/:id/read',
    { ...staff, schema: { params: id, response: { 200: z.object({ ok: z.literal(true) }) } } },
    async (request) => {
      const batch = await ownBatch(request, request.params.id);
      await markRead(db, batch.id, request.profile.id);
      return { ok: true as const };
    },
  );

  app.delete(
    '/v1/staff/messages/:id',
    { ...staff, schema: { params: id, response: { 200: z.object({ ok: z.literal(true) }) } } },
    async (request) => {
      const [message] = await db.select().from(batchMessages).where(eq(batchMessages.id, request.params.id));
      if (!message || message.deletedAt) throw new AppError(404, 'MESSAGE_NOT_FOUND', 'Message not found');
      await ownBatch(request, message.batchId);
      await db.update(batchMessages).set({ deletedAt: sql`now()` }).where(eq(batchMessages.id, message.id));
      return { ok: true as const };
    },
  );
};

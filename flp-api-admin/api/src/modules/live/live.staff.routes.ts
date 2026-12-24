import { and, asc, desc, eq, or, sql } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Db } from '../../db/client.js';
import { batches, classRecordings, liveClasses } from '../../db/schema/index.js';
import { AppError } from '../../lib/errors.js';
import { recordAudit } from '../admin/audit.js';
import type { ZoomApi } from '../zoom/zoom-api.js';
import { cancelClass, classEditFields, notifyRescheduled, syncZoomMeeting, timeChanges } from './class-changes.js';
import { classWindow, endsAtSql, MAX_EXTENSION_MIN } from './live-time.js';
import { staffLiveClassSchema, staffRows, toStaffDto, type StaffRow } from './live.staff.dto.js';
import { ownsMeeting, quietly, requireZoom } from './zoom-meetings.js';

const id = z.object({ id: z.uuid() });

export const staffLiveRoutes: FastifyPluginAsyncZod<{ db: Db; zoomApi?: ZoomApi }> = async (app, { db, zoomApi }) => {
  const staff = { onRequest: [app.authenticate, app.requireStaff] };

  // A teacher works with classes they teach, directly or through their batch.
  async function loadOwn(request: { profile: { role: string }; teacher: { id: string } | null }, classId: string): Promise<StaffRow> {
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

  app.get(
    '/v1/staff/live-classes',
    {
      ...staff,
      schema: {
        querystring: z.object({ scope: z.enum(['upcoming', 'past']).default('upcoming') }),
        response: { 200: z.array(staffLiveClassSchema) },
      },
    },
    async (request) => {
      const upcoming = request.query.scope === 'upcoming';
      const teacherId = request.teacher?.id;
      const found = await staffRows(db)
        .where(
          and(
            teacherId ? or(eq(liveClasses.teacherId, teacherId), eq(batches.teacherId, teacherId)) : undefined,
            upcoming
              ? sql`${liveClasses.status} in ('scheduled', 'live', 'cancelled') and ${endsAtSql} > now()`
              : sql`(${liveClasses.status} = 'ended' or ${endsAtSql} <= now())`,
          ),
        )
        .orderBy(upcoming ? asc(liveClasses.startsAt) : desc(liveClasses.startsAt))
        .limit(200);
      return found.map((r) => toStaffDto(r));
    },
  );

  app.get(
    '/v1/staff/live-classes/:id/start',
    { ...staff, schema: { params: id, response: { 200: z.object({ startUrl: z.string() }) } } },
    async (request) => {
      const c = (await loadOwn(request, request.params.id)).liveClass;
      if (c.status === 'cancelled') throw new AppError(409, 'CLASS_CANCELLED', 'This class was cancelled');
      if (c.status === 'ended' || Date.now() >= classWindow(c).end) {
        throw new AppError(409, 'CLASS_OVER', 'This class has ended');
      }
      if (!ownsMeeting(c)) {
        throw new AppError(409, 'NO_ZOOM_MEETING', 'This class has no Zoom meeting created by FLP. Start it from Zoom.');
      }
      return { startUrl: await requireZoom(zoomApi).startUrl(c.zoomMeetingId!) };
    },
  );

  app.post(
    '/v1/staff/live-classes/:id/extend',
    {
      ...staff,
      schema: {
        params: id,
        body: z.object({ minutes: z.number().int().min(5, 'At least 5 minutes').max(60, 'At most 60 minutes at a time') }),
        response: { 200: staffLiveClassSchema },
      },
    },
    async (request) => {
      const c = (await loadOwn(request, request.params.id)).liveClass;
      if (c.status === 'cancelled') throw new AppError(409, 'CLASS_CANCELLED', 'This class was cancelled');
      if (c.status === 'ended' || Date.now() >= classWindow(c).end) {
        throw new AppError(409, 'CLASS_OVER', 'This class has already ended');
      }
      const total = c.extendedMinutes + request.body.minutes;
      if (total > MAX_EXTENSION_MIN) {
        throw new AppError(409, 'EXTENSION_LIMIT', `A class can be extended by ${MAX_EXTENSION_MIN / 60} hours at most`);
      }
      await db.update(liveClasses).set({ extendedMinutes: total, updatedAt: sql`now()` }).where(eq(liveClasses.id, c.id));
      if (zoomApi && ownsMeeting(c)) {
        await quietly(request.log, 'Could not update the Zoom meeting length', () =>
          zoomApi.updateMeeting(c.zoomMeetingId!, { durationMinutes: c.durationMinutes + total }),
        );
      }
      await recordAudit(db, {
        adminId: request.profile.id,
        action: 'live_class.extend',
        entityType: 'live_class',
        entityId: c.id,
        details: { minutes: request.body.minutes, totalExtended: total },
      });
      return toStaffDto(await loadOwn(request, c.id));
    },
  );

  // Rename, move or lengthen a class (before it starts). Students hear about a new time.
  app.patch(
    '/v1/staff/live-classes/:id',
    {
      ...staff,
      schema: { params: id, body: z.object(classEditFields).partial(), response: { 200: staffLiveClassSchema } },
    },
    async (request) => {
      const current = (await loadOwn(request, request.params.id)).liveClass;
      const b = request.body;
      const { moved } = timeChanges(current, b);
      const next: Partial<typeof current> = {};
      if (b.title !== undefined) next.title = b.title;
      if (b.description !== undefined) next.description = b.description;
      if (b.startsAt !== undefined) next.startsAt = b.startsAt;
      if (b.durationMinutes !== undefined) next.durationMinutes = b.durationMinutes;
      if (moved) next.reminderSentAt = null;
      if (!Object.keys(next).length) return toStaffDto(await loadOwn(request, current.id));
      await syncZoomMeeting(zoomApi, current, next);
      await db.update(liveClasses).set({ ...next, updatedAt: sql`now()` }).where(eq(liveClasses.id, current.id));
      await recordAudit(db, {
        adminId: request.profile.id,
        action: 'live_class.update',
        entityType: 'live_class',
        entityId: current.id,
        details: b,
      });
      const updated = await loadOwn(request, current.id);
      if (moved) await notifyRescheduled({ db, notifier: app.notifier }, updated.liveClass);
      return toStaffDto(updated);
    },
  );

  app.post(
    '/v1/staff/live-classes/:id/cancel',
    { ...staff, schema: { params: id, response: { 200: staffLiveClassSchema } } },
    async (request) => {
      const current = (await loadOwn(request, request.params.id)).liveClass;
      await cancelClass({ db, zoomApi, notifier: app.notifier, log: request.log }, current, request.profile.id);
      return toStaffDto(await loadOwn(request, current.id));
    },
  );

  app.post(
    '/v1/staff/live-classes/:id/end',
    { ...staff, schema: { params: id, response: { 200: staffLiveClassSchema } } },
    async (request) => {
      const c = (await loadOwn(request, request.params.id)).liveClass;
      if (c.status === 'cancelled') throw new AppError(409, 'CLASS_CANCELLED', 'This class was cancelled');
      if (c.status !== 'ended') {
        await db
          .update(liveClasses)
          .set({ status: 'ended', endedAt: sql`now()`, updatedAt: sql`now()` })
          .where(eq(liveClasses.id, c.id));
        if (zoomApi && ownsMeeting(c)) {
          await quietly(request.log, 'Could not end the Zoom meeting', () => zoomApi.endMeeting(c.zoomMeetingId!));
        }
        await recordAudit(db, { adminId: request.profile.id, action: 'live_class.end', entityType: 'live_class', entityId: c.id });
      }
      return toStaffDto(await loadOwn(request, c.id));
    },
  );

  app.get(
    '/v1/staff/live-classes/:id/recordings',
    {
      ...staff,
      schema: {
        params: id,
        response: {
          200: z.array(
            z.object({
              id: z.uuid(),
              status: z.enum(['pending', 'copying', 'ready', 'failed']),
              recordingType: z.string(),
              startedAt: z.date().nullable(),
              endedAt: z.date().nullable(),
              fileSize: z.number().nullable(),
              error: z.string().nullable(),
            }),
          ),
        },
      },
    },
    async (request) => {
      const c = (await loadOwn(request, request.params.id)).liveClass;
      return db
        .select({
          id: classRecordings.id,
          status: classRecordings.status,
          recordingType: classRecordings.recordingType,
          startedAt: classRecordings.startedAt,
          endedAt: classRecordings.endedAt,
          fileSize: classRecordings.fileSize,
          error: classRecordings.error,
        })
        .from(classRecordings)
        .where(eq(classRecordings.liveClassId, c.id))
        .orderBy(desc(classRecordings.createdAt));
    },
  );
};

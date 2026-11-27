import { and, asc, desc, eq, sql } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Db } from '../../db/client.js';
import { courses, liveClasses, type LiveClass } from '../../db/schema/index.js';
import { AppError } from '../../lib/errors.js';
import { formatIstDateTime } from '../../lib/ist.js';
import { liveClassParticipantIds } from '../access/access.repo.js';
import { findBatch } from '../batches/batches.repo.js';
import { endsAtSql } from '../live/live-time.js';
import { staffLiveClassSchema, staffRows, toStaffDto } from '../live/live.staff.dto.js';
import { createClassMeeting, meetingColumns, ownsMeeting, quietly, requireZoom } from '../live/zoom-meetings.js';
import { assignableTeacher } from '../teachers/teachers.repo.js';
import type { ZoomApi } from '../zoom/zoom-api.js';
import { recordAudit } from './audit.js';

const id = z.object({ id: z.uuid() });

const fields = {
  title: z.string().trim().min(3, 'Title must be 3–150 characters').max(150),
  description: z.string().trim().max(5000),
  instructorName: z.string().trim().min(2, 'Instructor name is required').max(100),
  teacherId: z.uuid().nullable(),
  startsAt: z.coerce.date(),
  durationMinutes: z.number().int().min(15, 'At least 15 minutes').max(600),
  courseId: z.uuid().nullable(),
  pricePaise: z.number().int().min(0).max(10_000_000).nullable(),
  zoomMeetingId: z.string().trim().max(50).nullable(),
  zoomPasscode: z.string().trim().max(50).nullable(),
  // Create (or keep in step) a Zoom meeting through FLP's Zoom account.
  autoZoom: z.boolean(),
};

async function assertCourse(db: Db, courseId: string | null | undefined) {
  if (!courseId) return;
  const [row] = await db.select({ id: courses.id }).from(courses).where(eq(courses.id, courseId));
  if (!row) throw new AppError(400, 'VALIDATION_ERROR', 'That course does not exist');
}

// A class comes with a course, comes with a batch, or is sold on its own at a price.
function assertSellable(c: { courseId: string | null; pricePaise: number | null; batchId: string | null }) {
  if (c.batchId && (c.courseId || c.pricePaise !== null)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'A batch class is only for the batch: leave the course and price empty');
  }
  if (!c.batchId && !c.courseId && c.pricePaise === null) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Choose a course or batch, or set a price for a standalone class');
  }
}

async function teacherFields(db: Db, teacherId: string | null | undefined) {
  if (!teacherId) return null;
  const teacher = await assignableTeacher(db, teacherId);
  return { teacherId: teacher.id, instructorName: teacher.fullName };
}

export const adminLiveRoutes: FastifyPluginAsyncZod<{ db: Db; zoomApi?: ZoomApi }> = async (app, { db, zoomApi }) => {
  const admin = { onRequest: [app.authenticate, app.requireAdmin] };

  async function load(classId: string) {
    const [row] = await staffRows(db).where(eq(liveClasses.id, classId));
    if (!row) throw new AppError(404, 'LIVE_CLASS_NOT_FOUND', 'Live class not found');
    return row;
  }

  app.get(
    '/v1/admin/live-classes',
    {
      ...admin,
      schema: {
        querystring: z.object({ scope: z.enum(['upcoming', 'past', 'all']).default('upcoming'), batchId: z.uuid().optional() }),
        response: { 200: z.array(staffLiveClassSchema) },
      },
    },
    async (request) => {
      const { scope, batchId } = request.query;
      const upcoming = scope !== 'past';
      const found = await staffRows(db)
        .where(
          and(
            batchId ? eq(liveClasses.batchId, batchId) : undefined,
            scope === 'all'
              ? undefined
              : upcoming
                ? sql`${liveClasses.status} in ('scheduled', 'live', 'cancelled') and ${endsAtSql} > now()`
                : sql`(${liveClasses.status} = 'ended' or ${endsAtSql} <= now())`,
          ),
        )
        .orderBy(upcoming ? asc(liveClasses.startsAt) : desc(liveClasses.startsAt))
        .limit(200);
      return found.map((r) => toStaffDto(r));
    },
  );

  app.post(
    '/v1/admin/live-classes',
    {
      ...admin,
      schema: {
        body: z.object({
          ...fields,
          description: fields.description.default(''),
          instructorName: fields.instructorName.optional(),
          teacherId: fields.teacherId.optional(),
          courseId: fields.courseId.optional(),
          batchId: z.uuid().nullable().optional(),
          pricePaise: fields.pricePaise.optional(),
          zoomMeetingId: fields.zoomMeetingId.optional(),
          zoomPasscode: fields.zoomPasscode.optional(),
          autoZoom: fields.autoZoom.default(false),
        }),
        response: { 201: staffLiveClassSchema },
      },
    },
    async (request, reply) => {
      const b = request.body;
      if (b.startsAt.getTime() <= Date.now()) {
        throw new AppError(400, 'VALIDATION_ERROR', 'The start time must be in the future');
      }
      const batch = b.batchId ? await findBatch(db, b.batchId) : null;
      await assertCourse(db, b.courseId);
      const courseId = b.courseId ?? null;
      // Classes that come with a course or a batch are not sold separately.
      const pricePaise = b.pricePaise ?? null;
      assertSellable({ courseId, pricePaise: courseId ? null : pricePaise, batchId: batch?.id ?? null });
      const teacher = await teacherFields(db, b.teacherId ?? batch?.teacherId);
      if (!teacher && !b.instructorName) throw new AppError(400, 'VALIDATION_ERROR', 'Choose a teacher');

      const meeting = b.autoZoom
        ? await createClassMeeting(db, requireZoom(zoomApi), {
            title: b.title,
            description: b.description,
            startsAt: b.startsAt,
            durationMinutes: b.durationMinutes,
            teacherId: teacher?.teacherId ?? null,
          })
        : null;

      const [created] = await db
        .insert(liveClasses)
        .values({
          title: b.title,
          description: b.description,
          instructorName: teacher?.instructorName ?? b.instructorName!,
          teacherId: teacher?.teacherId ?? null,
          startsAt: b.startsAt,
          durationMinutes: b.durationMinutes,
          courseId,
          batchId: batch?.id ?? null,
          pricePaise: courseId || batch ? null : pricePaise,
          ...(meeting
            ? meetingColumns(meeting)
            : { zoomMeetingId: b.zoomMeetingId || null, zoomPasscode: b.zoomPasscode || null }),
        })
        .returning();
      await recordAudit(db, {
        adminId: request.profile.id,
        action: 'live_class.create',
        entityType: 'live_class',
        entityId: created!.id,
        details: { title: created!.title, zoom: meeting ? 'created' : 'manual' },
      });
      await app.notifier.notify(await liveClassParticipantIds(db, created!), {
        kind: 'class_scheduled',
        title: 'New live class scheduled',
        body: `${created!.title} · ${formatIstDateTime(created!.startsAt)}`,
        data: { screen: 'LiveClass', liveClassId: created!.id },
      });
      return reply.status(201).send(toStaffDto(await load(created!.id)));
    },
  );

  app.patch(
    '/v1/admin/live-classes/:id',
    { ...admin, schema: { params: id, body: z.object(fields).partial(), response: { 200: staffLiveClassSchema } } },
    async (request) => {
      const current = (await load(request.params.id)).liveClass;
      const b = request.body;
      await assertCourse(db, b.courseId);
      const courseId = b.courseId !== undefined ? b.courseId : current.courseId;
      const pricePaise = courseId || current.batchId ? null : b.pricePaise !== undefined ? b.pricePaise : current.pricePaise;
      assertSellable({ courseId, pricePaise, batchId: current.batchId });
      const teacher = await teacherFields(db, b.teacherId);

      const next: Partial<LiveClass> = { courseId, pricePaise };
      if (b.title !== undefined) next.title = b.title;
      if (b.description !== undefined) next.description = b.description;
      if (b.startsAt !== undefined) next.startsAt = b.startsAt;
      if (b.durationMinutes !== undefined) next.durationMinutes = b.durationMinutes;
      if (teacher) Object.assign(next, teacher);
      else if (b.instructorName !== undefined) next.instructorName = b.instructorName;
      if (b.zoomMeetingId !== undefined) Object.assign(next, { zoomMeetingId: b.zoomMeetingId || null, zoomJoinUrl: null });
      if (b.zoomPasscode !== undefined) next.zoomPasscode = b.zoomPasscode || null;

      if (b.autoZoom && !current.zoomMeetingId && b.zoomMeetingId === undefined) {
        const meeting = await createClassMeeting(db, requireZoom(zoomApi), {
          title: next.title ?? current.title,
          description: next.description ?? current.description,
          startsAt: next.startsAt ?? current.startsAt,
          durationMinutes: next.durationMinutes ?? current.durationMinutes,
          teacherId: next.teacherId ?? current.teacherId,
        });
        Object.assign(next, meetingColumns(meeting));
      } else if (zoomApi && ownsMeeting(current) && b.zoomMeetingId === undefined) {
        const changes = {
          ...(next.title !== undefined && next.title !== current.title ? { topic: next.title } : {}),
          ...(next.startsAt && next.startsAt.getTime() !== current.startsAt.getTime() ? { startsAt: next.startsAt } : {}),
          ...(next.durationMinutes !== undefined && next.durationMinutes !== current.durationMinutes
            ? { durationMinutes: next.durationMinutes }
            : {}),
        };
        if (Object.keys(changes).length) await zoomApi.updateMeeting(current.zoomMeetingId!, changes);
      }

      await db.update(liveClasses).set({ ...next, updatedAt: sql`now()` }).where(eq(liveClasses.id, current.id));
      const { zoomPasscode: _secret, ...details } = b;
      await recordAudit(db, {
        adminId: request.profile.id,
        action: 'live_class.update',
        entityType: 'live_class',
        entityId: current.id,
        details,
      });
      return toStaffDto(await load(current.id));
    },
  );

  app.post(
    '/v1/admin/live-classes/:id/cancel',
    { ...admin, schema: { params: id, response: { 200: staffLiveClassSchema } } },
    async (request) => {
      const current = (await load(request.params.id)).liveClass;
      await db
        .update(liveClasses)
        .set({ status: 'cancelled', updatedAt: sql`now()` })
        .where(eq(liveClasses.id, current.id));
      if (zoomApi && ownsMeeting(current)) {
        await quietly(request.log, 'Could not delete the Zoom meeting', () => zoomApi.deleteMeeting(current.zoomMeetingId!));
      }
      await recordAudit(db, {
        adminId: request.profile.id,
        action: 'live_class.cancel',
        entityType: 'live_class',
        entityId: current.id,
      });
      if (current.status === 'scheduled' || current.status === 'live') {
        await app.notifier.notify(await liveClassParticipantIds(db, current), {
          kind: 'class_cancelled',
          title: 'Class cancelled',
          body: `${current.title} on ${formatIstDateTime(current.startsAt)} has been cancelled.`,
          data: { screen: 'LiveClass', liveClassId: current.id },
        });
      }
      return toStaffDto(await load(current.id));
    },
  );
};

import { and, asc, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Db } from '../../db/client.js';
import {
  batchMembers,
  batches,
  classRecordings,
  courses,
  enrollments,
  liveClasses,
  teachers,
  type LiveClass,
  type Profile,
} from '../../db/schema/index.js';
import { AppError } from '../../lib/errors.js';
import { myAttendance, recordJoin, studentAttendance } from '../attendance/attendance.repo.js';
import { enrolledCourseIds, enrolledLiveClassIds, hasLiveClassAccess, memberBatchIds } from '../access/access.repo.js';
import { classWindow, effectiveStatus, endsAtSql } from './live-time.js';
import type { ZoomSigner } from './zoom.js';

const liveClassSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  description: z.string(),
  instructorName: z.string(),
  teacher: z.object({ id: z.uuid(), fullName: z.string(), headline: z.string(), photoUrl: z.string().nullable() }).nullable(),
  startsAt: z.date(),
  endsAt: z.date(),
  durationMinutes: z.number().int(),
  extendedMinutes: z.number().int(),
  status: z.enum(['scheduled', 'live', 'ended', 'cancelled']),
  course: z.object({ id: z.uuid(), slug: z.string(), title: z.string() }).nullable(),
  batch: z.object({ id: z.uuid(), name: z.string() }).nullable(),
  pricePaise: z.number().int().nullable(),
  hasAccess: z.boolean(),
  canJoin: z.boolean(),
  joinOpensAt: z.date(),
});

const recordingSchema = z.object({
  id: z.uuid(),
  startedAt: z.date().nullable(),
  durationSeconds: z.number().int().nullable(),
});

type RowSource = Awaited<ReturnType<ReturnType<typeof rows>['execute']>>[number];

function toDto(r: RowSource, hasAccess: boolean, now: number) {
  const c = r.liveClass;
  const w = classWindow(c);
  const status = effectiveStatus(c, now);
  return {
    id: c.id,
    title: c.title,
    description: c.description,
    instructorName: c.instructorName,
    teacher: r.teacherId
      ? { id: r.teacherId, fullName: r.teacherName!, headline: r.teacherHeadline ?? '', photoUrl: r.teacherPhoto }
      : null,
    startsAt: c.startsAt,
    endsAt: new Date(w.end),
    durationMinutes: c.durationMinutes,
    extendedMinutes: c.extendedMinutes,
    status,
    course: r.courseId ? { id: r.courseId, slug: r.courseSlug!, title: r.courseTitle! } : null,
    batch: r.batchId ? { id: r.batchId, name: r.batchName! } : null,
    pricePaise: c.courseId || c.batchId ? null : c.pricePaise,
    hasAccess,
    canJoin: hasAccess && (status === 'scheduled' || status === 'live') && now >= w.opens && now < w.end,
    joinOpensAt: new Date(w.opens),
  };
}

function rows(db: Db) {
  return db
    .select({
      liveClass: liveClasses,
      courseId: courses.id,
      courseSlug: courses.slug,
      courseTitle: courses.title,
      batchId: batches.id,
      batchName: batches.name,
      teacherId: teachers.id,
      teacherName: teachers.fullName,
      teacherHeadline: teachers.headline,
      teacherPhoto: teachers.photoUrl,
    })
    .from(liveClasses)
    .leftJoin(courses, eq(liveClasses.courseId, courses.id))
    .leftJoin(batches, eq(liveClasses.batchId, batches.id))
    .leftJoin(teachers, eq(liveClasses.teacherId, teachers.id))
    .$dynamic();
}

const publishedCourse = () => or(isNull(liveClasses.courseId), inArray(courses.status, ['published', 'archived']));

// A student sees only the classes meant for them: their batch's sessions, classes of courses they
// have bought (or were given), and classes assigned to them on their own. Others stay hidden.
function visibleTo(profile: Profile) {
  if (profile.role === 'admin') return publishedCourse();
  return and(
    publishedCourse(),
    sql`case
      when ${liveClasses.batchId} is not null then exists (
        select 1 from ${batchMembers} m where m.batch_id = ${liveClasses.batchId} and m.user_id = ${profile.id}
      )
      else exists (
        select 1 from ${enrollments} e
        where e.user_id = ${profile.id}
          and e.status = 'active'
          and (e.expires_at is null or e.expires_at > now())
          and (e.live_class_id = ${liveClasses.id}
            or (${liveClasses.courseId} is not null and e.course_id = ${liveClasses.courseId}))
      )
    end`,
  );
}

async function accessChecker(db: Db, profile: Profile, list: LiveClass[]) {
  if (profile.role === 'admin') return () => true;
  const courseIds = [...new Set(list.map((c) => c.courseId).filter((id): id is string => Boolean(id)))];
  const [byCourse, byClass, byBatch] = await Promise.all([
    enrolledCourseIds(db, profile.id, courseIds),
    enrolledLiveClassIds(db, profile.id),
    memberBatchIds(db, profile.id),
  ]);
  return (c: LiveClass) =>
    c.batchId ? byBatch.has(c.batchId) : byClass.has(c.id) || (c.courseId !== null && byCourse.has(c.courseId));
}

export const liveRoutes: FastifyPluginAsyncZod<{ db: Db; zoom?: ZoomSigner }> = async (app, { db, zoom }) => {
  app.get(
    '/v1/live-classes',
    {
      onRequest: app.authenticate,
      schema: {
        querystring: z.object({ scope: z.enum(['upcoming', 'past']).default('upcoming') }),
        response: { 200: z.array(liveClassSchema) },
      },
    },
    async (request) => {
      const now = Date.now();
      const upcoming = request.query.scope === 'upcoming';
      const found = await rows(db)
        .where(
          and(
            visibleTo(request.profile),
            upcoming
              ? sql`${liveClasses.status} in ('scheduled', 'live', 'cancelled') and ${endsAtSql} > now()`
              : sql`${liveClasses.status} <> 'cancelled' and (${liveClasses.status} = 'ended' or ${endsAtSql} <= now())`,
          ),
        )
        .orderBy(upcoming ? asc(liveClasses.startsAt) : desc(liveClasses.startsAt))
        .limit(upcoming ? 100 : 200);

      const hasAccess = await accessChecker(db, request.profile, found.map((r) => r.liveClass));
      const result = found.map((r) => toDto(r, hasAccess(r.liveClass), now));
      // Past classes are only useful to the students who had them.
      return upcoming ? result : result.filter((c) => c.hasAccess).slice(0, 50);
    },
  );

  async function findClass(profile: Profile, id: string) {
    const [found] = await rows(db).where(and(eq(liveClasses.id, id), visibleTo(profile)));
    if (!found) throw new AppError(404, 'LIVE_CLASS_NOT_FOUND', 'This live class is not available');
    return found;
  }

  app.get(
    '/v1/live-classes/:id',
    {
      onRequest: app.authenticate,
      schema: {
        params: z.object({ id: z.uuid() }),
        response: {
          200: liveClassSchema.extend({
            recordings: z.array(recordingSchema),
            // A batch student's attendance for this class; null for other classes and people.
            attendance: z
              .object({
                mode: z.enum(['online', 'offline']),
                modeChosen: z.boolean(),
                status: z.enum(['present', 'absent']).nullable(),
                canChangeMode: z.boolean(),
              })
              .nullable(),
          }),
        },
      },
    },
    async (request) => {
      const row = await findClass(request.profile, request.params.id);
      const access = await hasLiveClassAccess(db, request.profile, row.liveClass);
      const recordings = access
        ? await db
            .select({ id: classRecordings.id, startedAt: classRecordings.startedAt, endedAt: classRecordings.endedAt })
            .from(classRecordings)
            .where(and(eq(classRecordings.liveClassId, row.liveClass.id), eq(classRecordings.status, 'ready')))
            .orderBy(asc(classRecordings.startedAt))
        : [];
      const c = row.liveClass;
      const [member] = c.batchId
        ? await db
            .select({ mode: batchMembers.mode })
            .from(batchMembers)
            .where(and(eq(batchMembers.batchId, c.batchId), eq(batchMembers.userId, request.profile.id)))
        : [];
      const attendance = member
        ? studentAttendance(c, (await myAttendance(db, request.profile.id, [c.id])).get(c.id), member.mode)
        : null;
      return {
        ...toDto(row, access, Date.now()),
        attendance,
        recordings: recordings.map((r) => ({
          id: r.id,
          startedAt: r.startedAt,
          durationSeconds:
            r.startedAt && r.endedAt ? Math.round((r.endedAt.getTime() - r.startedAt.getTime()) / 1000) : null,
        })),
      };
    },
  );

  app.post(
    '/v1/live-classes/:id/join',
    {
      onRequest: app.authenticate,
      schema: {
        params: z.object({ id: z.uuid() }),
        response: {
          200: z.object({
            meetingNumber: z.string(),
            passcode: z.string(),
            // Meeting SDK signature for the in-app view; null until the SDK keys are configured.
            signature: z.string().nullable(),
            sdkKey: z.string().nullable(),
            // Opens the class in the Zoom app when the in-app view is not available.
            joinUrl: z.string().nullable(),
            displayName: z.string(),
            endsAt: z.date(),
          }),
        },
      },
    },
    async (request) => {
      const row = await findClass(request.profile, request.params.id);
      const c = row.liveClass;
      if (!(await hasLiveClassAccess(db, request.profile, c))) {
        throw new AppError(403, 'NO_ACCESS', c.batchId ? 'Only students in this batch can join' : 'Buy this class or its course to join');
      }
      if (c.status === 'cancelled') throw new AppError(409, 'CLASS_CANCELLED', 'This class was cancelled');
      const now = Date.now();
      const w = classWindow(c);
      if (c.status === 'ended' || now >= w.end) throw new AppError(409, 'CLASS_OVER', 'This class has ended');
      if (now < w.opens) {
        throw new AppError(409, 'JOIN_NOT_OPEN', 'Joining opens 10 minutes before the class starts');
      }
      if (!c.zoomMeetingId || (!zoom && !c.zoomJoinUrl)) {
        throw new AppError(503, 'LIVE_NOT_CONFIGURED', "Live classes aren't connected to Zoom yet");
      }

      // Joining from the app marks a batch student present (online).
      if (request.profile.role === 'student') await recordJoin(db, c.id, request.profile.id);

      return {
        meetingNumber: c.zoomMeetingId,
        passcode: c.zoomPasscode ?? '',
        signature: zoom ? await zoom.sign(c.zoomMeetingId) : null,
        sdkKey: zoom?.sdkKey ?? null,
        joinUrl: c.zoomJoinUrl,
        displayName: request.profile.fullName ?? 'FLP student',
        endsAt: new Date(w.end),
      };
    },
  );
};

import { and, asc, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Db } from '../../db/client.js';
import { courses, liveClasses, type LiveClass, type Profile } from '../../db/schema/index.js';
import { AppError } from '../../lib/errors.js';
import { enrolledCourseIds, enrolledLiveClassIds, hasLiveClassAccess } from '../access/access.repo.js';
import type { ZoomSigner } from './zoom.js';

const MINUTE = 60_000;
const OPENS_BEFORE_MIN = 10;
const CLOSES_AFTER_MIN = 30;

const liveClassSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  description: z.string(),
  instructorName: z.string(),
  startsAt: z.date(),
  endsAt: z.date(),
  durationMinutes: z.number().int(),
  status: z.enum(['scheduled', 'live', 'ended', 'cancelled']),
  course: z.object({ id: z.uuid(), slug: z.string(), title: z.string() }).nullable(),
  pricePaise: z.number().int().nullable(),
  hasAccess: z.boolean(),
  canJoin: z.boolean(),
  joinOpensAt: z.date(),
});

interface Row {
  liveClass: LiveClass;
  course: { id: string; slug: string; title: string } | null;
}

function joinWindow(c: LiveClass) {
  const start = c.startsAt.getTime();
  const end = start + c.durationMinutes * MINUTE;
  return { opens: start - OPENS_BEFORE_MIN * MINUTE, start, end, closes: end + CLOSES_AFTER_MIN * MINUTE };
}

// The stored status, except that a scheduled class is "live" while it is on and "ended" afterwards.
function effectiveStatus(c: LiveClass, now: number): LiveClass['status'] {
  if (c.status === 'cancelled' || c.status === 'ended') return c.status;
  const w = joinWindow(c);
  if (now > w.closes) return 'ended';
  if (now >= w.start && now <= w.end) return 'live';
  return c.status;
}

function toDto(row: Row, hasAccess: boolean, now: number) {
  const c = row.liveClass;
  const w = joinWindow(c);
  const status = effectiveStatus(c, now);
  return {
    id: c.id,
    title: c.title,
    description: c.description,
    instructorName: c.instructorName,
    startsAt: c.startsAt,
    endsAt: new Date(w.end),
    durationMinutes: c.durationMinutes,
    status,
    course: row.course,
    pricePaise: c.courseId ? null : c.pricePaise,
    hasAccess,
    canJoin: hasAccess && status !== 'cancelled' && status !== 'ended' && now >= w.opens && now <= w.closes,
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
    })
    .from(liveClasses)
    .leftJoin(courses, eq(liveClasses.courseId, courses.id))
    .$dynamic();
}

const visible = () => or(isNull(liveClasses.courseId), inArray(courses.status, ['published', 'archived']));
const stillOn = sql`${liveClasses.startsAt} + make_interval(mins => ${liveClasses.durationMinutes} + ${CLOSES_AFTER_MIN}) > now()`;

function toRow(r: { liveClass: LiveClass; courseId: string | null; courseSlug: string | null; courseTitle: string | null }): Row {
  return {
    liveClass: r.liveClass,
    course: r.courseId ? { id: r.courseId, slug: r.courseSlug!, title: r.courseTitle! } : null,
  };
}

async function accessChecker(db: Db, profile: Profile, list: LiveClass[]) {
  if (profile.role === 'admin') return () => true;
  const courseIds = [...new Set(list.map((c) => c.courseId).filter((id): id is string => Boolean(id)))];
  const [byCourse, byClass] = await Promise.all([
    enrolledCourseIds(db, profile.id, courseIds),
    enrolledLiveClassIds(db, profile.id),
  ]);
  return (c: LiveClass) => byClass.has(c.id) || (c.courseId !== null && byCourse.has(c.courseId));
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
      const found = (
        await rows(db)
          .where(
            upcoming
              ? and(visible(), inArray(liveClasses.status, ['scheduled', 'live', 'cancelled']), stillOn)
              : and(visible(), sql`(${liveClasses.status} = 'ended' or not (${stillOn}))`, sql`${liveClasses.status} <> 'cancelled'`),
          )
          .orderBy(upcoming ? asc(liveClasses.startsAt) : desc(liveClasses.startsAt))
          .limit(upcoming ? 100 : 200)
      ).map(toRow);

      const hasAccess = await accessChecker(db, request.profile, found.map((r) => r.liveClass));
      const result = found.map((r) => toDto(r, hasAccess(r.liveClass), now));
      // Past classes are only useful to the students who had them.
      return upcoming ? result : result.filter((c) => c.hasAccess).slice(0, 50);
    },
  );

  async function findClass(id: string): Promise<Row> {
    const [found] = await rows(db).where(and(eq(liveClasses.id, id), visible()));
    if (!found) throw new AppError(404, 'LIVE_CLASS_NOT_FOUND', 'This live class is not available');
    return toRow(found);
  }

  app.get(
    '/v1/live-classes/:id',
    {
      onRequest: app.authenticate,
      schema: { params: z.object({ id: z.uuid() }), response: { 200: liveClassSchema } },
    },
    async (request) => {
      const row = await findClass(request.params.id);
      const access = await hasLiveClassAccess(db, request.profile, row.liveClass);
      return toDto(row, access, Date.now());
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
            signature: z.string(),
            sdkKey: z.string(),
            displayName: z.string(),
          }),
        },
      },
    },
    async (request) => {
      const row = await findClass(request.params.id);
      const c = row.liveClass;
      if (!(await hasLiveClassAccess(db, request.profile, c))) {
        throw new AppError(403, 'NO_ACCESS', 'Buy this class or its course to join');
      }
      if (c.status === 'cancelled') throw new AppError(409, 'CLASS_CANCELLED', 'This class was cancelled');
      const now = Date.now();
      const w = joinWindow(c);
      if (c.status === 'ended' || now > w.closes) throw new AppError(409, 'CLASS_OVER', 'This class has ended');
      if (now < w.opens) {
        throw new AppError(409, 'JOIN_NOT_OPEN', 'Joining opens 10 minutes before the class starts');
      }
      if (!zoom || !c.zoomMeetingId) {
        throw new AppError(503, 'LIVE_NOT_CONFIGURED', "Live classes aren't connected to Zoom yet");
      }

      return {
        meetingNumber: c.zoomMeetingId,
        passcode: c.zoomPasscode ?? '',
        signature: await zoom.sign(c.zoomMeetingId),
        sdkKey: zoom.sdkKey,
        displayName: request.profile.fullName ?? 'FLP student',
      };
    },
  );
};

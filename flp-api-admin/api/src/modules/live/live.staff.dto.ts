import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../../db/client.js';
import { batchMembers, batches, classRecordings, courses, enrollments, liveClasses, teachers } from '../../db/schema/index.js';
import { classWindow, effectiveStatus } from './live-time.js';

// What the admin panel shows about a live class (admins and teachers).
export const staffLiveClassSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  description: z.string(),
  instructorName: z.string(),
  teacher: z.object({ id: z.uuid(), fullName: z.string() }).nullable(),
  batch: z.object({ id: z.uuid(), name: z.string() }).nullable(),
  startsAt: z.date(),
  endsAt: z.date(),
  durationMinutes: z.number().int(),
  extendedMinutes: z.number().int(),
  status: z.enum(['scheduled', 'live', 'ended', 'cancelled']),
  course: z.object({ id: z.uuid(), title: z.string() }).nullable(),
  pricePaise: z.number().int().nullable(),
  zoomMeetingId: z.string().nullable(),
  zoomJoinUrl: z.string().nullable(),
  hasZoomPasscode: z.boolean(),
  bookedCount: z.number().int(),
  recordingCount: z.number().int(),
});

// Students with access: a batch's members, or those enrolled in the class or its course.
const bookedCount = sql<number>`(case when ${liveClasses.batchId} is not null
  then (select count(*)::int from ${batchMembers} m where m.batch_id = ${liveClasses.batchId})
  else (select count(distinct e.user_id)::int from ${enrollments} e
    where e.status = 'active' and (e.expires_at is null or e.expires_at > now())
    and (e.live_class_id = ${liveClasses.id} or (${liveClasses.courseId} is not null and e.course_id = ${liveClasses.courseId})))
  end)`;
const recordingCount = sql<number>`(select count(*)::int from ${classRecordings} r where r.live_class_id = ${liveClasses.id} and r.status = 'ready')`;

export function staffRows(db: Db) {
  return db
    .select({
      liveClass: liveClasses,
      courseTitle: courses.title,
      batchName: batches.name,
      batchTeacherId: batches.teacherId,
      teacherName: teachers.fullName,
      bookedCount,
      recordingCount,
    })
    .from(liveClasses)
    .leftJoin(courses, eq(liveClasses.courseId, courses.id))
    .leftJoin(batches, eq(liveClasses.batchId, batches.id))
    .leftJoin(teachers, eq(liveClasses.teacherId, teachers.id))
    .$dynamic();
}

export type StaffRow = Awaited<ReturnType<ReturnType<typeof staffRows>['execute']>>[number];

export function toStaffDto(r: StaffRow, now = Date.now()) {
  const c = r.liveClass;
  return {
    id: c.id,
    title: c.title,
    description: c.description,
    instructorName: c.instructorName,
    teacher: c.teacherId && r.teacherName ? { id: c.teacherId, fullName: r.teacherName } : null,
    batch: c.batchId && r.batchName ? { id: c.batchId, name: r.batchName } : null,
    startsAt: c.startsAt,
    endsAt: new Date(classWindow(c).end),
    durationMinutes: c.durationMinutes,
    extendedMinutes: c.extendedMinutes,
    status: effectiveStatus(c, now),
    course: c.courseId && r.courseTitle ? { id: c.courseId, title: r.courseTitle } : null,
    pricePaise: c.pricePaise,
    zoomMeetingId: c.zoomMeetingId,
    zoomJoinUrl: c.zoomJoinUrl,
    hasZoomPasscode: Boolean(c.zoomPasscode),
    bookedCount: r.bookedCount,
    recordingCount: r.recordingCount,
  };
}

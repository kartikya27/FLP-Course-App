import { and, asc, desc, eq, inArray, notInArray, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { Db } from '../../db/client.js';
import {
  batchMembers,
  classAttendance,
  liveClasses,
  profiles,
  type AttendanceMode,
  type AttendanceStatus,
  type LiveClass,
} from '../../db/schema/index.js';
import { classWindow } from '../live/live-time.js';

// Teachers can mark attendance from 15 minutes before a class starts (joining opens at 10).
export const MARKING_OPENS_MS = 15 * 60 * 1000;

export function markingOpen(c: LiveClass, now = Date.now()): boolean {
  return c.status !== 'cancelled' && now >= c.startsAt.getTime() - MARKING_OPENS_MS;
}

// A class counts towards a student's attendance once it is over.
export function classHeld(c: LiveClass, now = Date.now()): boolean {
  return c.status !== 'cancelled' && (c.status === 'ended' || now >= classWindow(c).end);
}

// The student pressed Join in the app: present, online. A teacher's own mark is never overwritten.
export async function recordJoin(db: Db, liveClassId: string, userId: string): Promise<void> {
  const teacherMarked = sql`${classAttendance.markedBy} is not null`;
  await db
    .insert(classAttendance)
    .values({ liveClassId, userId, mode: 'online', status: 'present', joinedAt: sql`now()`, markedAt: sql`now()` })
    .onConflictDoUpdate({
      target: [classAttendance.liveClassId, classAttendance.userId],
      set: {
        joinedAt: sql`coalesce(${classAttendance.joinedAt}, now())`,
        mode: sql`case when ${teacherMarked} then ${classAttendance.mode} else 'online'::attendance_mode end`,
        status: sql`case when ${teacherMarked} then ${classAttendance.status} else 'present'::attendance_status end`,
        markedAt: sql`case when ${teacherMarked} then ${classAttendance.markedAt} else now() end`,
        updatedAt: sql`now()`,
      },
    });
}

// The student chose online or offline for one class. Returns false when a teacher has already
// marked them (the choice is then locked).
export async function chooseMode(db: Db, liveClassId: string, userId: string, mode: AttendanceMode): Promise<boolean> {
  const rows = await db
    .insert(classAttendance)
    .values({ liveClassId, userId, mode, modeRequestedAt: sql`now()` })
    .onConflictDoUpdate({
      target: [classAttendance.liveClassId, classAttendance.userId],
      set: { mode, modeRequestedAt: sql`now()`, updatedAt: sql`now()` },
      setWhere: sql`${classAttendance.markedBy} is null`,
    })
    .returning({ userId: classAttendance.userId });
  return rows.length > 0;
}

export interface RosterEntry {
  userId: string;
  fullName: string | null;
  // The student's usual mode in the batch; null when they're not (or no longer) a member.
  memberMode: AttendanceMode | null;
  // How they attend this class.
  mode: AttendanceMode;
  // They picked the mode for this class themselves in the app.
  modeChosen: boolean;
  status: AttendanceStatus | null;
  // Marked automatically by joining from the app (not by a teacher).
  auto: boolean;
  markedByName: string | null;
  markedAt: Date | null;
  joinedAt: Date | null;
}

const marker = alias(profiles, 'marker');

const rowColumns = {
  userId: profiles.id,
  fullName: profiles.fullName,
  mode: classAttendance.mode,
  modeRequestedAt: classAttendance.modeRequestedAt,
  status: classAttendance.status,
  markedBy: classAttendance.markedBy,
  markedByName: marker.fullName,
  markedAt: classAttendance.markedAt,
  joinedAt: classAttendance.joinedAt,
};

type RowShape = {
  userId: string;
  fullName: string | null;
  mode: AttendanceMode | null;
  modeRequestedAt: Date | null;
  status: AttendanceStatus | null;
  markedBy: string | null;
  markedByName: string | null;
  markedAt: Date | null;
  joinedAt: Date | null;
};

function toEntry(r: RowShape, memberMode: AttendanceMode | null): RosterEntry {
  return {
    userId: r.userId,
    fullName: r.fullName,
    memberMode,
    mode: r.mode ?? memberMode ?? 'online',
    modeChosen: r.modeRequestedAt !== null,
    status: r.status,
    auto: r.status !== null && r.markedBy === null,
    markedByName: r.markedBy ? r.markedByName : null,
    markedAt: r.markedAt,
    joinedAt: r.joinedAt,
  };
}

// Everyone whose attendance a class takes: a batch class's members, plus anyone else with a row
// (a student who joined and was later removed, or who joined a course class).
export async function classRoster(db: Db, c: LiveClass): Promise<RosterEntry[]> {
  const members = c.batchId
    ? await db
        .select({ ...rowColumns, memberMode: batchMembers.mode })
        .from(batchMembers)
        .innerJoin(profiles, eq(batchMembers.userId, profiles.id))
        .leftJoin(
          classAttendance,
          and(eq(classAttendance.liveClassId, c.id), eq(classAttendance.userId, batchMembers.userId)),
        )
        .leftJoin(marker, eq(marker.id, classAttendance.markedBy))
        .where(eq(batchMembers.batchId, c.batchId))
    : [];
  const memberIds = members.map((m) => m.userId);
  const others = await db
    .select(rowColumns)
    .from(classAttendance)
    .innerJoin(profiles, eq(classAttendance.userId, profiles.id))
    .leftJoin(marker, eq(marker.id, classAttendance.markedBy))
    .where(
      and(
        eq(classAttendance.liveClassId, c.id),
        memberIds.length ? notInArray(classAttendance.userId, memberIds) : undefined,
      ),
    );
  const entries = [...members.map((m) => toEntry(m, m.memberMode)), ...others.map((o) => toEntry(o, null))];
  return entries.sort((a, b) => (a.fullName ?? '').localeCompare(b.fullName ?? '', 'en', { sensitivity: 'base' }));
}

export function rosterCounts(roster: RosterEntry[]) {
  return {
    total: roster.length,
    present: roster.filter((r) => r.status === 'present').length,
    absent: roster.filter((r) => r.status === 'absent').length,
    unmarked: roster.filter((r) => r.status === null).length,
    offline: roster.filter((r) => r.mode === 'offline').length,
  };
}

export interface Mark {
  userId: string;
  // null clears the mark.
  status: AttendanceStatus | null;
  mode?: AttendanceMode;
}

// A teacher's or admin's marks. Clearing a mark also forgets who made it.
export async function saveMarks(db: Db, liveClassId: string, markedBy: string, marks: Mark[]): Promise<void> {
  await db.transaction(async (tx) => {
    for (const m of marks) {
      const values =
        m.status === null
          ? { status: null, markedBy: null, markedAt: null }
          : { status: m.status, markedBy, markedAt: sql`now()` };
      await tx
        .insert(classAttendance)
        .values({ liveClassId, userId: m.userId, ...values, ...(m.mode ? { mode: m.mode } : {}) })
        .onConflictDoUpdate({
          target: [classAttendance.liveClassId, classAttendance.userId],
          set: { ...values, ...(m.mode ? { mode: m.mode } : {}), updatedAt: sql`now()` },
        });
    }
  });
}

// One student's attendance for some classes.
export async function myAttendance(db: Db, userId: string, classIds: string[]) {
  if (!classIds.length) return new Map<string, RowShape>();
  const rows = await db
    .select({
      liveClassId: classAttendance.liveClassId,
      ...rowColumns,
    })
    .from(classAttendance)
    .innerJoin(profiles, eq(classAttendance.userId, profiles.id))
    .leftJoin(marker, eq(marker.id, classAttendance.markedBy))
    .where(and(eq(classAttendance.userId, userId), inArray(classAttendance.liveClassId, classIds)));
  return new Map(rows.map((r) => [r.liveClassId, r as RowShape]));
}

// What a student sees about their attendance for one class.
export function studentAttendance(c: LiveClass, row: RowShape | undefined, memberMode: AttendanceMode, now = Date.now()) {
  const teacherMarked = Boolean(row?.markedBy);
  return {
    mode: row?.mode ?? memberMode,
    modeChosen: Boolean(row?.modeRequestedAt),
    status: row?.status ?? null,
    canChangeMode: c.status !== 'cancelled' && now < classWindow(c).end && !teacherMarked,
  };
}

// The batch register: classes that have started (newest 60), and each member's marks.
export async function batchRegister(db: Db, batchId: string, now = Date.now()) {
  const classes = (
    await db
      .select()
      .from(liveClasses)
      .where(
        and(
          eq(liveClasses.batchId, batchId),
          sql`${liveClasses.status} <> 'cancelled'`,
          sql`${liveClasses.startsAt} <= now() + make_interval(secs => ${MARKING_OPENS_MS / 1000})`,
        ),
      )
      .orderBy(desc(liveClasses.startsAt))
      .limit(60)
  ).reverse();
  const members = await db
    .select({ userId: profiles.id, fullName: profiles.fullName, mode: batchMembers.mode })
    .from(batchMembers)
    .innerJoin(profiles, eq(batchMembers.userId, profiles.id))
    .where(eq(batchMembers.batchId, batchId))
    .orderBy(asc(profiles.fullName));
  const classIds = classes.map((c) => c.id);
  const marks = classIds.length
    ? await db
        .select({
          liveClassId: classAttendance.liveClassId,
          userId: classAttendance.userId,
          status: classAttendance.status,
          mode: classAttendance.mode,
        })
        .from(classAttendance)
        .where(inArray(classAttendance.liveClassId, classIds))
    : [];
  const held = new Set(classes.filter((c) => classHeld(c, now)).map((c) => c.id));

  return {
    classes: classes.map((c) => ({
      id: c.id,
      title: c.title,
      startsAt: c.startsAt,
      held: held.has(c.id),
    })),
    students: members.map((m) => {
      const own = marks.filter((x) => x.userId === m.userId);
      const present = own.filter((x) => x.status === 'present' && held.has(x.liveClassId)).length;
      const absent = own.filter((x) => x.status === 'absent' && held.has(x.liveClassId)).length;
      return {
        userId: m.userId,
        fullName: m.fullName,
        mode: m.mode,
        held: held.size,
        present,
        absent,
        // Share of held classes attended; null before the first class is over.
        percent: held.size ? Math.round((present / held.size) * 100) : null,
        marks: Object.fromEntries(
          own.map((x) => [x.liveClassId, { status: x.status, mode: x.mode ?? m.mode }]),
        ) as Record<string, { status: AttendanceStatus | null; mode: AttendanceMode }>,
      };
    }),
  };
}

// A student's totals in one batch (held classes only).
export async function myBatchTotals(db: Db, userId: string, batchId: string, now = Date.now()) {
  const classes = await db
    .select()
    .from(liveClasses)
    .where(and(eq(liveClasses.batchId, batchId), sql`${liveClasses.status} <> 'cancelled'`));
  const heldIds = classes.filter((c) => classHeld(c, now)).map((c) => c.id);
  if (!heldIds.length) return { held: 0, present: 0, absent: 0 };
  const rows = await db
    .select({ status: classAttendance.status })
    .from(classAttendance)
    .where(and(eq(classAttendance.userId, userId), inArray(classAttendance.liveClassId, heldIds)));
  return {
    held: heldIds.length,
    present: rows.filter((r) => r.status === 'present').length,
    absent: rows.filter((r) => r.status === 'absent').length,
  };
}

import { and, asc, eq, inArray, or, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { batchMembers, batches, classAttendance, liveClasses, profiles, teachers } from '../../db/schema/index.js';
import { AppError } from '../../lib/errors.js';
import { classHeld, classRoster, MARKING_OPENS_MS } from './attendance.repo.js';

// Attendance reports as CSV that opens straight in Excel or Google Sheets.

const MAX_DAYS = 366;
const MAX_CLASSES = 500;

const istDate = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' });
const istTime = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true });
const date = (d: Date) => istDate.format(d);
const time = (d: Date) => istTime.format(d).toUpperCase();

// One CSV cell. Text starting with = + - @ is prefixed so a spreadsheet never runs it as a formula.
function cell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(rows: Array<Array<string | number | null | undefined>>): string {
  // The byte-order mark makes Excel read the file as UTF-8 (₹, Hindi names).
  return `﻿${rows.map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;
}

// "2026-11-01" (IST) → the instant that day starts in India.
export function istDayStart(day: string): Date {
  return new Date(`${day}T00:00:00+05:30`);
}

export interface ReportScope {
  // Set for a teacher: only their own classes (directly or through their batch).
  teacherId: string | null;
  // Admins see students' numbers; teachers never do.
  withPhones: boolean;
  batchId?: string;
  from: string;
  to: string;
}

function range(scope: ReportScope) {
  const start = istDayStart(scope.from);
  const end = new Date(istDayStart(scope.to).getTime() + 24 * 60 * 60 * 1000);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Pick valid dates');
  }
  if (end <= start) throw new AppError(400, 'VALIDATION_ERROR', 'The end date is before the start date');
  if (end.getTime() - start.getTime() > MAX_DAYS * 24 * 60 * 60 * 1000) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Pick at most a year at a time');
  }
  return { start, end };
}

// Classes in the range that have started (or start within 15 minutes), oldest first.
async function reportClasses(db: Db, scope: ReportScope) {
  const { start, end } = range(scope);
  const rows = await db
    .select({ liveClass: liveClasses, batchName: batches.name, teacherName: teachers.fullName })
    .from(liveClasses)
    .leftJoin(batches, eq(liveClasses.batchId, batches.id))
    .leftJoin(teachers, eq(liveClasses.teacherId, teachers.id))
    .where(
      and(
        scope.teacherId ? or(eq(liveClasses.teacherId, scope.teacherId), eq(batches.teacherId, scope.teacherId)) : undefined,
        scope.batchId ? eq(liveClasses.batchId, scope.batchId) : undefined,
        sql`${liveClasses.status} <> 'cancelled'`,
        sql`${liveClasses.startsAt} >= ${start.toISOString()}`,
        sql`${liveClasses.startsAt} < ${end.toISOString()}`,
        sql`${liveClasses.startsAt} <= now() + make_interval(secs => ${MARKING_OPENS_MS / 1000})`,
      ),
    )
    .orderBy(asc(liveClasses.startsAt))
    .limit(MAX_CLASSES + 1);
  if (rows.length > MAX_CLASSES) {
    throw new AppError(400, 'TOO_MANY_CLASSES', `More than ${MAX_CLASSES} classes in this range. Pick a shorter range or one batch.`);
  }
  return rows;
}

const statusLabel = (s: 'present' | 'absent' | null) => (s === 'present' ? 'Present' : s === 'absent' ? 'Absent' : 'Not marked');
const modeLabel = (m: 'online' | 'offline') => (m === 'offline' ? 'Offline' : 'Online');

// One row per student per class.
export async function detailedReport(db: Db, scope: ReportScope): Promise<string> {
  const classes = await reportClasses(db, scope);
  const phones = new Map<string, string | null>();
  const header = ['Date', 'Time (IST)', 'Class', 'Batch', 'Teacher', 'Student', ...(scope.withPhones ? ['Mobile'] : []), 'Attended', 'Attendance', 'Marked by', 'Joined from the app at'];
  const rows: Array<Array<string | number | null>> = [header];
  for (const { liveClass: c, batchName, teacherName } of classes) {
    const roster = await classRoster(db, c);
    if (scope.withPhones) {
      const missing = roster.map((r) => r.userId).filter((id) => !phones.has(id));
      if (missing.length) {
        const found = await db.select({ id: profiles.id, phone: profiles.phone }).from(profiles).where(inArray(profiles.id, missing));
        for (const p of found) phones.set(p.id, p.phone);
      }
    }
    for (const r of roster) {
      rows.push([
        date(c.startsAt),
        time(c.startsAt),
        c.title,
        batchName ?? '',
        teacherName ?? c.instructorName,
        r.fullName ?? 'No name yet',
        ...(scope.withPhones ? [phones.get(r.userId) ?? ''] : []),
        modeLabel(r.mode),
        statusLabel(r.status),
        r.status === null ? '' : r.auto ? 'Joined from the app' : (r.markedByName ?? 'Staff'),
        r.joinedAt ? `${date(r.joinedAt)} ${time(r.joinedAt)}` : '',
      ]);
    }
  }
  return toCsv(rows);
}

// One row per member of a batch, one column per class, then totals.
export async function registerReport(db: Db, scope: ReportScope & { batchId: string }): Promise<string> {
  const classes = (await reportClasses(db, scope)).map((r) => r.liveClass);
  const members = await db
    .select({ userId: profiles.id, fullName: profiles.fullName, phone: profiles.phone, mode: batchMembers.mode })
    .from(batchMembers)
    .innerJoin(profiles, eq(batchMembers.userId, profiles.id))
    .where(eq(batchMembers.batchId, scope.batchId))
    .orderBy(asc(profiles.fullName));
  const ids = classes.map((c) => c.id);
  const marks = ids.length
    ? await db
        .select({ liveClassId: classAttendance.liveClassId, userId: classAttendance.userId, status: classAttendance.status, mode: classAttendance.mode })
        .from(classAttendance)
        .where(inArray(classAttendance.liveClassId, ids))
    : [];
  const held = classes.filter((c) => classHeld(c));

  const header = [
    'Student',
    ...(scope.withPhones ? ['Mobile'] : []),
    'Usually attends',
    ...classes.map((c) => `${date(c.startsAt)} ${time(c.startsAt)}`),
    'Classes held',
    'Present',
    'Absent',
    'Attendance %',
  ];
  const rows: Array<Array<string | number | null>> = [header];
  for (const m of members) {
    const own = new Map(marks.filter((x) => x.userId === m.userId).map((x) => [x.liveClassId, x]));
    const present = held.filter((c) => own.get(c.id)?.status === 'present').length;
    const absent = held.filter((c) => own.get(c.id)?.status === 'absent').length;
    rows.push([
      m.fullName ?? 'No name yet',
      ...(scope.withPhones ? [m.phone ?? ''] : []),
      modeLabel(m.mode),
      ...classes.map((c) => {
        const x = own.get(c.id);
        const mark = x?.status === 'present' ? 'P' : x?.status === 'absent' ? 'A' : '-';
        return (x?.mode ?? m.mode) === 'offline' && x?.status ? `${mark} (offline)` : mark;
      }),
      held.length,
      present,
      absent,
      held.length ? `${Math.round((present / held.length) * 100)}%` : '',
    ]);
  }
  return toCsv(rows);
}

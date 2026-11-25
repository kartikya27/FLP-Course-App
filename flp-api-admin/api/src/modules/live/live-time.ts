import { sql } from 'drizzle-orm';
import { liveClasses, type LiveClass } from '../../db/schema/index.js';

const MINUTE = 60_000;
export const JOIN_OPENS_BEFORE_MIN = 10;
export const MAX_EXTENSION_MIN = 180;

// Students may join from 10 minutes before the start until the end (start + duration + extensions).
export function classWindow(c: Pick<LiveClass, 'startsAt' | 'durationMinutes' | 'extendedMinutes'>) {
  const start = c.startsAt.getTime();
  const end = start + (c.durationMinutes + c.extendedMinutes) * MINUTE;
  return { opens: start - JOIN_OPENS_BEFORE_MIN * MINUTE, start, end };
}

// The stored status, except that a scheduled class is "live" while it is on and "ended" afterwards.
export function effectiveStatus(c: LiveClass, now: number): LiveClass['status'] {
  if (c.status === 'cancelled' || c.status === 'ended') return c.status;
  const w = classWindow(c);
  if (now >= w.end) return 'ended';
  if (now >= w.start) return 'live';
  return 'scheduled';
}

export const endsAtSql = sql`(${liveClasses.startsAt} + make_interval(mins => ${liveClasses.durationMinutes} + ${liveClasses.extendedMinutes}))`;

// Not cancelled or ended, and its end time is still ahead.
export const notOverSql = sql`(${liveClasses.status} in ('scheduled', 'live') and ${endsAtSql} > now())`;

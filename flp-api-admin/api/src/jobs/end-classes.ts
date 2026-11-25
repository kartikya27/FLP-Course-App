import { and, inArray, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { liveClasses } from '../db/schema/index.js';
import { endsAtSql } from '../modules/live/live-time.js';
import type { ZoomApi } from '../modules/zoom/zoom-api.js';

interface Log {
  warn(obj: object, msg: string): void;
}

// Ends every class whose end time has passed (spec: class time is strict). Meetings this app created
// in Zoom (they have a join link) are ended in Zoom too, which removes everyone still in them.
export async function endOverdueClasses(deps: { db: Db; zoom?: ZoomApi; log?: Log }): Promise<number> {
  const ended = await deps.db
    .update(liveClasses)
    .set({ status: 'ended', endedAt: sql`now()`, updatedAt: sql`now()` })
    .where(and(inArray(liveClasses.status, ['scheduled', 'live']), sql`${endsAtSql} <= now()`))
    .returning({ id: liveClasses.id, zoomMeetingId: liveClasses.zoomMeetingId, zoomJoinUrl: liveClasses.zoomJoinUrl });

  for (const c of ended) {
    if (!deps.zoom || !c.zoomMeetingId || !c.zoomJoinUrl) continue;
    try {
      await deps.zoom.endMeeting(c.zoomMeetingId);
    } catch (err) {
      // A meeting nobody started can't be ended; that's fine.
      deps.log?.warn({ err, liveClassId: c.id }, 'Could not end the Zoom meeting');
    }
  }
  return ended.length;
}

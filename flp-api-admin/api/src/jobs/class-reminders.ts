import { and, eq, isNull, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { liveClasses } from '../db/schema/index.js';
import { formatIstTime } from '../lib/ist.js';
import { liveClassParticipantIds } from '../modules/access/access.repo.js';
import type { Notifier } from '../modules/notifications/notifier.js';

// Ten minutes before a class (when joining opens), its students get a reminder. Each class is
// reminded once; a class created less than ten minutes before it starts gets its reminder at once.
export async function remindUpcomingClasses(deps: { db: Db; notifier?: Notifier }): Promise<number> {
  if (!deps.notifier) return 0;
  const due = await deps.db
    .update(liveClasses)
    .set({ reminderSentAt: sql`now()` })
    .where(
      and(
        isNull(liveClasses.reminderSentAt),
        eq(liveClasses.status, 'scheduled'),
        sql`${liveClasses.startsAt} <= now() + interval '10 minutes'`,
        sql`${liveClasses.startsAt} > now() - interval '5 minutes'`,
      ),
    )
    .returning();
  for (const c of due) {
    const students = await liveClassParticipantIds(deps.db, c);
    await deps.notifier.notify(students, {
      kind: 'class_reminder',
      title: 'Class starts soon',
      body: `${c.title} starts at ${formatIstTime(c.startsAt)}. You can join now.`,
      data: { screen: 'LiveClass', liveClassId: c.id },
    });
  }
  return due.length;
}

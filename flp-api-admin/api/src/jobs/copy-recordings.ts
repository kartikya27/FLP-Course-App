import { and, asc, eq, inArray, lt, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { classRecordings, liveClasses } from '../db/schema/index.js';
import type { BunnyStream } from '../modules/bunny/bunny-stream.js';

const MAX_ATTEMPTS = 5;
const BATCH = 5;

interface Log {
  warn(obj: object, msg: string): void;
}

// Moves Zoom recordings into Bunny: pending → copying (Bunny is fetching) → ready (encoded) or failed.
export async function copyRecordings(deps: { db: Db; bunny?: BunnyStream; log?: Log }): Promise<void> {
  const { db, bunny } = deps;
  if (!bunny) return;

  const pending = await db
    .select({ recording: classRecordings, title: liveClasses.title, startsAt: liveClasses.startsAt })
    .from(classRecordings)
    .innerJoin(liveClasses, eq(classRecordings.liveClassId, liveClasses.id))
    .where(and(eq(classRecordings.status, 'pending'), lt(classRecordings.attempts, MAX_ATTEMPTS)))
    .orderBy(asc(classRecordings.createdAt))
    .limit(BATCH);

  for (const { recording, title, startsAt } of pending) {
    try {
      if (!recording.downloadUrl) throw new Error('Zoom gave no download link');
      const day = startsAt.toISOString().slice(0, 10);
      const videoId = await bunny.fetchVideo(recording.downloadUrl, `${title} (${day}) [${recording.id.slice(0, 8)}]`);
      await db
        .update(classRecordings)
        .set({ status: 'copying', bunnyVideoId: videoId, attempts: sql`${classRecordings.attempts} + 1`, error: null, updatedAt: sql`now()` })
        .where(eq(classRecordings.id, recording.id));
    } catch (err) {
      const attempts = recording.attempts + 1;
      deps.log?.warn({ err, recordingId: recording.id, attempts }, 'Could not copy a recording to Bunny');
      await db
        .update(classRecordings)
        .set({
          attempts,
          error: err instanceof Error ? err.message.slice(0, 500) : 'Copy failed',
          status: attempts >= MAX_ATTEMPTS ? 'failed' : 'pending',
          updatedAt: sql`now()`,
        })
        .where(eq(classRecordings.id, recording.id));
    }
  }

  const copying = await db.select().from(classRecordings).where(inArray(classRecordings.status, ['copying'])).limit(20);
  for (const recording of copying) {
    try {
      const status = await bunny.videoStatus(recording.bunnyVideoId!);
      if (status === 'processing') continue;
      await db
        .update(classRecordings)
        .set(
          status === 'finished'
            ? { status: 'ready', downloadUrl: null, updatedAt: sql`now()` }
            : { status: 'failed', error: 'Bunny could not encode the video', updatedAt: sql`now()` },
        )
        .where(eq(classRecordings.id, recording.id));
    } catch (err) {
      deps.log?.warn({ err, recordingId: recording.id }, 'Could not check a recording in Bunny');
    }
  }
}

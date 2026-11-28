import type { FastifyBaseLogger } from 'fastify';
import type { Db } from '../db/client.js';
import type { BunnyStream } from '../modules/bunny/bunny-stream.js';
import type { ZoomApi } from '../modules/zoom/zoom-api.js';
import type { Notifier } from '../modules/notifications/notifier.js';
import { deleteOldLoginCodes } from '../modules/auth/login-codes.js';
import { remindUpcomingClasses } from './class-reminders.js';
import { copyRecordings } from './copy-recordings.js';
import { endOverdueClasses } from './end-classes.js';

const EVERY_MS = 60_000;

// Background work, once a minute: end classes whose time is up, remind students of classes about
// to start, move recordings into Bunny, and clear old login codes.
export function startJobs(deps: {
  db: Db;
  zoom?: ZoomApi;
  bunny?: BunnyStream;
  notifier?: Notifier;
  log: FastifyBaseLogger;
}): () => void {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const ended = await endOverdueClasses(deps);
      if (ended) deps.log.info({ ended }, 'Ended classes whose time was up');
      const reminded = await remindUpcomingClasses(deps);
      if (reminded) deps.log.info({ reminded }, 'Reminded students of classes starting soon');
      await copyRecordings(deps);
      // Once an hour is plenty for clearing used login codes.
      if (new Date().getMinutes() === 0) await deleteOldLoginCodes(deps.db);
    } catch (err) {
      deps.log.error({ err }, 'Background job failed');
    } finally {
      running = false;
    }
  };
  const timer = setInterval(() => void tick(), EVERY_MS);
  timer.unref();
  void tick();
  return () => clearInterval(timer);
}

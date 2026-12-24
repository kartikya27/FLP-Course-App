import { eq } from 'drizzle-orm';
import type { FastifyBaseLogger } from 'fastify';
import type { Db } from '../../db/client.js';
import { teachers, type LiveClass } from '../../db/schema/index.js';
import { AppError } from '../../lib/errors.js';
import type { ZoomApi, ZoomMeeting } from '../zoom/zoom-api.js';

export function requireZoom(zoom: ZoomApi | undefined): ZoomApi {
  if (!zoom) {
    throw new AppError(503, 'ZOOM_NOT_CONFIGURED', 'Zoom is not connected yet. Add the Zoom keys to api/.env, or enter a meeting ID.');
  }
  return zoom;
}

// The teacher's own Zoom user hosts their classes; otherwise the account's default host.
export async function zoomHost(db: Db, zoom: ZoomApi, teacherId: string | null): Promise<string> {
  if (!teacherId) return zoom.defaultHost;
  const [row] = await db.select({ zoomUser: teachers.zoomUser }).from(teachers).where(eq(teachers.id, teacherId));
  return row?.zoomUser || zoom.defaultHost;
}

export async function createClassMeeting(
  db: Db,
  zoom: ZoomApi,
  c: { title: string; description?: string; startsAt: Date; durationMinutes: number; teacherId: string | null },
): Promise<ZoomMeeting> {
  return zoom.createMeeting({
    host: await zoomHost(db, zoom, c.teacherId),
    topic: c.title,
    agenda: c.description || undefined,
    startsAt: c.startsAt,
    durationMinutes: c.durationMinutes,
  });
}

export const meetingColumns = (m: ZoomMeeting) => ({ zoomMeetingId: m.id, zoomPasscode: m.passcode || null, zoomJoinUrl: m.joinUrl });

// Meetings this app created in Zoom carry a join link; a hand-entered meeting ID does not.
export const ownsMeeting = (c: Pick<LiveClass, 'zoomMeetingId' | 'zoomJoinUrl'>) => Boolean(c.zoomMeetingId && c.zoomJoinUrl);

// Cleanup that must not block the admin's action (the class is already cancelled or ended here).
export async function quietly(log: FastifyBaseLogger, what: string, work: () => Promise<void>) {
  try {
    await work();
  } catch (err) {
    log.warn({ err }, what);
  }
}

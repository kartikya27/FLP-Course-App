import { eq, sql } from 'drizzle-orm';
import type { FastifyBaseLogger } from 'fastify';
import { z } from 'zod';
import type { Db } from '../../db/client.js';
import { liveClasses, type LiveClass } from '../../db/schema/index.js';
import { AppError } from '../../lib/errors.js';
import { formatIstDateTime } from '../../lib/ist.js';
import { liveClassParticipantIds } from '../access/access.repo.js';
import { recordAudit } from '../admin/audit.js';
import type { Notifier } from '../notifications/notifier.js';
import type { ZoomApi } from '../zoom/zoom-api.js';
import { ownsMeeting, quietly } from './zoom-meetings.js';

// What the admin and a class's teacher can change on a class.
export const classEditFields = {
  title: z.string().trim().min(3, 'Title must be 3–150 characters').max(150),
  description: z.string().trim().max(5000),
  startsAt: z.coerce.date(),
  durationMinutes: z.number().int().min(15, 'At least 15 minutes').max(600),
};

// A class can be moved or made longer only before it starts, and only to a time still ahead.
export function timeChanges(current: LiveClass, next: { startsAt?: Date; durationMinutes?: number }) {
  const moved = next.startsAt !== undefined && next.startsAt.getTime() !== current.startsAt.getTime();
  const resized = next.durationMinutes !== undefined && next.durationMinutes !== current.durationMinutes;
  if ((moved || resized) && current.status !== 'scheduled') {
    throw new AppError(
      409,
      'CLASS_NOT_EDITABLE',
      current.status === 'cancelled' ? 'This class was cancelled' : "Only a class that hasn't started can change its time",
    );
  }
  if (moved && next.startsAt!.getTime() <= Date.now()) {
    throw new AppError(400, 'VALIDATION_ERROR', 'The new start time must be in the future');
  }
  return { moved, resized };
}

// Keeps a meeting FLP created in Zoom in step with the class's new title, time or length.
export async function syncZoomMeeting(zoomApi: ZoomApi | undefined, current: LiveClass, next: Partial<LiveClass>) {
  if (!zoomApi || !ownsMeeting(current)) return;
  const changes = {
    ...(next.title !== undefined && next.title !== current.title ? { topic: next.title } : {}),
    ...(next.startsAt && next.startsAt.getTime() !== current.startsAt.getTime() ? { startsAt: next.startsAt } : {}),
    ...(next.durationMinutes !== undefined && next.durationMinutes !== current.durationMinutes
      ? { durationMinutes: next.durationMinutes + current.extendedMinutes }
      : {}),
  };
  if (Object.keys(changes).length) await zoomApi.updateMeeting(current.zoomMeetingId!, changes);
}

// The class's students hear about the new time; its reminder goes out again before the new start.
export async function notifyRescheduled(deps: { db: Db; notifier: Notifier }, updated: LiveClass) {
  await deps.notifier.notify(await liveClassParticipantIds(deps.db, updated), {
    kind: 'class_rescheduled',
    title: 'Class time changed',
    body: `${updated.title} is now on ${formatIstDateTime(updated.startsAt)}`,
    data: { screen: 'LiveClass', liveClassId: updated.id },
  });
}

// Cancels a class: its Zoom meeting goes, and students who were expecting it are told.
export async function cancelClass(
  deps: { db: Db; zoomApi?: ZoomApi; notifier: Notifier; log: FastifyBaseLogger },
  current: LiveClass,
  actorId: string,
) {
  const { db, zoomApi, notifier, log } = deps;
  if (current.status === 'ended') throw new AppError(409, 'CLASS_OVER', 'This class has already ended');
  await db.update(liveClasses).set({ status: 'cancelled', updatedAt: sql`now()` }).where(eq(liveClasses.id, current.id));
  if (zoomApi && ownsMeeting(current)) {
    await quietly(log, 'Could not delete the Zoom meeting', () => zoomApi.deleteMeeting(current.zoomMeetingId!));
  }
  await recordAudit(db, { adminId: actorId, action: 'live_class.cancel', entityType: 'live_class', entityId: current.id });
  if (current.status === 'scheduled' || current.status === 'live') {
    await notifier.notify(await liveClassParticipantIds(db, current), {
      kind: 'class_cancelled',
      title: 'Class cancelled',
      body: `${current.title} on ${formatIstDateTime(current.startsAt)} has been cancelled.`,
      data: { screen: 'LiveClass', liveClassId: current.id },
    });
  }
}

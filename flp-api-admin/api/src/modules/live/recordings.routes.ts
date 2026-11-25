import { eq } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Db } from '../../db/client.js';
import { batches, classRecordings, liveClasses, type LiveClass, type Profile } from '../../db/schema/index.js';
import { AppError } from '../../lib/errors.js';
import { hasLiveClassAccess } from '../access/access.repo.js';
import type { PlaybackProvider } from '../learning/playback.js';
import { teacherForProfile } from '../teachers/teachers.repo.js';

// Students with access to a class watch its recordings from FLP's own storage.
// Students with access, the class's own teacher, and admins.
async function canWatch(db: Db, profile: Profile, liveClass: LiveClass): Promise<boolean> {
  if (profile.role !== 'teacher') return hasLiveClassAccess(db, profile, liveClass);
  const teacher = await teacherForProfile(db, profile.id);
  if (!teacher || teacher.status !== 'active') return false;
  if (liveClass.teacherId === teacher.id) return true;
  if (!liveClass.batchId) return false;
  const [batch] = await db.select({ teacherId: batches.teacherId }).from(batches).where(eq(batches.id, liveClass.batchId));
  return batch?.teacherId === teacher.id;
}

export const recordingsRoutes: FastifyPluginAsyncZod<{ db: Db; playback?: PlaybackProvider }> = async (app, { db, playback }) => {
  app.get(
    '/v1/recordings/:id/playback',
    {
      onRequest: app.authenticate,
      schema: {
        params: z.object({ id: z.uuid() }),
        response: { 200: z.object({ url: z.string(), expiresAt: z.date() }) },
      },
    },
    async (request) => {
      const [row] = await db
        .select({ recording: classRecordings, liveClass: liveClasses })
        .from(classRecordings)
        .innerJoin(liveClasses, eq(classRecordings.liveClassId, liveClasses.id))
        .where(eq(classRecordings.id, request.params.id));
      if (!row || row.recording.status !== 'ready') throw new AppError(404, 'RECORDING_NOT_FOUND', 'This recording is not available');
      if (!(await canWatch(db, request.profile, row.liveClass))) {
        throw new AppError(403, 'NO_ACCESS', 'You do not have access to this class');
      }
      if (!playback) throw new AppError(503, 'PLAYBACK_NOT_CONFIGURED', 'Video playback is not set up yet');
      return playback(row.recording.bunnyVideoId);
    },
  );
};

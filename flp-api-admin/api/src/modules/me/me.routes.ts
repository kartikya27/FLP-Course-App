import { and, eq, inArray, or, sql } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Db } from '../../db/client.js';
import {
  batchMembers,
  batchMessages,
  batchReads,
  deviceSessions,
  enrollments,
  lessonProgress,
  notifications,
  orders,
  profiles,
} from '../../db/schema/index.js';
import { AppError } from '../../lib/errors.js';
import type { DeleteAuthUser } from '../auth/demo-auth.js';
import { profileDtoSchema, toProfileDto } from '../profiles/profile.dto.js';
import { updateProfile } from '../profiles/profiles.repo.js';

const nameMessage = 'Full name must be 2–80 characters';

// Unknown keys (role, status, ...) are stripped, so a student cannot promote themselves.
const updateMeBody = z.object({
  fullName: z.string().trim().min(2, nameMessage).max(80, nameMessage).optional(),
  email: z.string().trim().pipe(z.email('Enter a valid email')).nullable().optional(),
});

export const meRoutes: FastifyPluginAsyncZod<{ db: Db; deleteAuthUser?: DeleteAuthUser }> = async (
  app,
  { db, deleteAuthUser },
) => {
  app.get(
    '/v1/me',
    {
      onRequest: app.authenticate,
      config: { allowBlocked: true },
      schema: { response: { 200: profileDtoSchema } },
    },
    async (request) => toProfileDto(request.profile),
  );

  app.patch(
    '/v1/me',
    {
      onRequest: app.authenticate,
      schema: { body: updateMeBody, response: { 200: profileDtoSchema } },
    },
    async (request) => toProfileDto(await updateProfile(db, request.profile.id, request.body)),
  );

  // A student deletes their own account from the app (Google Play requires this). Without
  // payments everything goes. With payments, the orders are kept as financial records under a
  // nameless, blocked profile, and everything else about the student is removed.
  app.delete(
    '/v1/me',
    {
      onRequest: app.authenticate,
      config: { anyDevice: true, rateLimit: { max: 5, timeWindow: '1 minute', keyGenerator: (req) => req.profile?.id ?? req.ip } },
      schema: { response: { 200: z.object({ ok: z.literal(true), keptPaymentRecords: z.boolean() }) } },
    },
    async (request) => {
      const me = request.profile;
      if (me.role !== 'student') {
        throw new AppError(403, 'FORBIDDEN', 'Admin and teacher accounts are removed by an FLP admin.');
      }
      if (!deleteAuthUser) {
        throw new AppError(503, 'ACCOUNTS_NOT_CONFIGURED', 'Accounts cannot be deleted right now. Please contact FLP support.');
      }

      const [settled] = await db
        .select({ n: sql<number>`count(*)::int` })
        .from(orders)
        .where(and(eq(orders.userId, me.id), inArray(orders.status, ['paid', 'refunded'])));
      if (!settled?.n) {
        await deleteAuthUser(me.id);
        request.log.info({ userId: me.id }, 'Student deleted their account');
        return { ok: true as const, keptPaymentRecords: false };
      }

      await db.transaction(async (tx) => {
        await tx.delete(deviceSessions).where(eq(deviceSessions.userId, me.id));
        await tx.delete(notifications).where(eq(notifications.userId, me.id));
        await tx.delete(batchMembers).where(eq(batchMembers.userId, me.id));
        await tx.delete(batchReads).where(eq(batchReads.userId, me.id));
        await tx.delete(batchMessages).where(or(eq(batchMessages.senderId, me.id), eq(batchMessages.recipientId, me.id)));
        await tx.delete(lessonProgress).where(eq(lessonProgress.userId, me.id));
        await tx.delete(enrollments).where(eq(enrollments.userId, me.id));
        await tx.delete(orders).where(and(eq(orders.userId, me.id), inArray(orders.status, ['created', 'failed'])));
        await tx
          .update(profiles)
          .set({ fullName: 'Deleted account', phone: null, email: null, status: 'blocked', updatedAt: sql`now()` })
          .where(eq(profiles.id, me.id));
      });
      // The login stops working and the phone number is free to sign up again.
      await deleteAuthUser(me.id, { soft: true });
      request.log.info({ userId: me.id }, 'Student deleted their account; payment records kept');
      return { ok: true as const, keptPaymentRecords: true };
    },
  );
};

import { and, desc, eq, gt, isNull, or, sql } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Db } from '../../db/client.js';
import { adminAuditLog, batchMembers, enrollments, profiles } from '../../db/schema/index.js';
import { AppError } from '../../lib/errors.js';
import { recordAudit } from '../admin/audit.js';

const audience = z.discriminatedUnion('audience', [
  z.object({ audience: z.literal('all') }),
  z.object({ audience: z.literal('course'), courseId: z.uuid() }),
  z.object({ audience: z.literal('batch'), batchId: z.uuid() }),
  z.object({ audience: z.literal('student'), userId: z.uuid() }),
]);

const message = z.object({
  title: z.string().trim().min(3).max(80),
  body: z.string().trim().min(3).max(500),
});

// Admin: send a notification (shown on the app's notification page, and pushed to phones).
export const adminNotificationsRoutes: FastifyPluginAsyncZod<{ db: Db }> = async (app, { db }) => {
  const admin = { onRequest: [app.authenticate, app.requireAdmin] };

  async function recipients(target: z.infer<typeof audience>): Promise<string[]> {
    const activeStudent = and(eq(profiles.role, 'student'), eq(profiles.status, 'active'));
    const ids = (rows: Array<{ id: string }>) => rows.map((r) => r.id);
    switch (target.audience) {
      case 'all':
        return ids(await db.select({ id: profiles.id }).from(profiles).where(activeStudent));
      case 'course':
        return ids(
          await db
            .selectDistinct({ id: profiles.id })
            .from(enrollments)
            .innerJoin(profiles, eq(profiles.id, enrollments.userId))
            .where(
              and(
                activeStudent,
                eq(enrollments.courseId, target.courseId),
                eq(enrollments.status, 'active'),
                or(isNull(enrollments.expiresAt), gt(enrollments.expiresAt, sql`now()`)),
              ),
            ),
        );
      case 'batch':
        return ids(
          await db
            .select({ id: profiles.id })
            .from(batchMembers)
            .innerJoin(profiles, eq(profiles.id, batchMembers.userId))
            .where(and(activeStudent, eq(batchMembers.batchId, target.batchId))),
        );
      case 'student':
        return ids(await db.select({ id: profiles.id }).from(profiles).where(and(activeStudent, eq(profiles.id, target.userId))));
    }
  }

  app.post(
    '/v1/admin/notifications',
    {
      ...admin,
      schema: {
        body: z.intersection(audience, message),
        response: { 201: z.object({ recipients: z.number().int() }) },
      },
    },
    async (request, reply) => {
      const { title, body } = request.body;
      const userIds = await recipients(request.body);
      if (userIds.length === 0) throw new AppError(400, 'NO_RECIPIENTS', 'No students match. Nobody would get this.');
      await app.notifier.notify(userIds, { kind: 'announcement', title, body, sentBy: request.profile.id });
      await recordAudit(db, {
        adminId: request.profile.id,
        action: 'notification.send',
        entityType: 'notification',
        details: { ...request.body, recipients: userIds.length },
      });
      return reply.code(201).send({ recipients: userIds.length });
    },
  );

  app.get(
    '/v1/admin/notifications',
    {
      ...admin,
      schema: {
        response: {
          200: z.array(
            z.object({
              id: z.uuid(),
              title: z.string(),
              body: z.string(),
              audience: z.string(),
              recipients: z.number().int(),
              sentAt: z.date(),
            }),
          ),
        },
      },
    },
    async () => {
      const rows = await db
        .select()
        .from(adminAuditLog)
        .where(eq(adminAuditLog.action, 'notification.send'))
        .orderBy(desc(adminAuditLog.createdAt))
        .limit(50);
      return rows.map((r) => {
        const d = (r.details ?? {}) as { title?: string; body?: string; audience?: string; recipients?: number };
        return {
          id: r.id,
          title: d.title ?? '',
          body: d.body ?? '',
          audience: d.audience ?? 'all',
          recipients: d.recipients ?? 0,
          sentAt: r.createdAt,
        };
      });
    },
  );
};

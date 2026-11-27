import { and, desc, eq, inArray, isNull, lt, sql } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Db } from '../../db/client.js';
import { notifications } from '../../db/schema/index.js';

const notificationSchema = z.object({
  id: z.uuid(),
  kind: z.string(),
  title: z.string(),
  body: z.string(),
  data: z.record(z.string(), z.string()),
  isRead: z.boolean(),
  createdAt: z.date(),
});

// The app's notification page.
export const notificationsRoutes: FastifyPluginAsyncZod<{ db: Db }> = async (app, { db }) => {
  app.get(
    '/v1/notifications',
    {
      onRequest: app.authenticate,
      schema: {
        querystring: z.object({ before: z.coerce.date().optional() }),
        response: { 200: z.array(notificationSchema) },
      },
    },
    async (request) => {
      const rows = await db
        .select()
        .from(notifications)
        .where(
          and(
            eq(notifications.userId, request.profile.id),
            request.query.before ? lt(notifications.createdAt, request.query.before) : undefined,
          ),
        )
        .orderBy(desc(notifications.createdAt))
        .limit(50);
      return rows.map((n) => ({
        id: n.id,
        kind: n.kind,
        title: n.title,
        body: n.body,
        data: n.data,
        isRead: Boolean(n.readAt),
        createdAt: n.createdAt,
      }));
    },
  );

  app.get(
    '/v1/notifications/unread-count',
    { onRequest: app.authenticate, schema: { response: { 200: z.object({ count: z.number().int() }) } } },
    async (request) => {
      const [row] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(notifications)
        .where(and(eq(notifications.userId, request.profile.id), isNull(notifications.readAt)));
      return { count: row?.count ?? 0 };
    },
  );

  app.post(
    '/v1/notifications/read',
    {
      onRequest: app.authenticate,
      schema: {
        // Without ids, everything is marked read.
        body: z.object({ ids: z.array(z.uuid()).max(100).optional() }),
        response: { 204: z.null() },
      },
    },
    async (request, reply) => {
      const { ids } = request.body;
      await db
        .update(notifications)
        .set({ readAt: new Date() })
        .where(
          and(
            eq(notifications.userId, request.profile.id),
            isNull(notifications.readAt),
            ids ? inArray(notifications.id, ids) : undefined,
          ),
        );
      return reply.code(204).send(null);
    },
  );
};

import { and, eq } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Db } from '../../db/client.js';
import { deviceSessions } from '../../db/schema/index.js';
import { DEVICE_SESSION_HEADER, sessionReplaced, startDeviceSession } from './device-sessions.js';

const pushToken = z.string().min(10).max(4096);

// The phone the app runs on. Signing in registers it; a student's other phones are signed out.
export const sessionsRoutes: FastifyPluginAsyncZod<{ db: Db }> = async (app, { db }) => {
  app.post(
    '/v1/me/device-session',
    {
      onRequest: app.authenticate,
      config: { anyDevice: true },
      schema: {
        body: z.object({
          deviceId: z.string().min(8).max(100),
          deviceName: z.string().max(120).optional(),
          platform: z.enum(['android', 'ios']).optional(),
          pushToken: pushToken.optional(),
        }),
        response: { 200: z.object({ sessionId: z.uuid(), userId: z.uuid() }) },
      },
    },
    async (request) => {
      const { sessionId, replacedPushTokens } = await startDeviceSession(db, {
        userId: request.profile.id,
        singleDevice: request.profile.role === 'student',
        ...request.body,
      });
      // Tell the replaced phone right away; it would also find out on its next request.
      await app.notifier.signOut(replacedPushTokens);
      return { sessionId, userId: request.profile.id };
    },
  );

  const currentSession = (header: unknown) => (typeof header === 'string' ? header : '');

  app.put(
    '/v1/me/device-session/push-token',
    {
      onRequest: app.authenticate,
      schema: { body: z.object({ pushToken: pushToken.nullable() }), response: { 204: z.null() } },
    },
    async (request, reply) => {
      const id = currentSession(request.headers[DEVICE_SESSION_HEADER]);
      if (!id) throw sessionReplaced();
      if (request.body.pushToken) {
        // A token belongs to one phone and one account.
        await db.update(deviceSessions).set({ pushToken: null }).where(eq(deviceSessions.pushToken, request.body.pushToken));
      }
      await db
        .update(deviceSessions)
        .set({ pushToken: request.body.pushToken, lastSeenAt: new Date() })
        .where(and(eq(deviceSessions.id, id), eq(deviceSessions.userId, request.profile.id)));
      return reply.code(204).send(null);
    },
  );

  // Signing out: this phone stops getting notifications.
  app.delete(
    '/v1/me/device-session',
    { onRequest: app.authenticate, config: { anyDevice: true }, schema: { response: { 204: z.null() } } },
    async (request, reply) => {
      const id = currentSession(request.headers[DEVICE_SESSION_HEADER]);
      if (id && /^[0-9a-f-]{36}$/i.test(id)) {
        await db
          .update(deviceSessions)
          .set({ revokedAt: new Date(), pushToken: null })
          .where(and(eq(deviceSessions.id, id), eq(deviceSessions.userId, request.profile.id)));
      }
      return reply.code(204).send(null);
    },
  );
};

import { and, inArray, isNotNull, isNull } from 'drizzle-orm';
import type { FastifyBaseLogger } from 'fastify';
import type { Db } from '../../db/client.js';
import { deviceSessions, notifications } from '../../db/schema/index.js';
import type { PushSender } from './push.js';

export interface NotificationInput {
  kind: string;
  title: string;
  body: string;
  // Where tapping it goes in the app.
  data?: Record<string, string>;
  sentBy?: string | null;
}

export interface Notifier {
  // Saves the notification for each user (their notification page) and pushes it to their phones.
  // Never throws: a notification must not break what triggered it.
  notify(userIds: string[], input: NotificationInput): Promise<void>;
  // Tells phones to sign out now (their session was replaced). Data-only, nothing is shown.
  signOut(pushTokens: string[]): Promise<void>;
}

export function createNotifier(deps: { db: Db; push?: PushSender; log: FastifyBaseLogger }): Notifier {
  const { db, push, log } = deps;

  async function clearInvalid(tokens: string[]) {
    if (tokens.length === 0) return;
    await db.update(deviceSessions).set({ pushToken: null }).where(inArray(deviceSessions.pushToken, tokens));
  }

  return {
    async notify(userIds, input) {
      const users = [...new Set(userIds)];
      if (users.length === 0) return;
      try {
        const data = input.data ?? {};
        const rows = await db
          .insert(notifications)
          .values(
            users.map((userId) => ({
              userId,
              kind: input.kind,
              title: input.title,
              body: input.body,
              data,
              sentBy: input.sentBy ?? null,
            })),
          )
          .returning({ id: notifications.id, userId: notifications.userId });
        if (!push) return;

        const phones = await db
          .select({ userId: deviceSessions.userId, token: deviceSessions.pushToken })
          .from(deviceSessions)
          .where(
            and(inArray(deviceSessions.userId, users), isNull(deviceSessions.revokedAt), isNotNull(deviceSessions.pushToken)),
          );
        const idFor = new Map(rows.map((r) => [r.userId, r.id]));
        const { invalidTokens } = await push(
          phones.map((p) => ({
            token: p.token!,
            title: input.title,
            body: input.body,
            data: { ...data, kind: input.kind, notificationId: idFor.get(p.userId) ?? '' },
          })),
        );
        await clearInvalid(invalidTokens);
      } catch (err) {
        log.error({ err, kind: input.kind }, 'Could not send a notification');
      }
    },
    async signOut(pushTokens) {
      if (!push || pushTokens.length === 0) return;
      try {
        const { invalidTokens } = await push(pushTokens.map((token) => ({ token, data: { kind: 'session_replaced' } })));
        await clearInvalid(invalidTokens);
      } catch (err) {
        log.error({ err }, 'Could not tell a replaced phone to sign out');
      }
    },
  };
}

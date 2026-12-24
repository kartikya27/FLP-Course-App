import { and, eq, isNull, ne } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { deviceSessions } from '../../db/schema/index.js';
import { AppError } from '../../lib/errors.js';

// The app sends its device session id with every request.
export const DEVICE_SESSION_HEADER = 'x-device-session';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const sessionReplaced = () =>
  new AppError(
    401,
    'SESSION_REPLACED',
    'You were signed out because your account was signed in on another phone.',
  );

// A student with a current phone may only use the API from that phone. (Before the app has
// registered a phone there is nothing to compare, so the request goes through.)
export async function checkDeviceSession(db: Db, userId: string, sessionId: string | undefined): Promise<void> {
  const [current] = await db
    .select({ id: deviceSessions.id })
    .from(deviceSessions)
    .where(and(eq(deviceSessions.userId, userId), isNull(deviceSessions.revokedAt)))
    .limit(1);
  if (!current) return;
  if (!sessionId || !UUID.test(sessionId) || sessionId !== current.id) throw sessionReplaced();
}

// Makes this phone the user's current one. For a student every other phone is signed out; the
// push tokens of those phones are returned so they can be told at once.
export async function startDeviceSession(
  db: Db,
  input: {
    userId: string;
    singleDevice: boolean;
    deviceId: string;
    deviceName?: string | null;
    platform?: string | null;
    pushToken?: string | null;
  },
): Promise<{ sessionId: string; replacedPushTokens: string[] }> {
  return db.transaction(async (tx) => {
    const now = new Date();
    const [session] = await tx
      .insert(deviceSessions)
      .values({
        userId: input.userId,
        deviceId: input.deviceId,
        deviceName: input.deviceName ?? null,
        platform: input.platform ?? null,
        pushToken: input.pushToken ?? null,
      })
      .onConflictDoUpdate({
        target: [deviceSessions.userId, deviceSessions.deviceId],
        set: {
          deviceName: input.deviceName ?? null,
          platform: input.platform ?? null,
          ...(input.pushToken ? { pushToken: input.pushToken } : {}),
          createdAt: now,
          lastSeenAt: now,
          revokedAt: null,
        },
      })
      .returning();

    // One phone shares its push token with nobody else.
    if (input.pushToken) {
      await tx
        .update(deviceSessions)
        .set({ pushToken: null })
        .where(and(eq(deviceSessions.pushToken, input.pushToken), ne(deviceSessions.id, session!.id)));
    }
    if (!input.singleDevice) return { sessionId: session!.id, replacedPushTokens: [] };

    const replaced = await tx
      .update(deviceSessions)
      .set({ revokedAt: now })
      .where(
        and(eq(deviceSessions.userId, input.userId), isNull(deviceSessions.revokedAt), ne(deviceSessions.id, session!.id)),
      )
      .returning({ pushToken: deviceSessions.pushToken });
    return {
      sessionId: session!.id,
      replacedPushTokens: replaced.map((r) => r.pushToken).filter((t): t is string => Boolean(t)),
    };
  });
}

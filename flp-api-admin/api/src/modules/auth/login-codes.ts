import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { and, desc, eq, gt, isNull, lt, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { loginCodes } from '../../db/schema/index.js';
import { AppError } from '../../lib/errors.js';

// One-time login codes that the API sends itself (WhatsApp, SMS or email).
export const CODE_TTL_SECONDS = 10 * 60;
export const RESEND_SECONDS = 30;
const MAX_CODES_PER_HOUR = 5;
export const MAX_ATTEMPTS = 5;

type Purpose = (typeof loginCodes.$inferSelect)['purpose'];

export function newLoginCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, '0');
}

// Keyed hash, so a leaked table doesn't give away live codes.
function hashCode(secret: string, purpose: Purpose, target: string, code: string): string {
  return createHmac('sha256', secret).update(`${purpose}:${target}:${code}`).digest('hex');
}

// Why a new code can't be sent yet, or null. A person gets a new code at most every 30 seconds
// and five an hour.
export async function codeRefusal(db: Db, purpose: Purpose, target: string): Promise<AppError | null> {
  const recent = await db
    .select({ createdAt: loginCodes.createdAt })
    .from(loginCodes)
    .where(and(eq(loginCodes.purpose, purpose), eq(loginCodes.target, target), gt(loginCodes.createdAt, sql`now() - interval '1 hour'`)))
    .orderBy(desc(loginCodes.createdAt));
  const last = recent[0];
  if (last) {
    const wait = Math.ceil(RESEND_SECONDS - (Date.now() - last.createdAt.getTime()) / 1000);
    if (wait > 0) return new AppError(429, 'CODE_COOLDOWN', `Please wait ${wait} seconds before asking for a new code.`);
  }
  if (recent.length >= MAX_CODES_PER_HOUR) {
    return new AppError(429, 'CODE_LIMIT', 'Too many codes asked for. Please try again in an hour.');
  }
  return null;
}

// Codes sent to anyone in the last hour, for the overall cap.
export async function codesSentLastHour(db: Db, purpose: Purpose): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(loginCodes)
    .where(and(eq(loginCodes.purpose, purpose), gt(loginCodes.createdAt, sql`now() - interval '1 hour'`)));
  return row?.n ?? 0;
}

// Stores a new code for the person; their older codes stop working. Returns its id.
export async function saveLoginCode(
  db: Db,
  secret: string,
  input: { purpose: Purpose; target: string; channel: string; code: string },
): Promise<string> {
  return db.transaction(async (tx) => {
    await tx
      .update(loginCodes)
      .set({ consumedAt: sql`now()` })
      .where(and(eq(loginCodes.purpose, input.purpose), eq(loginCodes.target, input.target), isNull(loginCodes.consumedAt)));
    const [row] = await tx
      .insert(loginCodes)
      .values({
        purpose: input.purpose,
        target: input.target,
        channel: input.channel,
        codeHash: hashCode(secret, input.purpose, input.target, input.code),
        expiresAt: sql`now() + make_interval(secs => ${CODE_TTL_SECONDS})`,
      })
      .returning({ id: loginCodes.id });
    return row!.id;
  });
}

// Removes a code that never reached the person (every provider failed).
export async function dropLoginCode(db: Db, id: string): Promise<void> {
  await db.delete(loginCodes).where(eq(loginCodes.id, id));
}

// ok: the code was right and is used up now. wrong: try again. none: no live code (expired,
// replaced or never sent). locked: too many wrong tries for this code.
export type CodeCheck = 'ok' | 'wrong' | 'none' | 'locked';

export async function useLoginCode(
  db: Db,
  secret: string,
  input: { purpose: Purpose; target: string; code: string },
): Promise<CodeCheck> {
  const [latest] = await db
    .select()
    .from(loginCodes)
    .where(
      and(
        eq(loginCodes.purpose, input.purpose),
        eq(loginCodes.target, input.target),
        isNull(loginCodes.consumedAt),
        gt(loginCodes.expiresAt, sql`now()`),
      ),
    )
    .orderBy(desc(loginCodes.createdAt))
    .limit(1);
  if (!latest) return 'none';

  // Count the try before comparing, so parallel guesses can't get past the limit.
  const [counted] = await db
    .update(loginCodes)
    .set({ attempts: sql`${loginCodes.attempts} + 1` })
    .where(and(eq(loginCodes.id, latest.id), lt(loginCodes.attempts, MAX_ATTEMPTS), isNull(loginCodes.consumedAt)))
    .returning({ attempts: loginCodes.attempts });
  if (!counted) return 'locked';

  const given = Buffer.from(hashCode(secret, input.purpose, input.target, input.code.trim()));
  const stored = Buffer.from(latest.codeHash);
  if (given.length !== stored.length || !timingSafeEqual(given, stored)) {
    return counted.attempts >= MAX_ATTEMPTS ? 'locked' : 'wrong';
  }

  const [used] = await db
    .update(loginCodes)
    .set({ consumedAt: sql`now()` })
    .where(and(eq(loginCodes.id, latest.id), isNull(loginCodes.consumedAt)))
    .returning({ id: loginCodes.id });
  return used ? 'ok' : 'none';
}

// The app's message for a code that didn't work.
export function codeError(check: Exclude<CodeCheck, 'ok'>): AppError {
  if (check === 'locked') return new AppError(429, 'TOO_MANY_TRIES', 'Too many wrong tries. Please ask for a new code.');
  if (check === 'none') return new AppError(401, 'INVALID_OTP', 'This code has expired. Please ask for a new one.');
  return new AppError(401, 'INVALID_OTP', 'Wrong code. Please try again.');
}

// Old codes are only useful for the rate limits above, which look back one hour.
export async function deleteOldLoginCodes(db: Db): Promise<number> {
  const removed = await db
    .delete(loginCodes)
    .where(lt(loginCodes.createdAt, sql`now() - interval '1 day'`))
    .returning({ id: loginCodes.id });
  return removed.length;
}

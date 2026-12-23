import { randomUUID, timingSafeEqual } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { sql } from 'drizzle-orm';
import { decodeJwt, jwtVerify, SignJWT } from 'jose';
import type { Db } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import type { TokenClaims, TokenVerifier } from '../../lib/token-verifier.js';

// The API issues its own access tokens for two kinds of login:
// - demo logins (spec FR-A8, issuer "flp-demo"): accepted only while a demo login is enabled,
//   which loadEnv refuses on production;
// - codes the API sent itself by WhatsApp, SMS or email (issuer "flp"), signed with
//   AUTH_TOKEN_SECRET and accepted on production too.
export const DEMO_ISSUER = 'flp-demo';
export const API_ISSUER = 'flp';
const AUDIENCE = 'authenticated';
export const DEMO_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60;
// Students stay signed in on their one phone; staff log in again every week.
export const STUDENT_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60;
export const STAFF_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60;

export interface SignedTokens {
  // Lifetime of a token when issueToken isn't given one.
  ttlSeconds: number;
  issueToken(user: { id: string; phone: string | null }, ttlSeconds?: number): Promise<string>;
  verifyToken: TokenVerifier;
}
export type DemoAuth = SignedTokens;

const unauthenticated = () => new AppError(401, 'UNAUTHENTICATED', 'Please log in again');

// Constant-time comparison for demo codes and passwords.
export function secretsMatch(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function createSignedTokens(opts: { secret: string; issuer: string; ttlSeconds: number }): SignedTokens {
  const key = new TextEncoder().encode(opts.secret);

  return {
    ttlSeconds: opts.ttlSeconds,
    issueToken: (user, ttlSeconds = opts.ttlSeconds) =>
      new SignJWT({ phone: user.phone ?? '', role: 'authenticated' })
        .setProtectedHeader({ alg: 'HS256' })
        .setSubject(user.id)
        .setIssuer(opts.issuer)
        .setAudience(AUDIENCE)
        .setIssuedAt()
        .setExpirationTime(`${ttlSeconds}s`)
        .sign(key),
    async verifyToken(token) {
      try {
        const { payload } = await jwtVerify(token, key, { issuer: opts.issuer, audience: AUDIENCE });
        if (!payload.sub) throw new Error('Token has no subject');
        const phone = typeof payload.phone === 'string' && payload.phone ? payload.phone : null;
        return { sub: payload.sub, phone, email: null } satisfies TokenClaims;
      } catch {
        throw unauthenticated();
      }
    },
  };
}

export function createDemoAuth(opts: { secret: string }): DemoAuth {
  return createSignedTokens({ secret: opts.secret, issuer: DEMO_ISSUER, ttlSeconds: DEMO_TOKEN_TTL_SECONDS });
}

export function createApiAuth(opts: { secret: string }): SignedTokens {
  return createSignedTokens({ secret: opts.secret, issuer: API_ISSUER, ttlSeconds: STUDENT_TOKEN_TTL_SECONDS });
}

// Sends demo tokens to the demo verifier (only while a demo login is on), the API's own tokens to
// the API verifier (only when AUTH_TOKEN_SECRET is set) and everything else to Supabase.
export function createCompositeVerifier(opts: {
  supabase: TokenVerifier;
  demo?: DemoAuth;
  api?: SignedTokens;
}): TokenVerifier {
  return async (token) => {
    let issuer: unknown;
    try {
      issuer = decodeJwt(token).iss;
    } catch {
      throw unauthenticated();
    }
    if (opts.demo && issuer === DEMO_ISSUER) return opts.demo.verifyToken(token);
    if (opts.api && issuer === API_ISSUER) return opts.api.verifyToken(token);
    return opts.supabase(token);
  };
}

// Creates an auth user for a student (by phone) or an admin (by email), and returns its id.
export type ProvisionAuthUser = (identity: { phone?: string; email?: string }) => Promise<string>;

// Local development without Supabase: auth.users is the stand-in table with only an id.
export function createLocalAuthUserProvisioner(db: Db): ProvisionAuthUser {
  return async () => {
    const rows = await db.execute<{ id: string }>(
      sql`insert into auth.users (id) values (gen_random_uuid()) returning id`,
    );
    const id = rows[0]?.id;
    if (!id) throw new Error('Could not create the local auth user');
    return id;
  };
}

// A real Supabase project: creates a confirmed user with the service role. Phone users log in with
// OTP; email users get a random password until they reset it.
// findExisting: the login that already holds this phone or email (one left from an earlier
// sign-up whose profile is gone), reused so the person can still get in.
export function createSupabaseAuthUserProvisioner(
  supabase: SupabaseClient,
  findExisting?: (identity: { phone?: string; email?: string }) => Promise<string | null>,
): ProvisionAuthUser {
  return async ({ phone, email }) => {
    const { data, error } = await supabase.auth.admin.createUser(
      phone
        ? { phone: phone.replace(/^\+/, ''), phone_confirm: true }
        : { email, email_confirm: true, password: randomUUID() },
    );
    if (data?.user && !error) return data.user.id;
    const existing = await findExisting?.({ phone, email });
    if (existing) return existing;
    throw new AppError(502, 'UPSTREAM_ERROR', 'Could not create the account. Please try again.');
  };
}

// The Supabase login (auth.users) that has this phone or email, if any.
export function authUserLookup(db: Db) {
  return async ({ phone, email }: { phone?: string; email?: string }): Promise<string | null> => {
    const rows = phone
      ? await db.execute<{ id: string }>(sql`select id from auth.users where phone = ${phone.replace(/^\+/, '')} limit 1`)
      : email
        ? await db.execute<{ id: string }>(sql`select id from auth.users where lower(email) = ${email.toLowerCase()} limit 1`)
        : [];
    return rows[0]?.id ?? null;
  };
}

// Sets the password a staff member logs in with, after they proved the email is theirs.
export type SetStaffPassword = (id: string, input: { email: string; password: string }) => Promise<void>;

export function createSupabaseStaffPasswordSetter(supabase: SupabaseClient): SetStaffPassword {
  return async (id, { email, password }) => {
    // The email goes along because Supabase logs in by its own copy, which can differ from the
    // one in the admin panel (e.g. after the admin changed a teacher's email).
    const { error } = await supabase.auth.admin.updateUserById(id, { email, email_confirm: true, password });
    if (!error) return;
    if (error.code === 'weak_password') {
      throw new AppError(400, 'WEAK_PASSWORD', 'That password is too easy to guess. Ask for a new code and choose a stronger one.');
    }
    throw new AppError(502, 'UPSTREAM_ERROR', 'Could not change the password. Please ask for a new code and try again.');
  };
}

// Removes a login (and, through the foreign key, the person's profile and everything that cascades).
// soft: the login stops working and its phone and email are freed, but the row stays, so the
// profile and its payment records are kept (Supabase obfuscates the phone and email).
export type DeleteAuthUser = (id: string, opts?: { soft?: boolean }) => Promise<void>;

export function createLocalAuthUserRemover(db: Db): DeleteAuthUser {
  return async (id, opts) => {
    // The local stand-in table holds only the id, so a soft delete has nothing to clear.
    if (opts?.soft) return;
    await db.execute(sql`delete from auth.users where id = ${id}`);
  };
}

export function createSupabaseAuthUserRemover(supabase: SupabaseClient): DeleteAuthUser {
  return async (id, opts) => {
    const { error } = await supabase.auth.admin.deleteUser(id, Boolean(opts?.soft));
    if (error && error.status !== 404) {
      throw new AppError(502, 'UPSTREAM_ERROR', 'Could not remove the login. Please try again.');
    }
  };
}

import { randomUUID, timingSafeEqual } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { sql } from 'drizzle-orm';
import { decodeJwt, jwtVerify, SignJWT } from 'jose';
import type { Db } from '../../db/client.js';
import { AppError } from '../../lib/errors.js';
import type { TokenClaims, TokenVerifier } from '../../lib/token-verifier.js';

// Demo OTP (spec FR-A8): the API issues its own access tokens for demo logins. They are accepted
// only while demo OTP is enabled, which loadEnv refuses on production.
export const DEMO_ISSUER = 'flp-demo';
const AUDIENCE = 'authenticated';
export const DEMO_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60;

export interface DemoAuth {
  issueToken(user: { id: string; phone: string | null }): Promise<string>;
  verifyToken: TokenVerifier;
}

const unauthenticated = () => new AppError(401, 'UNAUTHENTICATED', 'Please log in again');

// Constant-time comparison for demo codes and passwords.
export function secretsMatch(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function createDemoAuth(opts: { secret: string }): DemoAuth {
  const key = new TextEncoder().encode(opts.secret);

  return {
    issueToken: (user) =>
      new SignJWT({ phone: user.phone ?? '', role: 'authenticated' })
        .setProtectedHeader({ alg: 'HS256' })
        .setSubject(user.id)
        .setIssuer(DEMO_ISSUER)
        .setAudience(AUDIENCE)
        .setIssuedAt()
        .setExpirationTime(`${DEMO_TOKEN_TTL_SECONDS}s`)
        .sign(key),
    async verifyToken(token) {
      try {
        const { payload } = await jwtVerify(token, key, { issuer: DEMO_ISSUER, audience: AUDIENCE });
        if (!payload.sub) throw new Error('Token has no subject');
        const phone = typeof payload.phone === 'string' && payload.phone ? payload.phone : null;
        return { sub: payload.sub, phone, email: null } satisfies TokenClaims;
      } catch {
        throw unauthenticated();
      }
    },
  };
}

// Sends demo tokens to the demo verifier (only when demo OTP is on) and everything else to Supabase.
export function createCompositeVerifier(opts: {
  supabase: TokenVerifier;
  demo?: DemoAuth;
}): TokenVerifier {
  return async (token) => {
    let issuer: unknown;
    try {
      issuer = decodeJwt(token).iss;
    } catch {
      throw unauthenticated();
    }
    if (opts.demo && issuer === DEMO_ISSUER) return opts.demo.verifyToken(token);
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
export function createSupabaseAuthUserProvisioner(supabase: SupabaseClient): ProvisionAuthUser {
  return async ({ phone, email }) => {
    const { data, error } = await supabase.auth.admin.createUser(
      phone
        ? { phone: phone.replace(/^\+/, ''), phone_confirm: true }
        : { email, email_confirm: true, password: randomUUID() },
    );
    if (error || !data.user) {
      throw new AppError(502, 'UPSTREAM_ERROR', 'Could not create the account. Please try again.');
    }
    return data.user.id;
  };
}

// Removes a login (and, through the foreign key, the person's profile and everything that cascades).
export type DeleteAuthUser = (id: string) => Promise<void>;

export function createLocalAuthUserRemover(db: Db): DeleteAuthUser {
  return async (id) => {
    await db.execute(sql`delete from auth.users where id = ${id}`);
  };
}

export function createSupabaseAuthUserRemover(supabase: SupabaseClient): DeleteAuthUser {
  return async (id) => {
    const { error } = await supabase.auth.admin.deleteUser(id);
    if (error && error.status !== 404) {
      throw new AppError(502, 'UPSTREAM_ERROR', 'Could not remove the login. Please try again.');
    }
  };
}

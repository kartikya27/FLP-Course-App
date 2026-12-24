import type { onRequestAsyncHookHandler } from 'fastify';
import fp from 'fastify-plugin';
import type { Db } from '../db/client.js';
import type { Profile, Teacher } from '../db/schema/index.js';
import { AppError } from '../lib/errors.js';
import type { TokenVerifier } from '../lib/token-verifier.js';
import { ensureProfile } from '../modules/profiles/profiles.repo.js';
import { checkDeviceSession, DEVICE_SESSION_HEADER } from '../modules/sessions/device-sessions.js';
import { teacherForProfile } from '../modules/teachers/teachers.repo.js';

declare module 'fastify' {
  interface FastifyRequest {
    profile: Profile;
    // Set by requireStaff for a teacher; null for an admin.
    teacher: Teacher | null;
  }
  interface FastifyInstance {
    // Run as onRequest hooks so auth errors come before body validation errors.
    authenticate: onRequestAsyncHookHandler;
    requireAdmin: onRequestAsyncHookHandler;
    // An admin, or an active teacher (request.teacher is then set).
    requireStaff: onRequestAsyncHookHandler;
  }
  interface FastifyContextConfig {
    // Lets a blocked user through (GET /v1/me, so the app can show the blocked screen).
    allowBlocked?: boolean;
    // Lets a student through without a current device session (registering the phone).
    anyDevice?: boolean;
  }
}

const unauthenticated = () => new AppError(401, 'UNAUTHENTICATED', 'Please log in again');

// Postgres foreign_key_violation: the token is valid but its auth.users row is gone.
function isForeignKeyViolation(err: unknown): boolean {
  const code = (e: unknown) => (e as { code?: unknown } | null)?.code;
  return code(err) === '23503' || code((err as { cause?: unknown } | null)?.cause) === '23503';
}

export const authPlugin = fp<{ db: Db; verifyToken: TokenVerifier }>(
  async (app, { db, verifyToken }) => {
    app.decorateRequest('profile', null as unknown as Profile);
    app.decorateRequest('teacher', null);

    app.decorate('authenticate', async (request) => {
      const header = request.headers.authorization;
      const token = header?.startsWith('Bearer ') ? header.slice('Bearer '.length).trim() : '';
      if (!token) throw unauthenticated();

      const claims = await verifyToken(token);
      let profile: Profile;
      try {
        profile = await ensureProfile(db, { id: claims.sub, phone: claims.phone, email: claims.email });
      } catch (err) {
        if (isForeignKeyViolation(err)) throw unauthenticated();
        throw err;
      }

      if (profile.status === 'blocked' && !request.routeOptions.config.allowBlocked) {
        throw new AppError(403, 'ACCOUNT_BLOCKED', 'Your account is blocked. Please contact support.');
      }
      // A student is signed in on one phone at a time: a request from a replaced phone is refused.
      if (profile.role === 'student' && !request.routeOptions.config.anyDevice) {
        const header = request.headers[DEVICE_SESSION_HEADER];
        await checkDeviceSession(db, profile.id, typeof header === 'string' ? header : undefined);
      }
      request.profile = profile;
    });

    app.decorate('requireAdmin', async (request) => {
      if (request.profile?.role !== 'admin') {
        throw new AppError(403, 'FORBIDDEN', 'You do not have access to this.');
      }
    });

    app.decorate('requireStaff', async (request) => {
      const role = request.profile?.role;
      if (role === 'admin') {
        request.teacher = null;
        return;
      }
      if (role === 'teacher') {
        const teacher = await teacherForProfile(db, request.profile.id);
        if (teacher?.status === 'active') {
          request.teacher = teacher;
          return;
        }
      }
      throw new AppError(403, 'FORBIDDEN', 'You do not have access to this.');
    });
  },
  { name: 'auth' },
);

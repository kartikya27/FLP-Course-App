import { eq, sql } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Db } from '../../db/client.js';
import { profiles, teachers, type Profile } from '../../db/schema/index.js';
import { AppError } from '../../lib/errors.js';
import { normalizeIndianPhone } from '../../lib/phone.js';
import { profileDtoSchema, toProfileDto } from '../profiles/profile.dto.js';
import { ensureProfile, setProfileRole, updateProfile } from '../profiles/profiles.repo.js';
import { ensureTeacherLogin } from '../teachers/teachers.repo.js';
import {
  DEMO_TOKEN_TTL_SECONDS,
  secretsMatch,
  type DemoAuth,
  type ProvisionAuthUser,
} from './demo-auth.js';

// Demo logins for local and demo servers (spec FR-A8); loadEnv refuses them on production.
export interface DemoLogin {
  auth: DemoAuth;
  otpCode?: string;
  admin?: { email: string; password: string };
  // Shared password for every active teacher with an email.
  teacherPassword?: string;
}

const tokenResponse = z.object({
  accessToken: z.string(),
  tokenType: z.literal('bearer'),
  expiresIn: z.number(),
  profile: profileDtoSchema,
});

export const authRoutes: FastifyPluginAsyncZod<{
  db: Db;
  demo?: DemoLogin;
  provisionAuthUser?: ProvisionAuthUser;
}> = async (app, { db, demo, provisionAuthUser }) => {
  async function issue(profile: Profile) {
    return {
      accessToken: await demo!.auth.issueToken({ id: profile.id, phone: profile.phone }),
      tokenType: 'bearer' as const,
      expiresIn: DEMO_TOKEN_TTL_SECONDS,
      profile: toProfileDto(profile),
    };
  }

  app.get(
    '/v1/auth/options',
    { schema: { response: { 200: z.object({ demoOtp: z.boolean(), demoStaff: z.boolean() }) } } },
    async () => ({ demoOtp: Boolean(demo?.otpCode), demoStaff: Boolean(demo?.admin || demo?.teacherPassword) }),
  );

  app.post(
    '/v1/auth/demo-otp',
    {
      schema: {
        body: z.object({ phone: z.string().max(20), code: z.string().max(10) }),
        response: { 200: tokenResponse },
      },
    },
    async (request) => {
      if (!demo?.otpCode || !provisionAuthUser) throw new AppError(404, 'NOT_FOUND', 'Route not found');

      const phone = normalizeIndianPhone(request.body.phone);
      if (!phone) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Enter a valid 10-digit mobile number');
      }
      if (!secretsMatch(request.body.code, demo.otpCode)) {
        throw new AppError(401, 'INVALID_OTP', 'Wrong code. Please try again.');
      }

      const [existing] = await db.select({ id: profiles.id }).from(profiles).where(eq(profiles.phone, phone));
      const id = existing?.id ?? (await provisionAuthUser({ phone }));
      return issue(await ensureProfile(db, { id, phone, email: null }));
    },
  );

  // Admin panel login on local and demo servers: the demo admin, or any active teacher.
  app.post(
    '/v1/auth/demo-staff',
    {
      schema: {
        body: z.object({ email: z.string().max(200), password: z.string().max(200) }),
        response: { 200: tokenResponse },
      },
    },
    async (request) => {
      if (!(demo?.admin || demo?.teacherPassword) || !provisionAuthUser) {
        throw new AppError(404, 'NOT_FOUND', 'Route not found');
      }
      const email = request.body.email.trim().toLowerCase();
      // The reason goes to the server log (never the email or password) so a wrong setting is easy to spot.
      const wrong = (reason: string) => {
        request.log.warn(`Demo staff login refused: ${reason}`);
        return new AppError(401, 'INVALID_CREDENTIALS', 'Wrong email or password');
      };

      if (demo.admin && secretsMatch(email, demo.admin.email.toLowerCase())) {
        if (!secretsMatch(request.body.password, demo.admin.password)) {
          throw wrong('this is the demo admin email, but the password does not match DEMO_ADMIN_PASSWORD');
        }
        const [existing] = await db
          .select({ id: profiles.id })
          .from(profiles)
          .where(eq(sql`lower(${profiles.email})`, email));
        const id = existing?.id ?? (await provisionAuthUser({ email }));
        let profile = await ensureProfile(db, { id, phone: null, email });
        if (profile.role !== 'admin') profile = await setProfileRole(db, id, 'admin');
        if (!profile.fullName) profile = await updateProfile(db, id, { fullName: 'FLP Admin' });
        return issue(profile);
      }

      if (!demo.teacherPassword) {
        throw wrong('not the demo admin email (DEMO_ADMIN_EMAIL), and teacher logins are off (no DEMO_TEACHER_PASSWORD)');
      }
      if (!secretsMatch(request.body.password, demo.teacherPassword)) {
        throw wrong('not the demo admin email, and the password does not match DEMO_TEACHER_PASSWORD');
      }
      const [teacher] = await db.select().from(teachers).where(eq(sql`lower(${teachers.email})`, email));
      if (!teacher || teacher.status !== 'active') throw wrong('no active teacher has this email');
      const profile = await ensureTeacherLogin(db, teacher, provisionAuthUser);
      if (!profile || profile.status === 'blocked') throw wrong('this teacher has no login or is blocked');
      return issue(profile);
    },
  );
};

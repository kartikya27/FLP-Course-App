import { and, eq, isNull, ne, or, sql } from 'drizzle-orm';
import type { FastifyBaseLogger } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Db } from '../../db/client.js';
import { loginCodes, profiles, teachers, type Profile } from '../../db/schema/index.js';
import { AppError } from '../../lib/errors.js';
import { normalizeIndianPhone } from '../../lib/phone.js';
import { loginCodeEmail, passwordResetEmail } from '../messaging/emails.js';
import type { MailMessage, Mailer, OtpChannel, OtpChannelName } from '../messaging/messaging.js';
import { profileDtoSchema, toProfileDto } from '../profiles/profile.dto.js';
import { ensureProfile, setProfileRole, updateProfile } from '../profiles/profiles.repo.js';
import { ensureTeacherLogin } from '../teachers/teachers.repo.js';
import {
  STAFF_TOKEN_TTL_SECONDS,
  secretsMatch,
  type DemoAuth,
  type ProvisionAuthUser,
  type SetStaffPassword,
  type SignedTokens,
} from './demo-auth.js';
import {
  CODE_TTL_SECONDS,
  codeError,
  codeRefusal,
  codesSentLastHour,
  dropLoginCode,
  newLoginCode,
  RESEND_SECONDS,
  saveLoginCode,
  useLoginCode,
} from './login-codes.js';

// Demo logins for local and demo servers (spec FR-A8); loadEnv refuses them on production.
export interface DemoLogin {
  auth: DemoAuth;
  otpCode?: string;
  admin?: { email: string; password: string };
  // Shared password for every active teacher with an email.
  teacherPassword?: string;
}

// Codes the API sends itself: students by WhatsApp or SMS, staff by email.
export interface CodeLogin {
  auth: SignedTokens;
  // Keys the stored hashes of the codes (AUTH_TOKEN_SECRET).
  secret: string;
  // Tried in this order; a channel that fails falls through to the next.
  otpChannels: OtpChannel[];
  // Staff (admins and teachers) log in with a code sent to their email.
  mailer?: Mailer;
  // Student codes sent per hour in total, across all numbers (default 300).
  maxSendsPerHour?: number;
  // Store review login (REVIEW_PHONE / REVIEW_OTP_CODE): this number gets no message and logs in
  // with this fixed code. No other number can use the code.
  review?: { phone: string; code: string };
}

// Reset codes share the staff codes' table under their own target, so a reset code can't be used to
// log in, a login code can't change a password, and each has its own hourly limit.
const resetTarget = (email: string) => `reset:${email}`;

const tokenResponse = z.object({
  accessToken: z.string(),
  tokenType: z.literal('bearer'),
  expiresIn: z.number(),
  profile: profileDtoSchema,
});

const codeSentResponse = z.object({
  // demo: nothing was sent; the demo code works.
  channel: z.enum(['whatsapp', 'sms', 'email', 'demo']),
  expiresInSeconds: z.number().int(),
  resendInSeconds: z.number().int(),
});

const emailField = z.string().trim().toLowerCase().max(200).pipe(z.email('Enter a valid email'));

// Login attempts are limited per network address on top of the per-person limits.
const perIp = (name: string, max: number) => ({
  rateLimit: { max, timeWindow: '10 minutes', keyGenerator: (request: { ip: string }) => `${name}:${request.ip}` },
});

// The channel the student asked for first, then the rest in the configured order.
function channelOrder(channels: OtpChannel[], preferred?: OtpChannelName): OtpChannel[] {
  const first = channels.filter((c) => c.name === preferred);
  return [...first, ...channels.filter((c) => c.name !== preferred)];
}

// The provider's own message goes to the log; the app gets a plain one.
function logSendFailure(log: FastifyBaseLogger, provider: string, err: unknown) {
  log.warn({ provider, reason: err instanceof Error ? err.message : String(err) }, 'Login code not sent');
}

export const authRoutes: FastifyPluginAsyncZod<{
  db: Db;
  demo?: DemoLogin;
  login?: CodeLogin;
  provisionAuthUser?: ProvisionAuthUser;
  setStaffPassword?: SetStaffPassword;
}> = async (app, { db, demo, login, provisionAuthUser, setStaffPassword }) => {
  const otpChannels = login?.otpChannels ?? [];
  // The API handles phone login itself (demo code, or codes it sends).
  const phoneCodes = Boolean(demo?.otpCode) || otpChannels.length > 0 || Boolean(login?.review);
  const isReviewPhone = (phone: string) => login?.review?.phone === phone;
  const emailCodes = Boolean(login?.mailer);
  const passwordReset = Boolean(login?.mailer && provisionAuthUser && setStaffPassword);

  async function issue(tokens: SignedTokens, profile: Profile, ttlSeconds = tokens.ttlSeconds) {
    return {
      accessToken: await tokens.issueToken({ id: profile.id, phone: profile.phone }, ttlSeconds),
      tokenType: 'bearer' as const,
      expiresIn: ttlSeconds,
      profile: toProfileDto(profile),
    };
  }

  async function studentProfile(phone: string): Promise<Profile> {
    const [existing] = await db.select({ id: profiles.id }).from(profiles).where(eq(profiles.phone, phone));
    const id = existing?.id ?? (await provisionAuthUser!({ phone }));
    return ensureProfile(db, { id, phone, email: null });
  }

  function phoneFrom(input: string): string {
    const phone = normalizeIndianPhone(input);
    if (!phone) throw new AppError(400, 'VALIDATION_ERROR', 'Enter a valid 10-digit mobile number');
    return phone;
  }

  app.get(
    '/v1/auth/options',
    {
      schema: {
        response: {
          200: z.object({
            demoOtp: z.boolean(),
            demoStaff: z.boolean(),
            // Phone login goes through /v1/auth/otp/send and /verify (not Supabase).
            otpLogin: z.boolean(),
            // How codes reach students, in the order tried. Empty with demo OTP only.
            otpChannels: z.array(z.enum(['whatsapp', 'sms'])),
            // Staff can log in with a code sent to their email.
            emailLogin: z.boolean(),
            // Staff can choose a new password with a code sent to their email.
            passwordReset: z.boolean(),
          }),
        },
      },
    },
    async () => ({
      demoOtp: Boolean(demo?.otpCode),
      demoStaff: Boolean(demo?.admin || demo?.teacherPassword),
      otpLogin: phoneCodes,
      otpChannels: [...new Set(otpChannels.map((c) => c.name))],
      emailLogin: emailCodes,
      passwordReset,
    }),
  );

  // Kept for app builds from before /v1/auth/otp/*.
  app.post(
    '/v1/auth/demo-otp',
    {
      config: perIp('demo-otp', 60),
      schema: {
        body: z.object({ phone: z.string().max(20), code: z.string().max(10) }),
        response: { 200: tokenResponse },
      },
    },
    async (request) => {
      if (!demo?.otpCode || !provisionAuthUser) throw new AppError(404, 'NOT_FOUND', 'Route not found');
      const phone = phoneFrom(request.body.phone);
      if (!secretsMatch(request.body.code, demo.otpCode)) {
        throw new AppError(401, 'INVALID_OTP', 'Wrong code. Please try again.');
      }
      return issue(demo.auth, await studentProfile(phone));
    },
  );

  // Sends a student a login code by WhatsApp or SMS. With demo OTP only, nothing is sent.
  app.post(
    '/v1/auth/otp/send',
    {
      config: perIp('otp-send', 20),
      schema: {
        body: z.object({ phone: z.string().max(20), channel: z.enum(['whatsapp', 'sms']).optional() }),
        response: { 200: codeSentResponse },
      },
    },
    async (request) => {
      if (!phoneCodes) throw new AppError(404, 'NOT_FOUND', 'Route not found');
      const phone = phoneFrom(request.body.phone);
      // The store reviewer's number: nothing is sent, the fixed review code works.
      if (isReviewPhone(phone)) {
        return { channel: otpChannels[0]?.name ?? ('demo' as const), expiresInSeconds: CODE_TTL_SECONDS, resendInSeconds: RESEND_SECONDS };
      }
      if (!login || otpChannels.length === 0) {
        return { channel: 'demo' as const, expiresInSeconds: CODE_TTL_SECONDS, resendInSeconds: RESEND_SECONDS };
      }

      const refusal = await codeRefusal(db, 'student', phone);
      if (refusal) throw refusal;
      // A bot cycling through numbers would run up the WhatsApp/SMS bill; stop at the hourly cap.
      if ((await codesSentLastHour(db, 'student')) >= (login.maxSendsPerHour ?? 300)) {
        request.log.error('Hourly cap on login codes reached (OTP_MAX_SENDS_PER_HOUR); codes are paused');
        throw new AppError(429, 'CODES_PAUSED', 'Too many people are logging in right now. Please try again in a few minutes.');
      }
      const code = newLoginCode();
      // Saved first, so the code works the moment it arrives.
      const codeId = await saveLoginCode(db, login.secret, { purpose: 'student', target: phone, channel: 'pending', code });
      for (const channel of channelOrder(otpChannels, request.body.channel)) {
        try {
          await channel.send(phone, code);
        } catch (err) {
          logSendFailure(request.log, channel.provider, err);
          continue;
        }
        await db.update(loginCodes).set({ channel: channel.name }).where(eq(loginCodes.id, codeId));
        return { channel: channel.name, expiresInSeconds: CODE_TTL_SECONDS, resendInSeconds: RESEND_SECONDS };
      }
      await dropLoginCode(db, codeId);
      throw new AppError(502, 'CODE_NOT_SENT', 'Could not send the code. Please try again in a minute.');
    },
  );

  app.post(
    '/v1/auth/otp/verify',
    {
      config: perIp('otp-verify', 40),
      schema: {
        body: z.object({ phone: z.string().max(20), code: z.string().max(10) }),
        response: { 200: tokenResponse },
      },
    },
    async (request) => {
      if (!phoneCodes || !provisionAuthUser) throw new AppError(404, 'NOT_FOUND', 'Route not found');
      const phone = phoneFrom(request.body.phone);
      const code = request.body.code.trim();
      if (login?.review && isReviewPhone(phone) && secretsMatch(code, login.review.code)) {
        return issue(login.auth, await studentProfile(phone));
      }
      // The beta keeps the demo code working next to real codes.
      if (demo?.otpCode && secretsMatch(code, demo.otpCode)) return issue(demo.auth, await studentProfile(phone));
      if (!login || otpChannels.length === 0) throw new AppError(401, 'INVALID_OTP', 'Wrong code. Please try again.');

      const check = await useLoginCode(db, login.secret, { purpose: 'student', target: phone, code });
      if (check !== 'ok') throw codeError(check);
      return issue(login.auth, await studentProfile(phone));
    },
  );

  // Who may get a staff code: an active admin, or an active teacher with this email.
  async function staffByEmail(email: string): Promise<{ name: string | null } | null> {
    const [admin] = await db
      .select({ name: profiles.fullName })
      .from(profiles)
      .where(and(eq(sql`lower(${profiles.email})`, email), eq(profiles.role, 'admin'), eq(profiles.status, 'active')));
    if (admin) return admin;
    const [teacher] = await db
      .select({ name: teachers.fullName })
      .from(teachers)
      .where(and(eq(sql`lower(${teachers.email})`, email), eq(teachers.status, 'active')));
    return teacher ?? null;
  }

  // Emails a one-time code to an admin or teacher. The answer is the same for any email, so it
  // doesn't tell who is staff.
  async function emailStaffCode(
    log: FastifyBaseLogger,
    { secret, mailer }: { secret: string; mailer: Mailer },
    input: { email: string; target: string; mail: typeof loginCodeEmail },
  ) {
    const sent = { channel: 'email' as const, expiresInSeconds: CODE_TTL_SECONDS, resendInSeconds: RESEND_SECONDS };
    const person = await staffByEmail(input.email);
    if (!person) {
      log.info('Staff code asked for an email that is not an active admin or teacher');
      return sent;
    }
    if (await codeRefusal(db, 'staff', input.target)) return sent;

    const code = newLoginCode();
    const codeId = await saveLoginCode(db, secret, { purpose: 'staff', target: input.target, channel: 'email', code });
    const message: MailMessage = input.mail({ to: input.email, name: person.name, code, minutes: CODE_TTL_SECONDS / 60 });
    try {
      await mailer.send(message);
    } catch (err) {
      logSendFailure(log, mailer.provider, err);
      await dropLoginCode(db, codeId);
      throw new AppError(502, 'CODE_NOT_SENT', 'Could not send the email. Please try again in a minute.');
    }
    return sent;
  }

  // The login of the active admin or teacher with this email (a teacher's is created on first use).
  // Call only after a code proved the email is theirs.
  async function staffProfile(email: string, provision: ProvisionAuthUser): Promise<Profile> {
    const notStaff = () => new AppError(403, 'FORBIDDEN', 'This email is not an FLP admin or an active teacher.');
    const [admin] = await db
      .select()
      .from(profiles)
      .where(and(eq(sql`lower(${profiles.email})`, email), eq(profiles.role, 'admin')));
    if (admin) {
      if (admin.status !== 'active') throw notStaff();
      return admin;
    }
    const [teacher] = await db.select().from(teachers).where(eq(sql`lower(${teachers.email})`, email));
    if (!teacher || teacher.status !== 'active') throw notStaff();
    const profile = await ensureTeacherLogin(db, teacher, provision);
    if (!profile || profile.status === 'blocked') throw notStaff();
    return profile;
  }

  app.post(
    '/v1/auth/email-code/send',
    {
      config: perIp('email-code-send', 15),
      schema: { body: z.object({ email: emailField }), response: { 200: codeSentResponse } },
    },
    async (request) => {
      if (!login?.mailer) throw new AppError(404, 'NOT_FOUND', 'Route not found');
      const email = request.body.email;
      return emailStaffCode(request.log, { secret: login.secret, mailer: login.mailer }, { email, target: email, mail: loginCodeEmail });
    },
  );

  app.post(
    '/v1/auth/email-code/verify',
    {
      config: perIp('email-code-verify', 40),
      schema: { body: z.object({ email: emailField, code: z.string().max(10) }), response: { 200: tokenResponse } },
    },
    async (request) => {
      if (!login?.mailer || !provisionAuthUser) throw new AppError(404, 'NOT_FOUND', 'Route not found');
      const email = request.body.email;
      const check = await useLoginCode(db, login.secret, { purpose: 'staff', target: email, code: request.body.code });
      if (check !== 'ok') throw codeError(check);
      return issue(login.auth, await staffProfile(email, provisionAuthUser), STAFF_TOKEN_TTL_SECONDS);
    },
  );

  // Forgot password: emails a code, which /reset takes together with the new password.
  app.post(
    '/v1/auth/password/forgot',
    {
      config: perIp('password-forgot', 15),
      schema: { body: z.object({ email: emailField }), response: { 200: codeSentResponse } },
    },
    async (request) => {
      if (!passwordReset || !login?.mailer) throw new AppError(404, 'NOT_FOUND', 'Route not found');
      const email = request.body.email;
      return emailStaffCode(
        request.log,
        { secret: login.secret, mailer: login.mailer },
        { email, target: resetTarget(email), mail: passwordResetEmail },
      );
    },
  );

  app.post(
    '/v1/auth/password/reset',
    {
      config: perIp('password-reset', 40),
      schema: {
        body: z.object({
          email: emailField,
          code: z.string().max(10),
          // Supabase (bcrypt) takes at most 72 bytes.
          password: z
            .string()
            .min(8, 'Use at least 8 characters')
            .refine((value) => Buffer.byteLength(value) <= 72, 'Use at most 72 characters'),
        }),
        response: { 200: z.object({ ok: z.literal(true) }) },
      },
    },
    async (request) => {
      if (!login || !passwordReset || !provisionAuthUser || !setStaffPassword) {
        throw new AppError(404, 'NOT_FOUND', 'Route not found');
      }
      const { email, code, password } = request.body;
      const check = await useLoginCode(db, login.secret, { purpose: 'staff', target: resetTarget(email), code });
      if (check !== 'ok') throw codeError(check);
      const profile = await staffProfile(email, provisionAuthUser);
      await setStaffPassword(profile.id, { email, password });
      request.log.info({ profileId: profile.id }, 'Staff password reset');
      return { ok: true as const };
    },
  );

  // Admin panel login on local and demo servers: the demo admin, or any active teacher.
  app.post(
    '/v1/auth/demo-staff',
    {
      config: perIp('demo-staff', 60),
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
        // A phone-login student types their own (unchecked) email, so their profile never becomes the admin.
        const [existing] = await db
          .select({ id: profiles.id })
          .from(profiles)
          .where(and(eq(sql`lower(${profiles.email})`, email), or(ne(profiles.role, 'student'), isNull(profiles.phone))));
        const id = existing?.id ?? (await provisionAuthUser({ email }));
        let profile = await ensureProfile(db, { id, phone: null, email });
        if (profile.role !== 'admin') profile = await setProfileRole(db, id, 'admin');
        if (!profile.fullName) profile = await updateProfile(db, id, { fullName: 'FLP Admin' });
        return issue(demo.auth, profile);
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
      return issue(demo.auth, profile);
    },
  );
};

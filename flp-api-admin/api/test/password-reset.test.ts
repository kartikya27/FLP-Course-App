import type { SupabaseClient } from '@supabase/supabase-js';
import { eq, sql } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { profiles, teachers } from '../src/db/schema/index.js';
import { createSupabaseStaffPasswordSetter } from '../src/modules/auth/demo-auth.js';
import type { MailMessage } from '../src/modules/messaging/messaging.js';
import { createTestContext, type TestContext } from './helpers/app.js';
import { createAdmin, createStudent } from './helpers/factories.js';
import { resetDb } from './setup/db.js';

const PASSWORD = 'a-new-password';

describe('forgot password for staff', () => {
  let ctx: TestContext;
  let sent: MailMessage[];
  let changes: Array<{ id: string; email: string; password: string }>;

  const post = (url: string, payload: object) => ctx.app.inject({ method: 'POST', url, payload });
  const forgot = (email: string) => post('/v1/auth/password/forgot', { email });
  const reset = (email: string, code: string, password = PASSWORD) => post('/v1/auth/password/reset', { email, code, password });
  const lastCode = () => /\b(\d{6})\b/.exec(sent.at(-1)!.subject)![1]!;

  async function adminWithEmail(email = 'owner@flp.test') {
    const admin = await createAdmin(ctx);
    await ctx.db.update(profiles).set({ email }).where(eq(profiles.id, admin.id));
    return admin;
  }

  beforeEach(async () => {
    sent = [];
    changes = [];
    ctx = await createTestContext({
      codeLogin: { mailer: { provider: 'fake-email', send: async (m) => void sent.push(m) } },
      setStaffPassword: async (id, input) => void changes.push({ id, ...input }),
    });
    await resetDb(ctx.db);
  });

  afterEach(async () => {
    await ctx.close();
  });

  it('is offered to the admin panel', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: '/v1/auth/options' });
    expect(res.json()).toMatchObject({ passwordReset: true });
  });

  it('emails an admin a code that sets a new password, once', async () => {
    const admin = await adminWithEmail('Owner@FLP.test');

    expect((await forgot(' owner@flp.test ')).statusCode).toBe(200);
    expect(sent[0]!.subject).toMatch(/^\d{6} is your FLP password reset code$/);
    const code = lastCode();

    const res = await reset('OWNER@flp.test', code);
    expect(res.statusCode).toBe(200);
    expect(changes).toEqual([{ id: admin.id, email: 'owner@flp.test', password: PASSWORD }]);

    expect((await reset('owner@flp.test', code, 'another-password')).statusCode).toBe(401);
    expect(changes).toHaveLength(1);
  });

  it('works for an active teacher who never logged in', async () => {
    await ctx.db.insert(teachers).values({ fullName: 'Meera Kapoor', email: 'meera@flp.test' });
    await forgot('meera@flp.test');

    expect((await reset('meera@flp.test', lastCode())).statusCode).toBe(200);
    const [profile] = await ctx.db.select().from(profiles).where(eq(profiles.id, changes[0]!.id));
    expect(profile!.role).toBe('teacher');
  });

  it("answers the same for an email that isn't staff, and sends nothing", async () => {
    const student = await createStudent(ctx, { phone: '+919876543210' });
    await ctx.db.update(profiles).set({ email: 'student@flp.test' }).where(eq(profiles.id, student.id));
    await adminWithEmail();
    const staff = await forgot('owner@flp.test');
    sent = [];

    for (const email of ['nobody@flp.test', 'student@flp.test']) {
      const res = await forgot(email);
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual(staff.json());
    }
    expect(sent).toHaveLength(0);
  });

  it('refuses a wrong code, and locks after five', async () => {
    await adminWithEmail();
    await forgot('owner@flp.test');
    const right = lastCode();
    const wrong = right === '000000' ? '111111' : '000000';

    for (let i = 0; i < 4; i++) expect((await reset('owner@flp.test', wrong)).statusCode).toBe(401);
    expect((await reset('owner@flp.test', wrong)).json().error.code).toBe('TOO_MANY_TRIES');
    expect((await reset('owner@flp.test', right)).json().error.code).toBe('TOO_MANY_TRIES');
    expect(changes).toHaveLength(0);
  });

  it('refuses an expired code', async () => {
    await adminWithEmail();
    await forgot('owner@flp.test');
    await ctx.db.execute(sql`update login_codes set expires_at = now() - interval '1 second'`);

    expect((await reset('owner@flp.test', lastCode())).statusCode).toBe(401);
    expect(changes).toHaveLength(0);
  });

  it('keeps login codes and reset codes apart', async () => {
    await adminWithEmail();
    await post('/v1/auth/email-code/send', { email: 'owner@flp.test' });
    const loginCode = lastCode();
    await forgot('owner@flp.test');
    const resetCode = lastCode();
    // One chance in a million that both codes are equal.
    if (loginCode === resetCode) return;

    expect((await reset('owner@flp.test', loginCode)).statusCode).toBe(401);
    expect((await post('/v1/auth/email-code/verify', { email: 'owner@flp.test', code: resetCode })).statusCode).toBe(401);
    expect((await post('/v1/auth/email-code/verify', { email: 'owner@flp.test', code: loginCode })).statusCode).toBe(200);
    expect((await reset('owner@flp.test', resetCode)).statusCode).toBe(200);
  });

  it('refuses an admin blocked after the code was sent', async () => {
    const admin = await adminWithEmail();
    await forgot('owner@flp.test');
    await ctx.db.update(profiles).set({ status: 'blocked' }).where(eq(profiles.id, admin.id));

    expect((await reset('owner@flp.test', lastCode())).statusCode).toBe(403);
    expect(changes).toHaveLength(0);
  });

  it('checks the password first, without using up the code', async () => {
    await adminWithEmail();
    await forgot('owner@flp.test');

    const short = await reset('owner@flp.test', lastCode(), 'short');
    expect(short.statusCode).toBe(400);
    expect((await reset('owner@flp.test', lastCode(), 'x'.repeat(73))).statusCode).toBe(400);
    expect((await reset('owner@flp.test', lastCode())).statusCode).toBe(200);
  });
});

describe('forgot password when the server cannot do it', () => {
  it('is hidden without a way to set passwords', async () => {
    const ctx = await createTestContext({ codeLogin: { mailer: { provider: 'fake-email', send: async () => {} } } });
    try {
      const options = await ctx.app.inject({ method: 'GET', url: '/v1/auth/options' });
      expect(options.json()).toMatchObject({ emailLogin: true, passwordReset: false });
      const res = await ctx.app.inject({ method: 'POST', url: '/v1/auth/password/forgot', payload: { email: 'a@b.co' } });
      expect(res.statusCode).toBe(404);
    } finally {
      await ctx.close();
    }
  });
});

describe('setting the password in Supabase', () => {
  const supabase = (error: object | null, calls: unknown[] = []) =>
    ({ auth: { admin: { updateUserById: async (...args: unknown[]) => (calls.push(args), { data: {}, error }) } } }) as unknown as SupabaseClient;

  it('sets it together with the confirmed email', async () => {
    const calls: unknown[] = [];
    await createSupabaseStaffPasswordSetter(supabase(null, calls))('id-1', { email: 'a@flp.test', password: PASSWORD });
    expect(calls).toEqual([['id-1', { email: 'a@flp.test', email_confirm: true, password: PASSWORD }]]);
  });

  it('explains a weak password, and hides other errors', async () => {
    const input = { email: 'a@flp.test', password: PASSWORD };
    await expect(createSupabaseStaffPasswordSetter(supabase({ code: 'weak_password' }))('id', input)).rejects.toMatchObject({ statusCode: 400, code: 'WEAK_PASSWORD' });
    await expect(createSupabaseStaffPasswordSetter(supabase({ message: 'boom' }))('id', input)).rejects.toMatchObject({ statusCode: 502 });
  });
});

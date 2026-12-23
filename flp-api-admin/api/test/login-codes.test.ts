import { eq, sql } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loginCodes, profiles, teachers } from '../src/db/schema/index.js';
import { createFallbackMailer } from '../src/modules/messaging/fallback-mailer.js';
import type { MailMessage, Mailer, OtpChannel, OtpChannelName } from '../src/modules/messaging/messaging.js';
import { createTestContext, type TestContext } from './helpers/app.js';
import { createAdmin, createStudent } from './helpers/factories.js';
import { resetDb } from './setup/db.js';

interface FakeChannel extends OtpChannel {
  sent: Array<{ phone: string; code: string }>;
  fail: boolean;
}

function fakeChannel(name: OtpChannelName, provider = `fake-${name}`): FakeChannel {
  const channel: FakeChannel = {
    name,
    provider,
    sent: [],
    fail: false,
    async send(phone, code) {
      if (channel.fail) throw new Error(`${provider} is down`);
      channel.sent.push({ phone, code });
    },
  };
  return channel;
}

function fakeMailer(): Mailer & { sent: MailMessage[]; fail: boolean } {
  const mailer = {
    provider: 'fake-email',
    sent: [] as MailMessage[],
    fail: false,
    async send(message: MailMessage) {
      if (mailer.fail) throw new Error('mail is down');
      mailer.sent.push(message);
    },
  };
  return mailer;
}

const codeIn = (message: MailMessage) => /\b(\d{6})\b/.exec(message.subject)![1]!;

// Lets the next code be asked for at once (the API makes people wait 30 seconds).
async function skipCooldown(ctx: TestContext) {
  await ctx.db.execute(sql`update login_codes set created_at = created_at - interval '1 minute'`);
}

describe('student login codes by WhatsApp and SMS', () => {
  let ctx: TestContext;
  let whatsapp: FakeChannel;
  let sms: FakeChannel;

  const send = (phone: string, channel?: OtpChannelName) =>
    ctx.app.inject({ method: 'POST', url: '/v1/auth/otp/send', payload: { phone, ...(channel ? { channel } : {}) } });
  const verify = (phone: string, code: string) =>
    ctx.app.inject({ method: 'POST', url: '/v1/auth/otp/verify', payload: { phone, code } });

  beforeEach(async () => {
    whatsapp = fakeChannel('whatsapp');
    sms = fakeChannel('sms');
    ctx = await createTestContext({ codeLogin: { otpChannels: [whatsapp, sms] } });
    await resetDb(ctx.db);
  });

  afterEach(async () => {
    await ctx.close();
  });

  it('tells the app that the API sends codes, and how', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: '/v1/auth/options' });

    expect(res.json()).toEqual({ demoOtp: false, demoStaff: false, otpLogin: true, otpChannels: ['whatsapp', 'sms'], emailLogin: false, passwordReset: false });
  });

  it('sends a code on WhatsApp, and the code logs the student in', async () => {
    const sent = await send('98765 43210');

    expect(sent.statusCode).toBe(200);
    expect(sent.json()).toEqual({ channel: 'whatsapp', expiresInSeconds: 600, resendInSeconds: 30 });
    expect(whatsapp.sent).toHaveLength(1);
    expect(whatsapp.sent[0]!.phone).toBe('+919876543210');
    expect(whatsapp.sent[0]!.code).toMatch(/^\d{6}$/);
    expect(sms.sent).toHaveLength(0);

    const res = await verify('9876543210', whatsapp.sent[0]!.code);
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.profile).toMatchObject({ phone: '+919876543210', role: 'student' });

    const me = await ctx.app.inject({ method: 'GET', url: '/v1/me', headers: { authorization: `Bearer ${body.accessToken}` } });
    expect(me.statusCode).toBe(200);
    expect(me.json().id).toBe(body.profile.id);
  });

  it('keeps only a hash of the code', async () => {
    await send('9876543210');
    const [row] = await ctx.db.select().from(loginCodes);

    expect(row!.codeHash).not.toContain(whatsapp.sent[0]!.code);
    expect(row!.channel).toBe('whatsapp');
  });

  it('uses SMS when the student asks for it', async () => {
    const res = await send('9876543210', 'sms');

    expect(res.json().channel).toBe('sms');
    expect(sms.sent).toHaveLength(1);
    expect(whatsapp.sent).toHaveLength(0);
  });

  it('falls back to SMS when WhatsApp fails', async () => {
    whatsapp.fail = true;
    const res = await send('9876543210');

    expect(res.json().channel).toBe('sms');
    expect((await verify('9876543210', sms.sent[0]!.code)).statusCode).toBe(200);
  });

  it('says so when no channel could send, and the next try is not held back', async () => {
    whatsapp.fail = true;
    sms.fail = true;
    const res = await send('9876543210');

    expect(res.statusCode).toBe(502);
    expect(res.json()).toMatchObject({ error: { code: 'CODE_NOT_SENT' } });
    expect(await ctx.db.select().from(loginCodes)).toHaveLength(0);

    whatsapp.fail = false;
    expect((await send('9876543210')).statusCode).toBe(200);
  });

  it('makes the student wait 30 seconds between codes', async () => {
    await send('9876543210');
    const res = await send('9876543210');

    expect(res.statusCode).toBe(429);
    expect(res.json().error.code).toBe('CODE_COOLDOWN');
    expect(whatsapp.sent).toHaveLength(1);
  });

  it('sends at most five codes an hour to a number', async () => {
    for (let i = 0; i < 5; i++) {
      expect((await send('9876543210')).statusCode).toBe(200);
      await skipCooldown(ctx);
    }
    const res = await send('9876543210');

    expect(res.statusCode).toBe(429);
    expect(res.json().error.code).toBe('CODE_LIMIT');
  });

  it('refuses a wrong code, then locks the code after five wrong tries', async () => {
    await send('9876543210');
    const right = whatsapp.sent[0]!.code;
    const wrong = right === '000000' ? '111111' : '000000';

    for (let i = 0; i < 4; i++) {
      const res = await verify('9876543210', wrong);
      expect(res.statusCode).toBe(401);
      expect(res.json().error).toEqual({ code: 'INVALID_OTP', message: 'Wrong code. Please try again.' });
    }
    expect((await verify('9876543210', wrong)).json().error.code).toBe('TOO_MANY_TRIES');
    expect((await verify('9876543210', right)).json().error.code).toBe('TOO_MANY_TRIES');
  });

  it('works once only', async () => {
    await send('9876543210');
    const code = whatsapp.sent[0]!.code;

    expect((await verify('9876543210', code)).statusCode).toBe(200);
    const again = await verify('9876543210', code);
    expect(again.statusCode).toBe(401);
    expect(again.json().error.message).toBe('This code has expired. Please ask for a new one.');
  });

  it('accepts only the newest code', async () => {
    await send('9876543210');
    await skipCooldown(ctx);
    await send('9876543210');

    expect((await verify('9876543210', whatsapp.sent[0]!.code)).statusCode).toBe(401);
    expect((await verify('9876543210', whatsapp.sent[1]!.code)).statusCode).toBe(200);
  });

  it('refuses an expired code', async () => {
    await send('9876543210');
    await ctx.db.execute(sql`update login_codes set expires_at = now() - interval '1 second'`);

    expect((await verify('9876543210', whatsapp.sent[0]!.code)).statusCode).toBe(401);
  });

  it("doesn't take another number's code", async () => {
    await send('9876543210');

    expect((await verify('9876543211', whatsapp.sent[0]!.code)).statusCode).toBe(401);
  });

  it('logs an existing student into their own account', async () => {
    await send('9876543210');
    const first = (await verify('9876543210', whatsapp.sent[0]!.code)).json();
    await skipCooldown(ctx);
    await send('9876543210');
    const second = (await verify('9876543210', whatsapp.sent[1]!.code)).json();

    expect(second.profile.id).toBe(first.profile.id);
    expect(await ctx.db.select().from(profiles).where(eq(profiles.phone, '+919876543210'))).toHaveLength(1);
  });

  it('rejects an invalid number', async () => {
    const res = await send('12345');

    expect(res.statusCode).toBe(400);
    expect(whatsapp.sent).toHaveLength(0);
  });
});

describe('limits that protect the WhatsApp/SMS bill', () => {
  let ctx: TestContext | undefined;

  afterEach(async () => {
    await ctx?.close();
    ctx = undefined;
  });

  it('pauses codes for everyone once the hourly cap is reached', async () => {
    const whatsapp = fakeChannel('whatsapp');
    ctx = await createTestContext({ codeLogin: { otpChannels: [whatsapp], maxSendsPerHour: 2 } });
    await resetDb(ctx.db);
    const send = (phone: string) => ctx!.app.inject({ method: 'POST', url: '/v1/auth/otp/send', payload: { phone } });

    expect((await send('9876543210')).statusCode).toBe(200);
    expect((await send('9876543211')).statusCode).toBe(200);
    const third = await send('9876543212');

    expect(third.statusCode).toBe(429);
    expect(third.json().error.code).toBe('CODES_PAUSED');
    expect(whatsapp.sent).toHaveLength(2);
  });

  it("limits each visitor by their own address behind Hostinger's proxy", async () => {
    ctx = await createTestContext({ demoOtpCode: '123456', trustProxy: 1 });
    await resetDb(ctx.db);
    const send = (from: string) =>
      ctx!.app.inject({
        method: 'POST',
        url: '/v1/auth/otp/send',
        payload: { phone: '9876543210' },
        headers: { 'x-forwarded-for': from },
      });

    for (let i = 0; i < 20; i++) expect((await send('203.0.113.7')).statusCode).toBe(200);
    expect((await send('203.0.113.7')).statusCode).toBe(429);
    expect((await send('198.51.100.9')).statusCode).toBe(200);
  });
});

describe('student login codes next to the demo code (beta)', () => {
  let ctx: TestContext;
  let whatsapp: FakeChannel;

  beforeEach(async () => {
    whatsapp = fakeChannel('whatsapp');
    ctx = await createTestContext({ demoOtpCode: '123456', codeLogin: { otpChannels: [whatsapp] } });
    await resetDb(ctx.db);
  });

  afterEach(async () => {
    await ctx.close();
  });

  it('sends a real code, and both it and the demo code work', async () => {
    await ctx.app.inject({ method: 'POST', url: '/v1/auth/otp/send', payload: { phone: '9876543210' } });
    const real = await ctx.app.inject({
      method: 'POST',
      url: '/v1/auth/otp/verify',
      payload: { phone: '9876543210', code: whatsapp.sent[0]!.code },
    });
    const demo = await ctx.app.inject({ method: 'POST', url: '/v1/auth/otp/verify', payload: { phone: '9876543210', code: '123456' } });

    expect(real.statusCode).toBe(200);
    expect(demo.statusCode).toBe(200);
    expect(demo.json().profile.id).toBe(real.json().profile.id);
  });
});

describe('demo code only (no channel configured)', () => {
  let ctx: TestContext;

  beforeEach(async () => {
    ctx = await createTestContext({ demoOtpCode: '123456' });
    await resetDb(ctx.db);
  });

  afterEach(async () => {
    await ctx.close();
  });

  it('sends nothing and logs in with the demo code through the same endpoints', async () => {
    const sent = await ctx.app.inject({ method: 'POST', url: '/v1/auth/otp/send', payload: { phone: '9876543210' } });
    expect(sent.json()).toEqual({ channel: 'demo', expiresInSeconds: 600, resendInSeconds: 30 });

    const wrong = await ctx.app.inject({ method: 'POST', url: '/v1/auth/otp/verify', payload: { phone: '9876543210', code: '654321' } });
    expect(wrong.statusCode).toBe(401);

    const res = await ctx.app.inject({ method: 'POST', url: '/v1/auth/otp/verify', payload: { phone: '9876543210', code: '123456' } });
    expect(res.statusCode).toBe(200);
    expect(res.json().profile.phone).toBe('+919876543210');
  });
});

describe('no phone login by the API', () => {
  let ctx: TestContext;

  beforeEach(async () => {
    ctx = await createTestContext();
    await resetDb(ctx.db);
  });

  afterEach(async () => {
    await ctx.close();
  });

  it('hides the endpoints', async () => {
    for (const url of ['/v1/auth/otp/send', '/v1/auth/otp/verify', '/v1/auth/email-code/send', '/v1/auth/email-code/verify']) {
      const res = await ctx.app.inject({ method: 'POST', url, payload: { phone: '9876543210', email: 'a@b.co', code: '123456' } });
      expect(res.statusCode, url).toBe(404);
    }
  });
});

describe('staff login codes by email', () => {
  let ctx: TestContext;
  let mailer: ReturnType<typeof fakeMailer>;

  const send = (email: string) => ctx.app.inject({ method: 'POST', url: '/v1/auth/email-code/send', payload: { email } });
  const verify = (email: string, code: string) =>
    ctx.app.inject({ method: 'POST', url: '/v1/auth/email-code/verify', payload: { email, code } });

  beforeEach(async () => {
    mailer = fakeMailer();
    ctx = await createTestContext({ codeLogin: { mailer } });
    await resetDb(ctx.db);
  });

  afterEach(async () => {
    await ctx.close();
  });

  it('offers email login', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: '/v1/auth/options' });

    expect(res.json()).toMatchObject({ otpLogin: false, emailLogin: true });
  });

  it('emails an admin a code that logs them in', async () => {
    const admin = await createAdmin(ctx);
    await ctx.db.update(profiles).set({ email: 'Owner@FLP.test' }).where(eq(profiles.id, admin.id));

    const sent = await send('owner@flp.test');
    expect(sent.json()).toEqual({ channel: 'email', expiresInSeconds: 600, resendInSeconds: 30 });
    expect(mailer.sent).toHaveLength(1);
    expect(mailer.sent[0]!.to.address).toBe('owner@flp.test');
    expect(mailer.sent[0]!.text).toContain(codeIn(mailer.sent[0]!));

    const res = await verify(' OWNER@flp.test ', codeIn(mailer.sent[0]!));
    expect(res.statusCode).toBe(200);
    expect(res.json().profile).toMatchObject({ id: admin.id, role: 'admin' });
    expect(res.json().expiresIn).toBe(7 * 24 * 60 * 60);

    const staff = await ctx.app.inject({
      method: 'GET',
      url: '/v1/staff/me',
      headers: { authorization: `Bearer ${res.json().accessToken}` },
    });
    expect(staff.statusCode).toBe(200);
  });

  it('logs an active teacher in, creating their login the first time', async () => {
    await ctx.db.insert(teachers).values({ fullName: 'Meera Kapoor', email: 'meera@flp.test' });

    await send('meera@flp.test');
    const res = await verify('meera@flp.test', codeIn(mailer.sent[0]!));

    expect(res.statusCode).toBe(200);
    expect(res.json().profile).toMatchObject({ role: 'teacher', fullName: 'Meera Kapoor' });
  });

  it("doesn't hand a teacher's login to a student who typed the teacher's email into their profile", async () => {
    const student = await createStudent(ctx, { phone: '+919876543210' });
    await ctx.app.inject({ method: 'PATCH', url: '/v1/me', headers: student.headers, payload: { email: 'meera@flp.test' } });
    await ctx.db.insert(teachers).values({ fullName: 'Meera Kapoor', email: 'meera@flp.test' });

    await send('meera@flp.test');
    const res = await verify('meera@flp.test', codeIn(mailer.sent[0]!));

    expect(res.statusCode).toBe(200);
    expect(res.json().profile.id).not.toBe(student.id);
    const [still] = await ctx.db.select().from(profiles).where(eq(profiles.id, student.id));
    expect(still!.role).toBe('student');
  });

  it("sends nothing to an email that isn't staff, but answers the same", async () => {
    await ctx.db.insert(teachers).values({ fullName: 'Old Teacher', email: 'old@flp.test', status: 'inactive' });

    for (const email of ['nobody@flp.test', 'old@flp.test']) {
      const res = await send(email);
      expect(res.statusCode).toBe(200);
      expect(res.json().channel).toBe('email');
    }
    expect(mailer.sent).toHaveLength(0);
  });

  it('refuses a wrong code', async () => {
    await ctx.db.insert(teachers).values({ fullName: 'Meera Kapoor', email: 'meera@flp.test' });
    await send('meera@flp.test');
    const code = codeIn(mailer.sent[0]!);

    const res = await verify('meera@flp.test', code === '000000' ? '111111' : '000000');
    expect(res.statusCode).toBe(401);
  });

  it("refuses a teacher who was deactivated after the code was sent", async () => {
    const [teacher] = await ctx.db.insert(teachers).values({ fullName: 'Meera Kapoor', email: 'meera@flp.test' }).returning();
    await send('meera@flp.test');
    await ctx.db.update(teachers).set({ status: 'inactive' }).where(eq(teachers.id, teacher!.id));

    const res = await verify('meera@flp.test', codeIn(mailer.sent[0]!));
    expect(res.statusCode).toBe(403);
  });

  it('says so when the email could not be sent', async () => {
    await ctx.db.insert(teachers).values({ fullName: 'Meera Kapoor', email: 'meera@flp.test' });
    mailer.fail = true;

    const res = await send('meera@flp.test');
    expect(res.statusCode).toBe(502);
    expect(res.json().error.code).toBe('CODE_NOT_SENT');
  });

  it('emails a new teacher how to log in', async () => {
    const admin = await createAdmin(ctx);
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/v1/admin/teachers',
      headers: admin.headers,
      payload: { fullName: 'Ravi Shah', email: 'ravi@flp.test' },
    });
    expect(res.statusCode).toBe(201);
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(mailer.sent.map((m) => [m.to.address, m.subject])).toEqual([['ravi@flp.test', 'You can now teach on FLP']]);
  });
});

describe('admin test of the login messages', () => {
  let ctx: TestContext;
  let whatsapp: FakeChannel;
  let sms: FakeChannel;
  let mailer: ReturnType<typeof fakeMailer>;

  beforeEach(async () => {
    whatsapp = fakeChannel('whatsapp', 'meta-whatsapp');
    sms = fakeChannel('sms', 'zoho-sms');
    mailer = fakeMailer();
    ctx = await createTestContext({ codeLogin: { otpChannels: [whatsapp, sms], mailer } });
    await resetDb(ctx.db);
  });

  afterEach(async () => {
    await ctx.close();
  });

  const test = (headers: Record<string, string>, payload: object) =>
    ctx.app.inject({ method: 'POST', url: '/v1/admin/messaging/test', headers, payload });

  it('tries every provider on its own and returns its own error', async () => {
    const admin = await createAdmin(ctx);
    whatsapp.fail = true;

    const res = await test(admin.headers, { phone: '98765 43210', email: 'owner@flp.test' });

    expect(res.statusCode).toBe(200);
    expect(res.json().results).toEqual([
      { provider: 'meta-whatsapp', channel: 'whatsapp', ok: false, error: 'meta-whatsapp is down' },
      { provider: 'zoho-sms', channel: 'sms', ok: true, error: null },
      { provider: 'fake-email', channel: 'email', ok: true, error: null },
    ]);
    expect(sms.sent[0]!.phone).toBe('+919876543210');
    expect(mailer.sent[0]!.to.address).toBe('owner@flp.test');
    // A test code logs nobody in.
    expect(await ctx.db.select().from(loginCodes)).toHaveLength(0);
  });

  it('tests each email provider apart, even when the first one works', async () => {
    const gmail = { ...fakeMailer(), provider: 'gmail-smtp' };
    const zoho = { provider: 'zoho-email', send: async () => Promise.reject(new Error('zoho is down')) };
    const both = await createTestContext({ codeLogin: { mailer: createFallbackMailer([zoho, gmail]) } });
    try {
      const admin = await createAdmin(both);
      const res = await both.app.inject({
        method: 'POST',
        url: '/v1/admin/messaging/test',
        headers: admin.headers,
        payload: { email: 'owner@flp.test' },
      });
      expect(res.json().results).toEqual([
        { provider: 'zoho-email', channel: 'email', ok: false, error: 'zoho is down' },
        { provider: 'gmail-smtp', channel: 'email', ok: true, error: null },
      ]);
    } finally {
      await both.close();
    }
  });

  it('lists the providers that are on', async () => {
    const admin = await createAdmin(ctx);
    const res = await ctx.app.inject({ method: 'GET', url: '/v1/admin/messaging', headers: admin.headers });

    expect(res.json()).toEqual({
      otpChannels: [
        { provider: 'meta-whatsapp', channel: 'whatsapp' },
        { provider: 'zoho-sms', channel: 'sms' },
      ],
      email: 'fake-email',
      emailProviders: ['fake-email'],
    });
  });

  it('is for admins only', async () => {
    const student = await createStudent(ctx);
    expect((await test(student.headers, { phone: '9876543210' })).statusCode).toBe(403);
  });
});

describe('a new number on login', () => {
  let ctx: TestContext;
  let whatsapp: FakeChannel;

  beforeEach(async () => {
    whatsapp = fakeChannel('whatsapp');
    ctx = await createTestContext({ codeLogin: { otpChannels: [whatsapp] }, demoOtpCode: '123456' });
    await resetDb(ctx.db);
  });

  afterEach(async () => {
    await ctx.close();
  });

  it('creates a new student account on the first login', async () => {
    await ctx.app.inject({ method: 'POST', url: '/v1/auth/otp/send', payload: { phone: '9123456780' } });
    const res = await ctx.app.inject({ method: 'POST', url: '/v1/auth/otp/verify', payload: { phone: '9123456780', code: whatsapp.sent[0]!.code } });

    expect(res.statusCode).toBe(200);
    expect(res.json().profile).toMatchObject({ phone: '+919123456780', role: 'student', fullName: null, status: 'active' });
    const rows = await ctx.db.select().from(profiles).where(eq(profiles.phone, '+919123456780'));
    expect(rows).toHaveLength(1);
  });
});

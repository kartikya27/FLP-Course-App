import { sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDemoAuth } from '../src/modules/auth/demo-auth.js';
import { ensureProfile } from '../src/modules/profiles/profiles.repo.js';
import { createTestContext, TEST_DEMO_SECRET, type TestContext } from './helpers/app.js';
import { createAuthUser, resetDb } from './setup/db.js';

async function demoLogin(ctx: TestContext, phone: string, code: string) {
  return ctx.app.inject({ method: 'POST', url: '/v1/auth/demo-otp', payload: { phone, code } });
}

describe('demo OTP login, when disabled', () => {
  let ctx: TestContext;

  beforeEach(async () => {
    ctx = await createTestContext();
    await resetDb(ctx.db);
  });

  afterEach(async () => {
    await ctx.close();
  });

  it('tells the app there is no demo login', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: '/v1/auth/options' });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ demoOtp: false, demoStaff: false, otpLogin: false, otpChannels: [], emailLogin: false, passwordReset: false });
  });

  it('hides the demo endpoint', async () => {
    const res = await demoLogin(ctx, '9876543210', '123456');

    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ error: { code: 'NOT_FOUND' } });
  });

  it('rejects demo tokens', async () => {
    const id = await createAuthUser(ctx.db);
    const token = await createDemoAuth({ secret: TEST_DEMO_SECRET }).issueToken({
      id,
      phone: '+919876543210',
    });

    const res = await ctx.app.inject({
      method: 'GET',
      url: '/v1/me',
      headers: { authorization: `Bearer ${token}` },
    });

    expect(res.statusCode).toBe(401);
  });
});

describe('demo OTP login, when enabled', () => {
  let ctx: TestContext;

  beforeEach(async () => {
    ctx = await createTestContext({ demoOtpCode: '123456' });
    await resetDb(ctx.db);
  });

  afterEach(async () => {
    await ctx.close();
  });

  afterAll(async () => {
    // nothing shared
  });

  it('tells the app to skip the SMS', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: '/v1/auth/options' });

    expect(res.json()).toEqual({ demoOtp: true, demoStaff: false, otpLogin: true, otpChannels: [], emailLogin: false, passwordReset: false });
  });

  it('logs in a new number with the demo code and creates the student', async () => {
    const res = await demoLogin(ctx, '98765 43210', '123456');

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body).toMatchObject({
      tokenType: 'bearer',
      profile: { role: 'student', status: 'active', phone: '+919876543210', fullName: null },
    });
    const me = await ctx.app.inject({
      method: 'GET',
      url: '/v1/me',
      headers: { authorization: `Bearer ${body.accessToken}` },
    });
    expect(me.statusCode).toBe(200);
    expect(me.json()).toMatchObject({ id: body.profile.id, phone: '+919876543210' });
  });

  it('logs the same number back into the same account', async () => {
    const first = (await demoLogin(ctx, '9876543210', '123456')).json();
    const second = (await demoLogin(ctx, '+91 98765 43210', '123456')).json();

    expect(second.profile.id).toBe(first.profile.id);
    const rows = await ctx.db.execute<{ count: string }>(sql`select count(*)::text as count from profiles`);
    expect(rows[0]?.count).toBe('1');
  });

  it('uses an existing profile with that phone', async () => {
    const id = await createAuthUser(ctx.db);
    await ensureProfile(ctx.db, { id, phone: '+919876543210', email: null });

    const res = (await demoLogin(ctx, '9876543210', '123456')).json();

    expect(res.profile.id).toBe(id);
  });

  it('rejects a wrong code', async () => {
    const res = await demoLogin(ctx, '9876543210', '654321');

    expect(res.statusCode).toBe(401);
    expect(res.json()).toEqual({ error: { code: 'INVALID_OTP', message: 'Wrong code. Please try again.' } });
  });

  it('rejects an invalid number', async () => {
    const res = await demoLogin(ctx, '12345', '123456');

    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({
      error: { code: 'VALIDATION_ERROR', message: 'Enter a valid 10-digit mobile number' },
    });
  });
});

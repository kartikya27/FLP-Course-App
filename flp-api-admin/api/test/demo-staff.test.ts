import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { profiles, teachers } from '../src/db/schema/index.js';
import { setProfileRole, ensureProfile } from '../src/modules/profiles/profiles.repo.js';
import { createTestContext, type TestContext } from './helpers/app.js';
import { createAuthUser, resetDb } from './setup/db.js';

const ADMIN = { email: 'admin@flp.com', password: 'admin1234' };
const TEACHER_PASSWORD = 'teacher1234';

describe('demo staff login', () => {
  let ctx: TestContext;

  afterEach(async () => {
    await ctx.close();
  });

  const login = (body: object) => ctx.app.inject({ method: 'POST', url: '/v1/auth/demo-staff', payload: body });

  describe('when configured', () => {
    beforeEach(async () => {
      ctx = await createTestContext({ demoAdmin: ADMIN, demoTeacherPassword: TEACHER_PASSWORD });
      await resetDb(ctx.db);
    });

    it('is advertised to the admin panel', async () => {
      const res = await ctx.app.inject({ method: 'GET', url: '/v1/auth/options' });

      expect(res.json()).toEqual({ demoOtp: false, demoStaff: true, otpLogin: false, otpChannels: [], emailLogin: false, passwordReset: false });
    });

    it('creates the admin on first login and returns a token that opens admin routes', async () => {
      const res = await login({ email: 'Admin@FLP.com ', password: 'admin1234' });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.profile).toMatchObject({ role: 'admin', status: 'active', email: 'admin@flp.com', fullName: 'FLP Admin' });
      const ping = await ctx.app.inject({
        method: 'GET',
        url: '/v1/admin/ping',
        headers: { authorization: `Bearer ${body.accessToken}` },
      });
      expect(ping.statusCode).toBe(200);
    });

    it('logs back into the same admin', async () => {
      const first = (await login(ADMIN)).json();
      const second = (await login(ADMIN)).json();

      expect(second.profile.id).toBe(first.profile.id);
    });

    it('promotes an existing profile with that email', async () => {
      const id = await createAuthUser(ctx.db);
      await ensureProfile(ctx.db, { id, phone: null, email: 'admin@flp.com' });
      await setProfileRole(ctx.db, id, 'student');

      const res = (await login(ADMIN)).json();

      expect(res.profile).toMatchObject({ id, role: 'admin' });
    });

    it("never promotes a phone-login student who typed the admin's email into their profile", async () => {
      const id = await createAuthUser(ctx.db);
      await ensureProfile(ctx.db, { id, phone: '+919876543210', email: 'admin@flp.com' });

      const res = (await login(ADMIN)).json();

      expect(res.profile.role).toBe('admin');
      expect(res.profile.id).not.toBe(id);
      const [student] = await ctx.db.select().from(profiles).where(eq(profiles.id, id));
      expect(student!.role).toBe('student');
    });

    it('logs an active teacher in with the shared demo teacher password', async () => {
      const [teacher] = await ctx.db
        .insert(teachers)
        .values({ fullName: 'Meera Kapoor', email: 'meera@flp.com' })
        .returning();

      const res = await login({ email: 'MEERA@flp.com', password: TEACHER_PASSWORD });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.profile).toMatchObject({ role: 'teacher', email: 'meera@flp.com', fullName: 'Meera Kapoor' });
      const [linked] = await ctx.db.select().from(teachers).where(eq(teachers.id, teacher!.id));
      expect(linked!.profileId).toBe(body.profile.id);
      const me = await ctx.app.inject({
        method: 'GET',
        url: '/v1/staff/me',
        headers: { authorization: `Bearer ${body.accessToken}` },
      });
      expect(me.json()).toMatchObject({ role: 'teacher', teacher: { id: teacher!.id, fullName: 'Meera Kapoor' } });
    });

    it('refuses an inactive teacher, an unknown email and the admin password for a teacher', async () => {
      await ctx.db.insert(teachers).values([
        { fullName: 'Old Teacher', email: 'old@flp.com', status: 'inactive' },
        { fullName: 'Meera Kapoor', email: 'meera@flp.com' },
      ]);

      for (const body of [
        { email: 'old@flp.com', password: TEACHER_PASSWORD },
        { email: 'nobody@flp.com', password: TEACHER_PASSWORD },
        { email: 'meera@flp.com', password: ADMIN.password },
      ]) {
        expect((await login(body)).statusCode).toBe(401);
      }
    });

    it('says in the server log why a login was refused, without the email or password', async () => {
      const lines: string[] = [];
      const logged = await createTestContext({
        demoAdmin: ADMIN,
        demoTeacherPassword: TEACHER_PASSWORD,
        logger: { level: 'warn', stream: { write: (line: string) => lines.push(line) } },
      });
      try {
        await logged.app.inject({ method: 'POST', url: '/v1/auth/demo-staff', payload: { ...ADMIN, password: 'Typo-pass-1' } });
        await logged.app.inject({
          method: 'POST',
          url: '/v1/auth/demo-staff',
          payload: { email: 'someone@flp.com', password: 'Typo-pass-2' },
        });
      } finally {
        await logged.close();
      }

      const text = lines.join('\n');
      expect(text).toContain('Demo staff login refused: this is the demo admin email, but the password does not match DEMO_ADMIN_PASSWORD');
      expect(text).toContain('Demo staff login refused: not the demo admin email, and the password does not match DEMO_TEACHER_PASSWORD');
      for (const secret of ['Typo-pass-1', 'Typo-pass-2', 'admin@flp.com', 'someone@flp.com']) expect(text).not.toContain(secret);
    });

    it('rejects a wrong password', async () => {
      const res = await login({ ...ADMIN, password: 'nope' });

      expect(res.statusCode).toBe(401);
      expect(res.json()).toEqual({ error: { code: 'INVALID_CREDENTIALS', message: 'Wrong email or password' } });
    });
  });

  describe('when not configured', () => {
    beforeEach(async () => {
      ctx = await createTestContext({ demoOtpCode: '123456' });
      await resetDb(ctx.db);
    });

    it('is hidden', async () => {
      const res = await login(ADMIN);

      expect(res.statusCode).toBe(404);
    });
  });
});

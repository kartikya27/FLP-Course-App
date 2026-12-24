import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDb } from '../src/db/client.js';
import { enrollments, profiles } from '../src/db/schema/index.js';
import { hashIntegrationKey } from '../src/lib/integration-keys.js';
import { createTestContext, type TestContext } from './helpers/app.js';
import { createAuthUser, resetDb } from './setup/db.js';
import { TEST_DATABASE_URL } from './setup/test-db-config.js';

const KEY = 'flpk_test';
const ASHA = { phone: '+919876543210', fullName: 'Asha Verma' };
const RAVI = { phone: '+919876543211', fullName: 'Ravi Singh' };

describe('/v1/integration', () => {
  let ctx: TestContext;
  // Stands in for Supabase: creates the login the way auth.admin.createUser does.
  const db = createDb(TEST_DATABASE_URL);
  let rejectedPhone: string | null = null;
  const createPhoneUser = vi.fn(async (phone: string) => {
    if (phone === rejectedPhone) throw new Error('rate limited');
    return { id: await createAuthUser(db, randomUUID(), phone.slice(1)) };
  });

  beforeAll(async () => {
    ctx = await createTestContext({
      integrationKeys: [{ name: 'lms', hash: hashIntegrationKey(KEY) }],
      createPhoneUser,
    });
  });

  beforeEach(async () => {
    await resetDb(ctx.db);
    createPhoneUser.mockClear();
    rejectedPhone = null;
  });

  afterAll(async () => {
    await ctx.close();
    await db.$client.end();
  });

  async function call(method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', path: string, payload?: object, key = KEY) {
    const res = await ctx.app.inject({
      method,
      url: `/v1/integration${path}`,
      headers: { authorization: `Bearer ${key}` },
      ...(payload ? { payload } : {}),
    });
    return { status: res.statusCode, body: res.json() };
  }

  const newCourse = async (extra: object = {}): Promise<string> =>
    (await call('POST', '/courses', { title: 'NEET Biology', status: 'published', ...extra })).body.id;

  async function appGet(userId: string, url: string) {
    const token = await ctx.keys.signToken({ sub: userId });
    const res = await ctx.app.inject({ method: 'GET', url, headers: { authorization: `Bearer ${token}` } });
    return { status: res.statusCode, body: res.json() };
  }

  describe('key', () => {
    it('names the client for a valid key', async () => {
      expect(await call('GET', '/ping')).toEqual({
        status: 200,
        body: { app: 'FLP Course App', client: 'lms', canCreateLogins: true },
      });
    });

    it('refuses a wrong key and a user token', async () => {
      const userToken = await ctx.keys.signToken({ sub: await createAuthUser(ctx.db) });
      expect((await call('GET', '/courses', undefined, 'nope')).status).toBe(401);
      expect((await call('GET', '/courses', undefined, userToken)).body.error.code).toBe('INVALID_KEY');
    });

    it('refuses everything when no key is configured', async () => {
      const off = await createTestContext();
      const res = await off.app.inject({
        method: 'GET',
        url: '/v1/integration/ping',
        headers: { authorization: `Bearer ${KEY}` },
      });
      await off.close();
      expect(res.statusCode).toBe(401);
    });
  });

  describe('teachers', () => {
    it('creates a login and gives teacher access', async () => {
      const { status, body } = await call('POST', '/teachers', ASHA);

      expect(status).toBe(200);
      expect(body).toMatchObject({ ...ASHA, role: 'teacher', status: 'active' });
      expect((await appGet(body.id, '/v1/me')).body.role).toBe('teacher');
    });

    it('promotes an existing app user, keeping the name they entered', async () => {
      const id = await createAuthUser(ctx.db, randomUUID(), ASHA.phone.slice(1));
      await ctx.db.insert(profiles).values({ id, phone: ASHA.phone, fullName: 'Asha V' });

      const { body } = await call('POST', '/teachers', ASHA);

      expect(body).toMatchObject({ id, fullName: 'Asha V', role: 'teacher' });
      expect(createPhoneUser).not.toHaveBeenCalled();
    });

    it('uses the login of someone who signed up but has no profile yet', async () => {
      const id = await createAuthUser(ctx.db, randomUUID(), ASHA.phone.slice(1));

      expect((await call('POST', '/teachers', ASHA)).body.id).toBe(id);
      expect(createPhoneUser).not.toHaveBeenCalled();
    });

    it('creates one login when the same number arrives twice at once', async () => {
      const [a, b] = await Promise.all([call('POST', '/teachers', ASHA), call('POST', '/teachers', ASHA)]);

      expect([a.status, b.status]).toEqual([200, 200]);
      expect(a.body.id).toBe(b.body.id);
    });

    it('never touches an admin', async () => {
      const id = await createAuthUser(ctx.db, randomUUID(), ASHA.phone.slice(1));
      await ctx.db.insert(profiles).values({ id, phone: ASHA.phone, role: 'admin' });

      expect((await call('POST', '/teachers', ASHA)).body.error.code).toBe('IS_ADMIN');
      expect((await call('DELETE', `/teachers/${id}`)).status).toBe(404);
      const [profile] = await ctx.db.select().from(profiles).where(eq(profiles.id, id));
      expect(profile?.role).toBe('admin');
    });

    it('removing access takes the courses away and leaves a student login', async () => {
      const course = await newCourse();
      const { id } = (await call('POST', '/teachers', ASHA)).body;
      await call('PUT', `/courses/${course}/teachers/${id}`);
      await call('POST', `/courses/${course}/students`, { students: [RAVI] });
      expect((await appGet(id, '/v1/teaching/courses')).body.items).toMatchObject([{ id: course, studentsCount: 1 }]);

      expect((await call('DELETE', `/teachers/${id}`)).status).toBe(200);

      expect((await appGet(id, '/v1/me')).body.role).toBe('student');
      expect((await appGet(id, '/v1/teaching/courses')).status).toBe(403);
      expect((await call('GET', '/courses')).body.items[0].teachers).toEqual([]);
    });

    it('rejects a phone number without country code', async () => {
      const { status, body } = await call('POST', '/teachers', { ...ASHA, phone: '9876543210' });
      expect(status).toBe(400);
      expect(body.error.message).toContain('+919876543210');
    });
  });

  describe('courses', () => {
    it('creates, lists and updates', async () => {
      const id = await newCourse({ pricePaise: 49900 });
      const other = await newCourse();

      const updated = await call('PATCH', `/courses/${id}`, { status: 'archived' });
      expect(updated.body).toMatchObject({ title: 'NEET Biology', slug: 'neet-biology', pricePaise: 49900, status: 'archived' });

      const { items } = (await call('GET', '/courses')).body;
      expect(items.map((c: { id: string }) => c.id).sort()).toEqual([id, other].sort());
      expect(new Set(items.map((c: { slug: string }) => c.slug)).size).toBe(2);
    });

    it('refuses bad input and unknown courses', async () => {
      expect((await call('POST', '/courses', { title: 'x' })).status).toBe(400);
      expect((await call('POST', '/courses', { title: 'Good title', pricePaise: -1 })).status).toBe(400);
      expect((await call('PATCH', `/courses/${randomUUID()}`, { title: 'Good title' })).status).toBe(404);
    });

    it('counts students per course', async () => {
      const first = await newCourse();
      await newCourse({ title: 'Physics' });
      await call('POST', `/courses/${first}/students`, { students: [ASHA, RAVI] });

      const { items } = (await call('GET', '/courses')).body;
      const counts = Object.fromEntries(items.map((c: { title: string; studentsCount: number }) => [c.title, c.studentsCount]));
      expect(counts).toEqual({ 'NEET Biology': 2, Physics: 0 });
    });
  });

  describe('students', () => {
    it('creates logins, enrolls, and is safe to repeat', async () => {
      const course = await newCourse();

      const first = (await call('POST', `/courses/${course}/students`, { students: [ASHA, RAVI] })).body.results;
      const again = (await call('POST', `/courses/${course}/students`, { students: [ASHA] })).body.results;

      expect(first.map((r: { result: string }) => r.result)).toEqual(['added', 'added']);
      expect(again).toMatchObject([{ id: first[0].id, result: 'already_added' }]);
      expect((await appGet(first[0].id, '/v1/my/courses')).body.items).toMatchObject([{ id: course, expiresAt: null }]);
      expect((await call('GET', `/courses/${course}/students`)).body.items.map((s: { fullName: string }) => s.fullName)).toEqual([
        'Asha Verma',
        'Ravi Singh',
      ]);
    });

    it('reports a failed student and still adds the others', async () => {
      const course = await newCourse();
      rejectedPhone = ASHA.phone;

      const { results } = (await call('POST', `/courses/${course}/students`, { students: [ASHA, RAVI] })).body;

      expect(results[0]).toMatchObject({ phone: ASHA.phone, id: null, result: 'failed' });
      expect(results[0].message).toContain('rate limited');
      expect(results[1]).toMatchObject({ result: 'added' });
    });

    it('keeps teacher access when a teacher is enrolled as a student', async () => {
      const course = await newCourse();
      const { id } = (await call('POST', '/teachers', ASHA)).body;

      await call('POST', `/courses/${course}/students`, { students: [ASHA] });

      expect((await appGet(id, '/v1/me')).body.role).toBe('teacher');
      expect((await appGet(id, '/v1/my/courses')).body.items).toHaveLength(1);
    });

    it('hides a course from the student while it is a draft', async () => {
      const course = await newCourse({ status: 'draft' });
      const { results } = (await call('POST', `/courses/${course}/students`, { students: [ASHA] })).body;
      expect((await appGet(results[0].id, '/v1/my/courses')).body.items).toEqual([]);

      await call('PATCH', `/courses/${course}`, { status: 'published' });
      expect((await appGet(results[0].id, '/v1/my/courses')).body.items).toHaveLength(1);
    });

    it('ends access after the validity period, and can give it again', async () => {
      const course = await newCourse({ validityDays: 30 });
      const { results } = (await call('POST', `/courses/${course}/students`, { students: [ASHA] })).body;
      const { id } = results[0];
      const expiresAt = new Date((await appGet(id, '/v1/my/courses')).body.items[0].expiresAt).getTime();
      expect(Math.round((expiresAt - Date.now()) / 86_400_000)).toBe(30);

      await ctx.db.update(enrollments).set({ expiresAt: sql`now() - interval '1 day'` });
      expect((await appGet(id, '/v1/my/courses')).body.items).toEqual([]);

      const again = (await call('POST', `/courses/${course}/students`, { students: [ASHA] })).body.results;
      expect(again[0].result).toBe('added');
      expect((await appGet(id, '/v1/my/courses')).body.items).toHaveLength(1);
    });

    it('removes access it gave, but never a purchase', async () => {
      const course = await newCourse();
      const { results } = (await call('POST', `/courses/${course}/students`, { students: [ASHA, RAVI] })).body;
      const [asha, ravi] = results.map((r: { id: string }) => r.id);
      await ctx.db.update(enrollments).set({ source: 'purchase' }).where(eq(enrollments.userId, ravi));

      expect((await call('DELETE', `/courses/${course}/students/${asha}`)).status).toBe(200);
      expect((await call('DELETE', `/courses/${course}/students/${asha}`)).status).toBe(404);
      expect((await call('DELETE', `/courses/${course}/students/${ravi}`)).body.error.code).toBe('NOT_ASSIGNED_HERE');
      expect((await appGet(asha, '/v1/my/courses')).body.items).toEqual([]);
      expect((await appGet(ravi, '/v1/my/courses')).body.items).toHaveLength(1);
    });
  });
});

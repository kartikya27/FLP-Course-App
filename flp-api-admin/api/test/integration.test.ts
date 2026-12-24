import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { enrollments, profiles, teachers } from '../src/db/schema/index.js';
import { hashIntegrationKey, parseIntegrationKeys } from '../src/lib/integration-keys.js';
import { AppError } from '../src/lib/errors.js';
import { createTestContext, type TestContext } from './helpers/app.js';
import { createAuthUser, createTestDb, resetDb } from './setup/db.js';

const KEY = 'flpk_test';
const ASHA = { email: 'asha@example.com', fullName: 'Asha Verma', phone: '+919876543210' };
const RAVI = { phone: '+919876543211', fullName: 'Ravi Singh' };
const NEHA = { phone: '+919876543212', fullName: 'Neha Jain' };

describe('/v1/integration', () => {
  let ctx: TestContext;
  const db = createTestDb();
  let rejected: string | null = null;
  const provisionAuthUser = vi.fn(async ({ phone }: { phone?: string; email?: string }) => {
    if (phone && phone === rejected) throw new AppError(502, 'UPSTREAM_ERROR', 'Could not create the account.');
    return createAuthUser(db);
  });

  beforeAll(async () => {
    ctx = await createTestContext({
      integrationKeys: [{ name: 'lms', hash: hashIntegrationKey(KEY) }],
      provisionAuthUser,
    });
  });

  beforeEach(async () => {
    await resetDb(ctx.db);
    provisionAuthUser.mockClear();
    rejected = null;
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

  async function as(userId: string, url: string) {
    const token = await ctx.keys.signToken({ sub: userId });
    const res = await ctx.app.inject({ method: 'GET', url, headers: { authorization: `Bearer ${token}` } });
    return res.statusCode;
  }

  const newCourse = async (extra: object = {}): Promise<string> =>
    (await call('POST', '/courses', { title: 'NEET Biology', instructorName: 'FLP', status: 'published', ...extra })).body.id;
  const give = async (course: string, ...students: object[]) =>
    (await call('POST', `/courses/${course}/students`, { students })).body.results;
  const profileOf = async (id: string) => (await ctx.db.select().from(teachers).where(eq(teachers.id, id)))[0]!.profileId!;

  it('needs a valid key and does not exist without one', async () => {
    expect((await call('GET', '/ping')).body).toEqual({ app: 'FLP Course App', client: 'lms', canCreateLogins: true });
    expect((await call('GET', '/courses', undefined, 'nope')).body.error.code).toBe('INVALID_KEY');
    const userToken = await ctx.keys.signToken({ sub: await createAuthUser(ctx.db) });
    expect((await call('GET', '/courses', undefined, userToken)).status).toBe(401);

    const off = await createTestContext();
    const res = await off.app.inject({ method: 'GET', url: '/v1/integration/ping', headers: { authorization: `Bearer ${KEY}` } });
    await off.close();
    expect(res.statusCode).toBe(404);
  });

  it('reads the configured keys', () => {
    const hash = hashIntegrationKey(KEY).toString('hex');
    expect(parseIntegrationKeys(`lms:${hash}, other:${hash}`).map((k) => k.name)).toEqual(['lms', 'other']);
    expect(() => parseIntegrationKeys('lms:123')).toThrow();
  });

  it('gives a teacher a login, takes it away, and gives it back', async () => {
    const { status, body } = await call('POST', '/teachers', { ...ASHA, email: 'Asha@Example.com' });
    expect(status).toBe(200);
    expect(body).toMatchObject(ASHA);
    const login = await profileOf(body.id);
    expect(await as(login, '/v1/staff/me')).toBe(200);

    expect((await call('DELETE', `/teachers/${body.id}`)).status).toBe(200);
    expect(await as(login, '/v1/staff/me')).toBe(403);
    expect((await call('GET', '/teachers')).body.items).toEqual([]);

    expect((await call('POST', '/teachers', ASHA)).body.id).toBe(body.id);
    expect(await as(login, '/v1/staff/me')).toBe(200);
    expect(provisionAuthUser).toHaveBeenCalledTimes(1);
  });

  it('keeps the profile of a teacher added in the admin panel', async () => {
    await ctx.db.insert(teachers).values({ fullName: 'Dr Asha', email: 'Asha@example.com', phone: '+919000000000' });
    expect((await call('POST', '/teachers', ASHA)).body).toMatchObject({ fullName: 'Dr Asha', phone: '+919000000000' });
    expect(await ctx.db.select().from(teachers)).toHaveLength(1);
  });

  it('creates, changes and lists courses with their teacher', async () => {
    const id = await newCourse({ pricePaise: 49900, shortDescription: null });
    const other = await newCourse();
    const teacher = (await call('POST', '/teachers', ASHA)).body.id;

    expect((await call('PUT', `/courses/${id}/teacher`, { teacherId: teacher })).status).toBe(200);
    // The teacher's name stays the one shown.
    const changed = (await call('PATCH', `/courses/${id}`, { status: 'archived', description: null, instructorName: 'Other' })).body;
    expect(changed).toMatchObject({ slug: 'neet-biology', pricePaise: 49900, status: 'archived', description: '', instructorName: 'Asha Verma' });

    const items = (await call('GET', '/courses')).body.items;
    expect(items.find((c: { id: string }) => c.id === id)).toMatchObject({ teacher: { id: teacher, fullName: 'Asha Verma' }, studentsCount: 0 });
    expect(items.find((c: { id: string }) => c.id === other)).toMatchObject({ teacher: null, slug: 'neet-biology-2' });

    await call('PUT', `/courses/${id}/teacher`, { teacherId: null });
    expect((await call('GET', '/courses')).body.items.every((c: { teacher: unknown }) => c.teacher === null)).toBe(true);
  });

  it('refuses bad input, unknown courses and inactive teachers', async () => {
    const course = await newCourse();
    const teacher = (await call('POST', '/teachers', ASHA)).body.id;
    await call('DELETE', `/teachers/${teacher}`);

    expect((await call('POST', '/courses', { title: 'No teacher' })).status).toBe(400);
    expect((await call('POST', '/courses', { title: 'x', instructorName: 'FLP' })).status).toBe(400);
    expect((await call('PATCH', `/courses/${randomUUID()}`, { title: 'Good title' })).status).toBe(404);
    expect((await call('PUT', `/courses/${course}/teacher`, { teacherId: teacher })).status).toBe(400);
  });

  it('gives a course to students, safely repeatable', async () => {
    const course = await newCourse();
    const first = await give(course, RAVI, { ...NEHA, phone: '98765 43212' });
    expect(first.map((r: { result: string }) => r.result)).toEqual(['added', 'added']);
    expect(first[1].phone).toBe('98765 43212');
    expect(await give(course, RAVI)).toMatchObject([{ id: first[0].id, result: 'already_added' }]);

    const list = (await call('GET', `/courses/${course}/students`)).body.items;
    expect(list).toMatchObject([{ ...NEHA, source: 'lms_assigned' }, { ...RAVI, source: 'lms_assigned', expiresAt: null }]);
    expect((await call('GET', '/courses')).body.items[0].studentsCount).toBe(2);
    expect(await as(first[0].id, '/v1/my/courses')).toBe(200);
  });

  it('creates one account when a number arrives twice at once', async () => {
    const course = await newCourse();
    const [a, b] = await Promise.all([give(course, RAVI), give(course, RAVI)]);
    expect(a[0].id).toBe(b[0].id);
    expect([a[0].result, b[0].result].sort()).toEqual(['added', 'already_added']);
  });

  it('reports who could not be added and still adds the others', async () => {
    const course = await newCourse();
    const staff = await createAuthUser(ctx.db);
    await ctx.db.insert(profiles).values({ id: staff, phone: '+919000000001', role: 'admin' });
    const blocked = await createAuthUser(ctx.db);
    await ctx.db.insert(profiles).values({ id: blocked, phone: '+919000000002', status: 'blocked' });
    rejected = NEHA.phone;

    const results = await give(
      course,
      { phone: '+919000000001', fullName: 'Admin' },
      { phone: '+919000000002', fullName: 'Blocked' },
      { phone: '+14155550123', fullName: 'Abroad' },
      NEHA,
      RAVI,
    );
    expect(results.map((r: { result: string }) => r.result)).toEqual(['failed', 'failed', 'failed', 'failed', 'added']);
    expect(results.slice(0, 4).every((r: { message: string }) => r.message)).toBe(true);
  });

  it('only takes back what it gave itself', async () => {
    const course = await newCourse({ validityDays: 30 });
    const [ravi] = await give(course, RAVI);
    const neha = await createAuthUser(ctx.db);
    await ctx.db.insert(profiles).values({ id: neha, phone: NEHA.phone, fullName: NEHA.fullName });
    const [bought] = await ctx.db.insert(enrollments).values({ userId: neha, courseId: course, source: 'purchase' }).returning();

    expect(await give(course, NEHA)).toMatchObject([{ result: 'already_added' }]);
    expect((await call('DELETE', `/courses/${course}/students/${neha}`)).body.error.code).toBe('NOT_ASSIGNED_HERE');
    await ctx.db.update(enrollments).set({ source: 'admin_assigned' }).where(eq(enrollments.id, bought!.id));
    expect((await call('DELETE', `/courses/${course}/students/${neha}`)).body.error.code).toBe('NOT_ASSIGNED_HERE');

    expect((await call('DELETE', `/courses/${course}/students/${ravi.id}`)).status).toBe(200);
    expect((await call('DELETE', `/courses/${course}/students/${ravi.id}`)).body.error.code).toBe('NOT_ENROLLED');
    expect((await call('GET', `/courses/${course}/students`)).body.items.map((s: { id: string }) => s.id)).toEqual([neha]);
  });

  it('ends access after the validity period and can give it again', async () => {
    const course = await newCourse({ validityDays: 30 });
    const [ravi] = await give(course, RAVI);
    const [row] = await ctx.db.select().from(enrollments).where(eq(enrollments.userId, ravi.id));
    expect(Math.round((row!.expiresAt!.getTime() - Date.now()) / 86_400_000)).toBe(30);

    await ctx.db.update(enrollments).set({ expiresAt: sql`now() - interval '1 day'` });
    expect((await call('GET', `/courses/${course}/students`)).body.items).toEqual([]);
    expect(await give(course, RAVI)).toMatchObject([{ result: 'added' }]);
  });
});

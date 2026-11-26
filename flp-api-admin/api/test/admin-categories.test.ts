import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { courses } from '../src/db/schema/index.js';
import { createTestContext, type TestContext } from './helpers/app.js';
import { createAdmin, createCategory, createCourse, createStudent, type TestUser } from './helpers/factories.js';
import { resetDb } from './setup/db.js';

describe('admin: categories', () => {
  let ctx: TestContext;
  let admin: TestUser;

  beforeAll(async () => {
    ctx = await createTestContext();
  });

  beforeEach(async () => {
    await resetDb(ctx.db);
    admin = await createAdmin(ctx);
  });

  afterAll(async () => {
    await ctx.close();
  });

  const call = (method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, payload?: object, user: TestUser = admin) =>
    ctx.app.inject({ method, url, headers: user.headers, payload });

  it('creates a category with a slug from its name, at the end of the list', async () => {
    await createCategory(ctx.db, 'Business', 'business');

    const res = await call('POST', '/v1/admin/categories', { name: 'Health & Wellness' });

    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ name: 'Health & Wellness', slug: 'health-wellness', sortOrder: 1, courseCount: 0 });
    const list = await call('GET', '/v1/categories');
    expect(list.json().map((c: { slug: string }) => c.slug)).toContain('health-wellness');
  });

  it('refuses a slug another category uses', async () => {
    await createCategory(ctx.db, 'Business', 'business');

    const res = await call('POST', '/v1/admin/categories', { name: 'Business' });

    expect(res.statusCode).toBe(409);
  });

  it('renames a category and counts its courses', async () => {
    const category = await createCategory(ctx.db);
    const { course } = await createCourse(ctx.db);
    await ctx.db.update(courses).set({ categoryId: category.id }).where(eq(courses.id, course.id));

    const res = await call('PATCH', `/v1/admin/categories/${category.id}`, { name: 'Business Growth' });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ name: 'Business Growth', courseCount: 1 });
  });

  it('deletes a category and keeps its courses, uncategorised', async () => {
    const category = await createCategory(ctx.db);
    const { course } = await createCourse(ctx.db);
    await ctx.db.update(courses).set({ categoryId: category.id }).where(eq(courses.id, course.id));

    const res = await call('DELETE', `/v1/admin/categories/${category.id}`);

    expect(res.statusCode).toBe(200);
    const [row] = await ctx.db.select({ categoryId: courses.categoryId }).from(courses).where(eq(courses.id, course.id));
    expect(row!.categoryId).toBeNull();
  });

  it('is admin only', async () => {
    const student = await createStudent(ctx);

    const res = await call('POST', '/v1/admin/categories', { name: 'Sneaky' }, student);

    expect(res.statusCode).toBe(403);
  });
});

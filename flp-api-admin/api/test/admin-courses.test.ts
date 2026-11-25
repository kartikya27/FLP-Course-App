import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestContext, type TestContext } from './helpers/app.js';
import { createAdmin, createCategory, createCourse, createStudent, enroll, type TestUser } from './helpers/factories.js';
import { resetDb } from './setup/db.js';

describe('admin: courses and curriculum', () => {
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

  const call = (method: string, url: string, payload?: object) =>
    ctx.app.inject({ method: method as 'GET', url, headers: admin.headers, payload });
  const newCourse = { title: 'Sales Mastery', instructorName: 'Meera Kapoor', pricePaise: 149900 };

  it('creates a draft course with a slug from its title, and records it in the audit log', async () => {
    const res = await call('POST', '/v1/admin/courses', newCourse);

    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ slug: 'sales-mastery', status: 'draft', pricePaise: 149900, sections: [] });
    const audit = await ctx.db.execute<{ action: string; admin_id: string }>(sql`select action, admin_id from admin_audit_log`);
    expect(audit).toEqual([{ action: 'course.create', admin_id: admin.id }]);
  });

  it('keeps slugs unique', async () => {
    await call('POST', '/v1/admin/courses', newCourse);
    const second = await call('POST', '/v1/admin/courses', newCourse);

    expect(second.json().slug).toBe('sales-mastery-2');
  });

  it('lists every course, drafts included, with lesson and student counts', async () => {
    const student = await createStudent(ctx);
    const { course } = await createCourse(ctx.db, { title: 'Published' });
    await createCourse(ctx.db, { title: 'Draft', status: 'draft' });
    await enroll(ctx.db, { userId: student.id, courseId: course.id });

    const res = (await call('GET', '/v1/admin/courses')).json();

    expect(res.map((c: { title: string }) => c.title).sort()).toEqual(['Draft', 'Published']);
    expect(res.find((c: { title: string }) => c.title === 'Published')).toMatchObject({ lessonCount: 4, studentCount: 1 });
  });

  it('publishes a course and stamps the publish time', async () => {
    const id = (await call('POST', '/v1/admin/courses', newCourse)).json().id;

    const res = await call('PATCH', `/v1/admin/courses/${id}`, { status: 'published' });

    expect(res.json()).toMatchObject({ status: 'published', publishedAt: expect.any(String) });
  });

  it('refuses a slug that another course uses, and a negative price', async () => {
    await createCourse(ctx.db, { slug: 'taken' });
    const id = (await call('POST', '/v1/admin/courses', newCourse)).json().id;

    const slug = await call('PATCH', `/v1/admin/courses/${id}`, { slug: 'taken' });
    const price = await call('PATCH', `/v1/admin/courses/${id}`, { pricePaise: -1 });

    expect(slug.statusCode).toBe(409);
    expect(slug.json()).toMatchObject({ error: { code: 'SLUG_TAKEN' } });
    expect(price.statusCode).toBe(400);
  });

  it('builds a curriculum and returns it in order', async () => {
    const category = await createCategory(ctx.db);
    const id = (await call('POST', '/v1/admin/courses', { ...newCourse, categoryId: category.id })).json().id;
    const s1 = (await call('POST', `/v1/admin/courses/${id}/sections`, { title: 'Basics' })).json().id;
    const s2 = (await call('POST', `/v1/admin/courses/${id}/sections`, { title: 'Advanced' })).json().id;
    await call('POST', `/v1/admin/sections/${s1}/lessons`, { title: 'Intro', type: 'video', durationSeconds: 300, isFreePreview: true, bunnyVideoId: 'vid-1' });
    await call('POST', `/v1/admin/sections/${s1}/lessons`, { title: 'Notes', type: 'text', body: 'Read me' });
    await call('POST', `/v1/admin/sections/${s2}/lessons`, { title: 'Deep dive', type: 'video', durationSeconds: 900 });

    const detail = (await call('GET', `/v1/admin/courses/${id}`)).json();

    expect(detail.categoryId).toBe(category.id);
    expect(detail.sections.map((s: { title: string; lessons: Array<{ title: string }> }) => [s.title, s.lessons.map((l) => l.title)])).toEqual([
      ['Basics', ['Intro', 'Notes']],
      ['Advanced', ['Deep dive']],
    ]);
    expect(detail.sections[0].lessons[0]).toMatchObject({ isFreePreview: true, bunnyVideoId: 'vid-1', durationSeconds: 300 });
  });

  it('reorders sections and lessons', async () => {
    const { course } = await createCourse(ctx.db);
    const detail = (await call('GET', `/v1/admin/courses/${course.id}`)).json();
    const [a, b] = detail.sections;
    const [l1, l2] = a.lessons;

    await call('PUT', `/v1/admin/courses/${course.id}/sections/order`, { sectionIds: [b.id, a.id] });
    await call('PUT', `/v1/admin/sections/${a.id}/lessons/order`, { lessonIds: [l2.id, l1.id] });
    const after = (await call('GET', `/v1/admin/courses/${course.id}`)).json();

    expect(after.sections.map((s: { id: string }) => s.id)).toEqual([b.id, a.id]);
    expect(after.sections[1].lessons.map((l: { id: string }) => l.id)).toEqual([l2.id, l1.id]);
  });

  it('rejects a reorder list that is missing, duplicated or foreign, and keeps the order', async () => {
    const { course } = await createCourse(ctx.db);
    const { course: other } = await createCourse(ctx.db);
    const [a, b] = (await call('GET', `/v1/admin/courses/${course.id}`)).json().sections;
    const foreign = (await call('GET', `/v1/admin/courses/${other.id}`)).json().sections[0];

    const missing = await call('PUT', `/v1/admin/courses/${course.id}/sections/order`, { sectionIds: [a.id] });
    const duplicated = await call('PUT', `/v1/admin/courses/${course.id}/sections/order`, { sectionIds: [a.id, a.id] });
    const wrong = await call('PUT', `/v1/admin/courses/${course.id}/sections/order`, { sectionIds: [a.id, foreign.id] });
    const after = (await call('GET', `/v1/admin/courses/${course.id}`)).json();

    expect([missing.statusCode, duplicated.statusCode, wrong.statusCode]).toEqual([400, 400, 400]);
    expect(after.sections.map((s: { id: string }) => s.id)).toEqual([a.id, b.id]);
  });

  it('edits and deletes lessons and sections', async () => {
    const { course, lessons } = await createCourse(ctx.db);
    const sections = (await call('GET', `/v1/admin/courses/${course.id}`)).json().sections;

    const edited = await call('PATCH', `/v1/admin/lessons/${lessons[1]!.id}`, { title: 'Renamed', isFreePreview: true });
    await call('DELETE', `/v1/admin/lessons/${lessons[0]!.id}`);
    await call('DELETE', `/v1/admin/sections/${sections[1].id}`);
    await call('PATCH', `/v1/admin/sections/${sections[0].id}`, { title: 'Start here' });
    const after = (await call('GET', `/v1/admin/courses/${course.id}`)).json();

    expect(edited.json()).toMatchObject({ title: 'Renamed', isFreePreview: true });
    expect(after.sections).toHaveLength(1);
    expect(after.sections[0]).toMatchObject({ title: 'Start here', lessons: [expect.objectContaining({ title: 'Renamed' })] });
  });

  it('makes a published course and its lessons visible to students', async () => {
    const student = await createStudent(ctx);
    const id = (await call('POST', '/v1/admin/courses', newCourse)).json().id;
    const s = (await call('POST', `/v1/admin/courses/${id}/sections`, { title: 'Basics' })).json().id;
    await call('POST', `/v1/admin/sections/${s}/lessons`, { title: 'Intro', type: 'video', durationSeconds: 60 });
    await call('PATCH', `/v1/admin/courses/${id}`, { status: 'published' });

    const res = await ctx.app.inject({ method: 'GET', url: '/v1/courses/sales-mastery', headers: student.headers });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ lessonCount: 1, title: 'Sales Mastery' });
  });
});

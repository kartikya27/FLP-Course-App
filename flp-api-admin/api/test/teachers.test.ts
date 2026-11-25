import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { courses, profiles, teachers } from '../src/db/schema/index.js';
import { createTestContext, type TestContext } from './helpers/app.js';
import { createAdmin, createCourse, createStudent, createTeacher, type TestUser } from './helpers/factories.js';
import { resetDb } from './setup/db.js';

describe('admin: teachers', () => {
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

  const call = (method: string, url: string, payload?: object, user: TestUser = admin) =>
    ctx.app.inject({ method: method as 'GET', url, headers: user.headers, payload });

  it('adds a teacher with a login, and refuses a second teacher with the same email', async () => {
    const res = await call('POST', '/v1/admin/teachers', {
      fullName: 'Meera Kapoor',
      email: 'Meera@FLP.com',
      phone: '98765 11111',
      headline: 'Business coach',
    });

    expect(res.statusCode).toBe(201);
    const teacher = res.json();
    expect(teacher).toMatchObject({
      fullName: 'Meera Kapoor',
      email: 'meera@flp.com',
      phone: '+919876511111',
      headline: 'Business coach',
      status: 'active',
      hasLogin: true,
    });
    const [profile] = await ctx.db.select().from(profiles).where(eq(sql`lower(${profiles.email})`, 'meera@flp.com'));
    expect(profile).toMatchObject({ role: 'teacher', fullName: 'Meera Kapoor' });

    const again = await call('POST', '/v1/admin/teachers', { fullName: 'Someone', email: 'meera@flp.com' });
    expect(again.statusCode).toBe(409);
    expect(again.json().error.code).toBe('TEACHER_EXISTS');
  });

  it('adds a teacher without an email (no login yet)', async () => {
    const res = await call('POST', '/v1/admin/teachers', { fullName: 'Guest Speaker' });

    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ email: null, hasLogin: false });
  });

  it('lists teachers with what they teach', async () => {
    const teacher = await createTeacher(ctx, { fullName: 'Meera Kapoor' });
    await createCourse(ctx.db, { teacherId: teacher.teacherId });

    const res = await call('GET', '/v1/admin/teachers');

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual([
      expect.objectContaining({ id: teacher.teacherId, fullName: 'Meera Kapoor', courseCount: 1, batchCount: 0 }),
    ]);
  });

  it('renames a teacher everywhere their name is shown', async () => {
    const teacher = await createTeacher(ctx, { fullName: 'Meera K' });
    const { course } = await createCourse(ctx.db, { teacherId: teacher.teacherId });

    const res = await call('PATCH', `/v1/admin/teachers/${teacher.teacherId}`, { fullName: 'Meera Kapoor' });

    expect(res.statusCode).toBe(200);
    const [row] = await ctx.db.select().from(courses).where(eq(courses.id, course.id));
    expect(row!.instructorName).toBe('Meera Kapoor');
  });

  it('sets a course teacher by id, and its shown name with it', async () => {
    const teacher = await createTeacher(ctx, { fullName: 'Arjun Mehta' });

    const res = await call('POST', '/v1/admin/courses', { title: 'Sales Mastery', teacherId: teacher.teacherId, pricePaise: 99900 });

    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ teacherId: teacher.teacherId, instructorName: 'Arjun Mehta' });
  });

  it('stops a deactivated teacher from using staff routes', async () => {
    const teacher = await createTeacher(ctx, { fullName: 'Meera Kapoor' });
    expect((await call('GET', '/v1/staff/me', undefined, teacher)).statusCode).toBe(200);

    await call('PATCH', `/v1/admin/teachers/${teacher.teacherId}`, { status: 'inactive' });

    expect((await call('GET', '/v1/staff/me', undefined, teacher)).statusCode).toBe(403);
    const [row] = await ctx.db.select().from(teachers).where(eq(teachers.id, teacher.teacherId));
    expect(row!.status).toBe('inactive');
  });

  it('keeps teachers and students out of teacher management', async () => {
    const teacher = await createTeacher(ctx);
    const student = await createStudent(ctx);

    expect((await call('GET', '/v1/admin/teachers', undefined, teacher)).statusCode).toBe(403);
    expect((await call('GET', '/v1/admin/teachers', undefined, student)).statusCode).toBe(403);
    expect((await call('GET', '/v1/staff/me', undefined, student)).statusCode).toBe(403);
  });
});

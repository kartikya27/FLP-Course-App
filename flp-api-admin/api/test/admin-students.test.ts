import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestContext, type TestContext } from './helpers/app.js';
import { createAdmin, createCourse, createLiveClass, createPaidOrder, createStudent, enroll, minutesFromNow, type TestUser } from './helpers/factories.js';
import { resetDb } from './setup/db.js';

describe('admin: students and access', () => {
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
  const studentGet = (user: TestUser, url: string) => ctx.app.inject({ method: 'GET', url, headers: user.headers });

  it('adds a student by phone, normalizing the number', async () => {
    const res = await call('POST', '/v1/admin/students', { phone: '098765 43210', fullName: 'Asha Verma' });

    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ phone: '+919876543210', fullName: 'Asha Verma', status: 'active' });
  });

  it('refuses a number that already belongs to a student, in any format', async () => {
    await call('POST', '/v1/admin/students', { phone: '9876543210', fullName: 'Asha Verma' });

    const res = await call('POST', '/v1/admin/students', { phone: '+91 98765 43210', fullName: 'Someone Else' });

    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ error: { code: 'STUDENT_EXISTS' } });
  });

  it('rejects an invalid number and a missing name', async () => {
    const phone = await call('POST', '/v1/admin/students', { phone: '12345', fullName: 'Asha Verma' });
    const name = await call('POST', '/v1/admin/students', { phone: '9876543210', fullName: ' ' });

    expect(phone.statusCode).toBe(400);
    expect(name.statusCode).toBe(400);
  });

  it('answers 503 when it cannot create accounts', async () => {
    const bare = await createTestContext({ provisionAuthUser: undefined });
    try {
      const boss = await createAdmin(bare);
      const res = await bare.app.inject({
        method: 'POST',
        url: '/v1/admin/students',
        headers: boss.headers,
        payload: { phone: '9876543210', fullName: 'Asha Verma' },
      });
      expect(res.statusCode).toBe(503);
    } finally {
      await bare.close();
    }
  });

  it('lists and searches students by name or phone, without admins', async () => {
    await createStudent(ctx, { fullName: 'Asha Verma', phone: '+919876543210' });
    await createStudent(ctx, { fullName: 'Ravi Kumar', phone: '+919123456780' });

    const all = (await call('GET', '/v1/admin/students')).json();
    const byName = (await call('GET', '/v1/admin/students?search=ravi')).json();
    const byPhone = (await call('GET', '/v1/admin/students?search=98765')).json();

    expect(all.total).toBe(2);
    expect(byName.items.map((s: { fullName: string }) => s.fullName)).toEqual(['Ravi Kumar']);
    expect(byPhone.items.map((s: { fullName: string }) => s.fullName)).toEqual(['Asha Verma']);
  });

  it('assigns a course, which the student then has, and records who granted it', async () => {
    const student = await createStudent(ctx);
    const { course } = await createCourse(ctx.db, { title: 'Gift course' });

    const res = await call('POST', `/v1/admin/students/${student.id}/enrollments`, { courseId: course.id });

    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ source: 'admin_assigned', status: 'active', item: { type: 'course', title: 'Gift course' } });
    expect((await studentGet(student, '/v1/my/courses')).json().map((m: { course: { id: string } }) => m.course.id)).toEqual([course.id]);
    const [row] = await ctx.db.execute<{ granted_by: string }>(sql`select granted_by from enrollments`);
    expect(row?.granted_by).toBe(admin.id);
  });

  it('refuses to assign a course the student already has', async () => {
    const student = await createStudent(ctx);
    const { course } = await createCourse(ctx.db);
    await enroll(ctx.db, { userId: student.id, courseId: course.id });

    const res = await call('POST', `/v1/admin/students/${student.id}/enrollments`, { courseId: course.id });

    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ error: { code: 'ALREADY_ENROLLED' } });
  });

  it('assigns with an expiry date, which must be in the future', async () => {
    const student = await createStudent(ctx);
    const { course } = await createCourse(ctx.db);

    const past = await call('POST', `/v1/admin/students/${student.id}/enrollments`, { courseId: course.id, expiresAt: minutesFromNow(-5).toISOString() });
    const ok = await call('POST', `/v1/admin/students/${student.id}/enrollments`, { courseId: course.id, expiresAt: minutesFromNow(60 * 24).toISOString() });

    expect(past.statusCode).toBe(400);
    expect(ok.json().expiresAt).toEqual(expect.any(String));
  });

  it('assigns a live class', async () => {
    const student = await createStudent(ctx);
    const c = await createLiveClass(ctx.db, { title: 'Masterclass', pricePaise: 49900 });

    const res = await call('POST', `/v1/admin/students/${student.id}/enrollments`, { liveClassId: c.id });

    expect(res.json()).toMatchObject({ item: { type: 'live_class', title: 'Masterclass' } });
    expect((await studentGet(student, `/v1/live-classes/${c.id}`)).json().hasAccess).toBe(true);
  });

  it('revokes access', async () => {
    const student = await createStudent(ctx);
    const { course } = await createCourse(ctx.db);
    const enrollmentId = (await call('POST', `/v1/admin/students/${student.id}/enrollments`, { courseId: course.id })).json().id;

    const res = await call('DELETE', `/v1/admin/enrollments/${enrollmentId}`);

    expect(res.statusCode).toBe(200);
    expect((await studentGet(student, '/v1/my/courses')).json()).toEqual([]);
    const audit = await ctx.db.execute<{ action: string }>(sql`select action from admin_audit_log order by created_at`);
    expect(audit.map((a) => a.action)).toEqual(['enrollment.create', 'enrollment.revoke']);
  });

  it('shows a student with their access and orders', async () => {
    const student = await createStudent(ctx, { fullName: 'Asha Verma', phone: '+919876543210' });
    const { course } = await createCourse(ctx.db, { title: 'Bought' });
    await createPaidOrder(ctx.db, { userId: student.id, courseId: course.id, amountPaise: 199900 });
    await enroll(ctx.db, { userId: student.id, courseId: course.id });

    const res = (await call('GET', `/v1/admin/students/${student.id}`)).json();

    expect(res.student).toMatchObject({ fullName: 'Asha Verma', phone: '+919876543210' });
    expect(res.enrollments).toEqual([expect.objectContaining({ item: { type: 'course', id: course.id, title: 'Bought' }, isActive: true })]);
    expect(res.orders).toEqual([expect.objectContaining({ itemTitle: 'Bought', amountPaise: 199900, status: 'paid' })]);
  });

  it('blocks and unblocks a student', async () => {
    const student = await createStudent(ctx);

    await call('PATCH', `/v1/admin/students/${student.id}`, { status: 'blocked' });
    const blocked = await studentGet(student, '/v1/courses');
    await call('PATCH', `/v1/admin/students/${student.id}`, { status: 'active' });
    const unblocked = await studentGet(student, '/v1/courses');

    expect(blocked.statusCode).toBe(403);
    expect(unblocked.statusCode).toBe(200);
  });
});

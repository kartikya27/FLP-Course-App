import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestContext, type TestContext } from './helpers/app.js';
import { createAdmin, createBatch, createStudent, createTeacher, type TestTeacher, type TestUser } from './helpers/factories.js';
import { resetDb } from './setup/db.js';

describe('branches', () => {
  let ctx: TestContext;
  let admin: TestUser;
  let teacher: TestTeacher;

  beforeAll(async () => {
    ctx = await createTestContext();
  });

  beforeEach(async () => {
    await resetDb(ctx.db);
    admin = await createAdmin(ctx);
    teacher = await createTeacher(ctx);
  });

  afterAll(async () => {
    await ctx.close();
  });

  const call = (user: TestUser, method: string, url: string, payload?: object) =>
    ctx.app.inject({ method: method as 'GET', url, headers: user.headers, payload });

  async function branch(name: string) {
    const res = await call(admin, 'POST', '/v1/admin/branches', { name, address: `${name} centre` });
    expect(res.statusCode).toBe(201);
    return res.json() as { id: string; name: string };
  }

  it('creates, renames and lists branches with what belongs to them', async () => {
    const delhi = await branch('Delhi');
    await branch('Mumbai');
    expect((await call(admin, 'POST', '/v1/admin/branches', { name: 'delhi' })).statusCode).toBe(409);

    const student = await createStudent(ctx);
    expect((await call(admin, 'PATCH', `/v1/admin/students/${student.id}`, { branchId: delhi.id })).json().branchId).toBe(delhi.id);
    await call(admin, 'PATCH', `/v1/admin/teachers/${teacher.teacherId}`, { branchId: delhi.id });

    const renamed = await call(admin, 'PATCH', `/v1/admin/branches/${delhi.id}`, { name: 'Delhi South' });
    expect(renamed.json()).toMatchObject({ name: 'Delhi South', studentCount: 1, teacherCount: 1, batchCount: 0 });

    const list = (await call(admin, 'GET', '/v1/admin/branches')).json() as Array<{ name: string }>;
    expect(list.map((b) => b.name)).toEqual(['Delhi South', 'Mumbai']);
  });

  it('filters students, batches and teachers by branch', async () => {
    const delhi = await branch('Delhi');
    const mumbai = await branch('Mumbai');
    const created = await call(admin, 'POST', '/v1/admin/students', { phone: '9876500001', fullName: 'Delhi Student', branchId: delhi.id });
    // Adding a student needs auth provisioning, which a test server may not have.
    const delhiStudent = created.statusCode === 201 ? created.json().id : (await createStudent(ctx, { fullName: 'Delhi Student' })).id;
    if (created.statusCode !== 201) await call(admin, 'PATCH', `/v1/admin/students/${delhiStudent}`, { branchId: delhi.id });
    await createStudent(ctx, { fullName: 'No Branch' });

    const byBranch = (await call(admin, 'GET', `/v1/admin/students?branchId=${delhi.id}`)).json();
    expect(byBranch.items.map((s: { fullName: string }) => s.fullName)).toEqual(['Delhi Student']);
    const none = (await call(admin, 'GET', '/v1/admin/students?branchId=none')).json();
    expect(none.items.map((s: { fullName: string }) => s.fullName)).toContain('No Branch');
    expect(none.items.map((s: { fullName: string }) => s.fullName)).not.toContain('Delhi Student');

    const batch = await call(admin, 'POST', '/v1/admin/batches', {
      name: 'Mumbai Morning',
      teacherId: teacher.teacherId,
      startsOn: '2030-01-10',
      branchId: mumbai.id,
    });
    expect(batch.json().branchId).toBe(mumbai.id);
    await createBatch(ctx.db, { teacherId: teacher.teacherId, name: 'Unassigned' });
    const mumbaiBatches = (await call(admin, 'GET', `/v1/admin/batches?branchId=${mumbai.id}`)).json();
    expect(mumbaiBatches.map((b: { name: string }) => b.name)).toEqual(['Mumbai Morning']);

    await call(admin, 'PATCH', `/v1/admin/teachers/${teacher.teacherId}`, { branchId: mumbai.id });
    expect((await call(admin, 'GET', `/v1/admin/teachers?branchId=${mumbai.id}`)).json()).toHaveLength(1);
    expect((await call(admin, 'GET', `/v1/admin/teachers?branchId=${delhi.id}`)).json()).toHaveLength(0);
  });

  it('refuses an unknown branch and keeps people when a branch is deleted', async () => {
    const student = await createStudent(ctx);
    const missing = await call(admin, 'PATCH', `/v1/admin/students/${student.id}`, { branchId: '00000000-0000-4000-8000-000000000000' });
    expect(missing.statusCode).toBe(400);

    const pune = await branch('Pune');
    await call(admin, 'PATCH', `/v1/admin/students/${student.id}`, { branchId: pune.id });
    expect((await call(admin, 'DELETE', `/v1/admin/branches/${pune.id}`)).statusCode).toBe(200);
    const after = (await call(admin, 'GET', `/v1/admin/students/${student.id}`)).json();
    expect(after.student.branchId).toBeNull();
  });

  it('is for admins only', async () => {
    expect((await call(teacher, 'GET', '/v1/admin/branches')).statusCode).toBe(403);
    expect((await call(teacher, 'POST', '/v1/admin/branches', { name: 'Goa' })).statusCode).toBe(403);
  });
});

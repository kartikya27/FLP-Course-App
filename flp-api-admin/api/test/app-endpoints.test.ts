import { eq, sql } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { deviceSessions, enrollments, orders, profiles, teachers } from '../src/db/schema/index.js';
import { EMPTY_APP_CONFIG } from '../src/modules/app-config/app-config.routes.js';
import { createTestContext, type TestContext } from './helpers/app.js';
import {
  addMember,
  createBatch,
  createCourse,
  createLiveClass,
  createPaidOrder,
  createStudent,
  createTeacher,
  enroll,
} from './helpers/factories.js';
import { resetDb } from './setup/db.js';

describe('endpoints the app needs', () => {
  let ctx: TestContext;

  beforeEach(async () => {
    ctx = await createTestContext({
      appConfig: {
        support: { email: 'help@flp.test', phone: '+919800000000', whatsapp: null, website: null, hours: 'Mon–Sat, 10–7' },
        minAppVersion: '1.0',
        updateUrl: null,
      },
    });
    await resetDb(ctx.db);
  });

  afterEach(async () => {
    await ctx.close();
  });

  describe('DELETE /v1/me', () => {
    const del = (headers: { authorization: string }) => ctx.app.inject({ method: 'DELETE', url: '/v1/me', headers });

    it('deletes a student without payments completely', async () => {
      const student = await createStudent(ctx, { phone: '+919876543210' });
      const { course } = await createCourse(ctx.db);
      await enroll(ctx.db, { userId: student.id, courseId: course.id });

      const res = await del(student.headers);

      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ ok: true, keptPaymentRecords: false });
      expect(await ctx.db.select().from(profiles).where(eq(profiles.id, student.id))).toHaveLength(0);
      expect((await ctx.app.inject({ method: 'GET', url: '/v1/me', headers: student.headers })).statusCode).toBe(401);
    });

    it('keeps paid orders under a nameless, blocked profile and removes the rest', async () => {
      const student = await createStudent(ctx, { phone: '+919876543210' });
      await ctx.db.update(profiles).set({ email: 'asha@flp.test' }).where(eq(profiles.id, student.id));
      const { course } = await createCourse(ctx.db);
      await createPaidOrder(ctx.db, { userId: student.id, courseId: course.id, amountPaise: 199900 });
      await enroll(ctx.db, { userId: student.id, courseId: course.id });
      const teacher = await createTeacher(ctx);
      const batch = await createBatch(ctx.db, { courseId: course.id, teacherId: teacher.teacherId });
      await addMember(ctx.db, batch.id, student.id);
      await ctx.db.insert(deviceSessions).values({ userId: student.id, deviceId: 'phone-1' });

      const res = await del(student.headers);

      expect(res.json()).toEqual({ ok: true, keptPaymentRecords: true });
      const [profile] = await ctx.db.select().from(profiles).where(eq(profiles.id, student.id));
      expect(profile).toMatchObject({ fullName: 'Deleted account', phone: null, email: null, status: 'blocked' });
      expect(await ctx.db.select().from(orders).where(eq(orders.userId, student.id))).toHaveLength(1);
      expect(await ctx.db.select().from(enrollments).where(eq(enrollments.userId, student.id))).toHaveLength(0);
      expect(await ctx.db.select().from(deviceSessions).where(eq(deviceSessions.userId, student.id))).toHaveLength(0);
      const members = await ctx.db.execute(sql`select 1 from batch_members where user_id = ${student.id}`);
      expect(members).toHaveLength(0);
      // The old login can't use the app any more.
      expect((await ctx.app.inject({ method: 'GET', url: '/v1/courses', headers: student.headers })).statusCode).toBe(403);
    });

    it("refuses staff accounts", async () => {
      const teacher = await createTeacher(ctx);

      const res = await del(teacher.headers);

      expect(res.statusCode).toBe(403);
      expect(await ctx.db.select().from(teachers).where(eq(teachers.id, teacher.teacherId))).toHaveLength(1);
    });
  });

  it("includes the course's teacher on the course page", async () => {
    const [teacher] = await ctx.db
      .insert(teachers)
      .values({ fullName: 'Meera Kapoor', headline: 'Founder, 12 years in retail', bio: 'Teaches small business.', photoUrl: 'https://cdn.flp.test/m.jpg' })
      .returning();
    const { course } = await createCourse(ctx.db, { teacherId: teacher!.id });
    const { course: plain } = await createCourse(ctx.db);
    const student = await createStudent(ctx);

    const withTeacher = await ctx.app.inject({ method: 'GET', url: `/v1/courses/${course.slug}`, headers: student.headers });
    const without = await ctx.app.inject({ method: 'GET', url: `/v1/courses/${plain.slug}`, headers: student.headers });

    expect(withTeacher.json().teacher).toEqual({
      name: 'Meera Kapoor',
      headline: 'Founder, 12 years in retail',
      bio: 'Teaches small business.',
      photoUrl: 'https://cdn.flp.test/m.jpg',
    });
    expect(without.json().teacher).toBeNull();
  });

  it('links each purchase to its course or class', async () => {
    const student = await createStudent(ctx);
    const { course } = await createCourse(ctx.db, { slug: 'home-business' });
    const liveClass = await createLiveClass(ctx.db, { pricePaise: 49900 });
    await createPaidOrder(ctx.db, { userId: student.id, courseId: course.id, amountPaise: 199900, paidAt: new Date(Date.now() - 1000) });
    await createPaidOrder(ctx.db, { userId: student.id, liveClassId: liveClass.id, amountPaise: 49900 });

    const res = await ctx.app.inject({ method: 'GET', url: '/v1/my/orders', headers: student.headers });

    const items = res.json() as Array<{ itemType: string; courseSlug: string | null; liveClassId: string | null }>;
    expect(items.map((o) => [o.itemType, o.courseSlug, o.liveClassId]).sort()).toEqual(
      [
        ['course', 'home-business', null],
        ['live_class', null, liveClass.id],
      ].sort(),
    );
  });

  it('serves the app config without a login', async () => {
    const res = await ctx.app.inject({ method: 'GET', url: '/v1/app/config' });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      support: { email: 'help@flp.test', phone: '+919800000000', whatsapp: null, website: null, hours: 'Mon–Sat, 10–7' },
      minAppVersion: '1.0',
      updateUrl: null,
    });
  });
});

describe('app config when not set', () => {
  it('is empty', async () => {
    const ctx = await createTestContext();
    const res = await ctx.app.inject({ method: 'GET', url: '/v1/app/config' });
    expect(res.json()).toEqual(EMPTY_APP_CONFIG);
    await ctx.close();
  });
});

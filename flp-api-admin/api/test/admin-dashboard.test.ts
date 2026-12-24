import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestContext, type TestContext } from './helpers/app.js';
import { createAdmin, createCourse, createLiveClass, createPaidOrder, createStudent, enroll, minutesFromNow, type TestUser } from './helpers/factories.js';
import { resetDb } from './setup/db.js';

describe('admin: orders and dashboard', () => {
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

  const call = (url: string) => ctx.app.inject({ method: 'GET', url, headers: admin.headers });

  it('lists orders with the student and item, filtered by status, with the paid total', async () => {
    const student = await createStudent(ctx, { fullName: 'Asha Verma', phone: '+919876543210' });
    const { course } = await createCourse(ctx.db, { title: 'Paid course' });
    await createPaidOrder(ctx.db, { userId: student.id, courseId: course.id, amountPaise: 199900 });

    const all = (await call('/v1/admin/orders')).json();
    const failed = (await call('/v1/admin/orders?status=failed')).json();

    expect(all.items).toEqual([
      expect.objectContaining({
        itemTitle: 'Paid course',
        itemType: 'course',
        amountPaise: 199900,
        status: 'paid',
        student: { id: student.id, fullName: 'Asha Verma', phone: '+919876543210' },
      }),
    ]);
    expect(all.totals).toEqual({ paidPaise: 199900, paidCount: 1 });
    expect(failed.items).toEqual([]);
  });

  it('summarizes revenue, students, access, doubts and what is next', async () => {
    const student = await createStudent(ctx);
    const { course } = await createCourse(ctx.db);
    await createPaidOrder(ctx.db, { userId: student.id, courseId: course.id, amountPaise: 99900 });
    await createPaidOrder(ctx.db, { userId: student.id, courseId: course.id, amountPaise: 50000, paidAt: minutesFromNow(-60 * 24 * 40) });
    await enroll(ctx.db, { userId: student.id, courseId: course.id });
    await createLiveClass(ctx.db, { courseId: course.id, title: 'Next class', startsAt: minutesFromNow(90) });
    await ctx.app.inject({
      method: 'POST',
      url: `/v1/courses/${course.id}/doubts`,
      headers: student.headers,
      payload: { title: 'A question', body: 'Some details about it' },
    });

    const res = (await call('/v1/admin/dashboard')).json();

    expect(res.revenue).toMatchObject({ todayPaise: 99900 });
    expect(res.revenue.monthPaise).toBe(99900);
    expect(res.paidOrders.today).toBe(1);
    expect(res.students).toEqual({ total: 1, newThisWeek: 1 });
    expect(res.activeEnrollments).toBe(1);
    expect(res.openDoubts).toBe(1);
    expect(res.upcomingLiveClasses.map((c: { title: string }) => c.title)).toEqual(['Next class']);
    expect(res.recentOrders).toHaveLength(2);
  });
});

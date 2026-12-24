import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestContext, type TestContext } from './helpers/app.js';
import { createCourse, createStudent } from './helpers/factories.js';
import { resetDb } from './setup/db.js';

describe('admin routes refuse students', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestContext();
  });

  beforeEach(async () => {
    await resetDb(ctx.db);
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('answers 403 and changes nothing', async () => {
    const student = await createStudent(ctx);
    const { course, lessons } = await createCourse(ctx.db);
    const calls: Array<[string, string, object?]> = [
      ['GET', '/v1/admin/dashboard'],
      ['GET', '/v1/admin/courses'],
      ['POST', '/v1/admin/courses', { title: 'Hack', instructorName: 'X', pricePaise: 0 }],
      ['PATCH', `/v1/admin/courses/${course.id}`, { pricePaise: 1 }],
      ['DELETE', `/v1/admin/lessons/${lessons[0]!.id}`],
      ['GET', '/v1/admin/live-classes'],
      ['GET', '/v1/admin/students'],
      ['POST', '/v1/admin/students', { phone: '9123456780', fullName: 'New Person' }],
      ['POST', `/v1/admin/students/${student.id}/enrollments`, { courseId: course.id }],
      ['GET', '/v1/admin/orders'],
    ];

    for (const [method, url, payload] of calls) {
      const res = await ctx.app.inject({ method: method as 'GET', url, headers: student.headers, payload });
      expect([url, res.statusCode]).toEqual([url, 403]);
    }
    const [row] = await ctx.db.execute<{ courses: number; lessons: number; enrollments: number; price: number }>(
      sql`select (select count(*)::int from courses) as courses, (select count(*)::int from lessons) as lessons,
                 (select count(*)::int from enrollments) as enrollments,
                 (select price_paise from courses where id = ${course.id}) as price`,
    );
    expect(row).toEqual({ courses: 1, lessons: 4, enrollments: 0, price: 199900 });
  });
});

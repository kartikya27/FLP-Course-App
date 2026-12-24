import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Db } from '../../db/client.js';
import { courses, doubts, enrollments, liveClasses, orders, profiles } from '../../db/schema/index.js';
import { adminOrderRows, adminOrderSchema, toAdminOrder } from './orders.admin.js';

// Calendar boundaries in IST: "today", "this week" (Monday), "this month".
const istStart = (unit: 'day' | 'week' | 'month') =>
  sql.raw(`(date_trunc('${unit}', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata')`);

export const adminDashboardRoutes: FastifyPluginAsyncZod<{ db: Db }> = async (app, { db }) => {
  const admin = { onRequest: [app.authenticate, app.requireAdmin] };

  app.get(
    '/v1/admin/orders',
    {
      ...admin,
      schema: {
        querystring: z.object({
          status: z.enum(['created', 'paid', 'failed', 'refunded']).optional(),
          page: z.coerce.number().int().min(1).max(1000).default(1),
        }),
        response: {
          200: z.object({
            items: z.array(adminOrderSchema),
            page: z.number().int(),
            pageSize: z.number().int(),
            total: z.number().int(),
            totals: z.object({ paidPaise: z.number().int(), paidCount: z.number().int() }),
          }),
        },
      },
    },
    async (request) => {
      const PAGE_SIZE = 25;
      const { status, page } = request.query;
      const where = status ? eq(orders.status, status) : undefined;
      const rows = await adminOrderRows(db)
        .where(where)
        .limit(PAGE_SIZE)
        .offset((page - 1) * PAGE_SIZE);
      const [count] = await db.select({ total: sql<number>`count(*)::int` }).from(orders).where(where);
      const [totals] = await db
        .select({
          paidPaise: sql<number>`coalesce(sum(${orders.amountPaise}), 0)::int`,
          paidCount: sql<number>`count(*)::int`,
        })
        .from(orders)
        .where(eq(orders.status, 'paid'));
      return {
        items: rows.map(toAdminOrder),
        page,
        pageSize: PAGE_SIZE,
        total: count?.total ?? 0,
        totals: { paidPaise: totals?.paidPaise ?? 0, paidCount: totals?.paidCount ?? 0 },
      };
    },
  );

  app.get(
    '/v1/admin/dashboard',
    {
      ...admin,
      schema: {
        response: {
          200: z.object({
            revenue: z.object({ todayPaise: z.number().int(), weekPaise: z.number().int(), monthPaise: z.number().int() }),
            paidOrders: z.object({ today: z.number().int(), week: z.number().int(), month: z.number().int() }),
            students: z.object({ total: z.number().int(), newThisWeek: z.number().int() }),
            activeEnrollments: z.number().int(),
            openDoubts: z.number().int(),
            upcomingLiveClasses: z.array(
              z.object({
                id: z.uuid(),
                title: z.string(),
                startsAt: z.date(),
                durationMinutes: z.number().int(),
                status: z.enum(['scheduled', 'live', 'ended', 'cancelled']),
                courseTitle: z.string().nullable(),
              }),
            ),
            recentOrders: z.array(adminOrderSchema),
          }),
        },
      },
    },
    async () => {
      const paidSince = (unit: 'day' | 'week' | 'month') =>
        sql<number>`coalesce(sum(${orders.amountPaise}) filter (where ${orders.paidAt} >= ${istStart(unit)}), 0)::int`;
      const countSince = (unit: 'day' | 'week' | 'month') =>
        sql<number>`(count(*) filter (where ${orders.paidAt} >= ${istStart(unit)}))::int`;
      const [money] = await db
        .select({
          todayPaise: paidSince('day'),
          weekPaise: paidSince('week'),
          monthPaise: paidSince('month'),
          today: countSince('day'),
          week: countSince('week'),
          month: countSince('month'),
        })
        .from(orders)
        .where(eq(orders.status, 'paid'));
      const [students] = await db
        .select({
          total: sql<number>`count(*)::int`,
          newThisWeek: sql<number>`(count(*) filter (where ${profiles.createdAt} >= ${istStart('week')}))::int`,
        })
        .from(profiles)
        .where(eq(profiles.role, 'student'));
      const [active] = await db
        .select({ value: sql<number>`count(*)::int` })
        .from(enrollments)
        .where(sql`${enrollments.status} = 'active' and (${enrollments.expiresAt} is null or ${enrollments.expiresAt} > now())`);
      const [open] = await db.select({ value: sql<number>`count(*)::int` }).from(doubts).where(eq(doubts.status, 'open'));
      const upcoming = await db
        .select({ liveClass: liveClasses, courseTitle: courses.title })
        .from(liveClasses)
        .leftJoin(courses, eq(liveClasses.courseId, courses.id))
        .where(
          and(
            inArray(liveClasses.status, ['scheduled', 'live']),
            sql`${liveClasses.startsAt} + make_interval(mins => ${liveClasses.durationMinutes}) > now()`,
          ),
        )
        .orderBy(asc(liveClasses.startsAt))
        .limit(5);
      const recent = await adminOrderRows(db).limit(5);

      return {
        revenue: { todayPaise: money?.todayPaise ?? 0, weekPaise: money?.weekPaise ?? 0, monthPaise: money?.monthPaise ?? 0 },
        paidOrders: { today: money?.today ?? 0, week: money?.week ?? 0, month: money?.month ?? 0 },
        students: { total: students?.total ?? 0, newThisWeek: students?.newThisWeek ?? 0 },
        activeEnrollments: active?.value ?? 0,
        openDoubts: open?.value ?? 0,
        upcomingLiveClasses: upcoming.map((u) => ({
          id: u.liveClass.id,
          title: u.liveClass.title,
          startsAt: u.liveClass.startsAt,
          durationMinutes: u.liveClass.durationMinutes,
          status: u.liveClass.status,
          courseTitle: u.courseTitle,
        })),
        recentOrders: recent.map(toAdminOrder),
      };
    },
  );
};

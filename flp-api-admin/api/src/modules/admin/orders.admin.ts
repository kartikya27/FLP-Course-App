import { desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../../db/client.js';
import { courses, liveClasses, orders, profiles } from '../../db/schema/index.js';

export const adminOrderSchema = z.object({
  id: z.uuid(),
  student: z.object({ id: z.uuid(), fullName: z.string().nullable(), phone: z.string().nullable() }),
  itemType: z.enum(['course', 'live_class']),
  itemTitle: z.string(),
  amountPaise: z.number().int(),
  status: z.enum(['created', 'paid', 'failed', 'refunded']),
  provider: z.enum(['razorpay', 'free']),
  razorpayOrderId: z.string().nullable(),
  createdAt: z.date(),
  paidAt: z.date().nullable(),
});

export function adminOrderRows(db: Db) {
  return db
    .select({
      order: orders,
      studentName: profiles.fullName,
      studentPhone: profiles.phone,
      courseTitle: courses.title,
      liveClassTitle: liveClasses.title,
    })
    .from(orders)
    .innerJoin(profiles, eq(orders.userId, profiles.id))
    .leftJoin(courses, eq(orders.courseId, courses.id))
    .leftJoin(liveClasses, eq(orders.liveClassId, liveClasses.id))
    .orderBy(desc(orders.createdAt))
    .$dynamic();
}

type Row = Awaited<ReturnType<ReturnType<typeof adminOrderRows>['execute']>>[number];

export function toAdminOrder(r: Row) {
  return {
    id: r.order.id,
    student: { id: r.order.userId, fullName: r.studentName, phone: r.studentPhone },
    itemType: r.order.courseId ? ('course' as const) : ('live_class' as const),
    itemTitle: r.courseTitle ?? r.liveClassTitle ?? 'Removed item',
    amountPaise: r.order.amountPaise,
    status: r.order.status,
    provider: r.order.provider,
    razorpayOrderId: r.order.razorpayOrderId,
    createdAt: r.order.createdAt,
    paidAt: r.order.paidAt,
  };
}

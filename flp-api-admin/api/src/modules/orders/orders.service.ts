import { and, eq, inArray, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { courses, enrollments, orders, payments, type Order } from '../../db/schema/index.js';

const DAY_MS = 24 * 60 * 60 * 1000;

// Grants the item of a paid order. Safe to call any number of times, concurrently, from verify
// and from the webhook: only the first call that moves the order to "paid" creates the enrollment.
export async function markOrderPaid(
  db: Db,
  input: { order: Order; razorpayPaymentId: string; method?: string | null; raw?: unknown },
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx
      .insert(payments)
      .values({
        orderId: input.order.id,
        razorpayPaymentId: input.razorpayPaymentId,
        status: 'captured',
        method: input.method ?? null,
        raw: input.raw ?? null,
      })
      .onConflictDoNothing({ target: payments.razorpayPaymentId });

    const [paid] = await tx
      .update(orders)
      .set({ status: 'paid', paidAt: sql`now()` })
      .where(and(eq(orders.id, input.order.id), inArray(orders.status, ['created', 'failed'])))
      .returning();
    if (!paid) return;

    await grantOrderItem(tx as unknown as Db, paid, 'purchase');
  });
}

export async function grantOrderItem(db: Db, order: Order, source: 'purchase' | 'free'): Promise<void> {
  let expiresAt: Date | null = null;
  if (order.courseId) {
    const [course] = await db
      .select({ validityDays: courses.validityDays })
      .from(courses)
      .where(eq(courses.id, order.courseId));
    if (course?.validityDays) {
      expiresAt = new Date((order.paidAt ?? new Date()).getTime() + course.validityDays * DAY_MS);
    }
  }
  // A student who already has active access keeps it; the partial unique index makes this a no-op.
  await db
    .insert(enrollments)
    .values({
      userId: order.userId,
      courseId: order.courseId,
      liveClassId: order.liveClassId,
      source,
      orderId: order.id,
      expiresAt,
    })
    .onConflictDoNothing();
}

export async function markOrderFailed(db: Db, orderId: string): Promise<void> {
  await db.update(orders).set({ status: 'failed' }).where(and(eq(orders.id, orderId), eq(orders.status, 'created')));
}

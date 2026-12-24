import { and, eq, inArray, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { courses, enrollments, liveClasses, orders, payments, profiles, type Order } from '../../db/schema/index.js';
import { receiptEmail } from '../messaging/emails.js';
import { emailQuietly, type Mailer } from '../messaging/messaging.js';
import type { Notifier } from '../notifications/notifier.js';

const DAY_MS = 24 * 60 * 60 * 1000;

// Grants the item of a paid order. Safe to call any number of times, concurrently, from verify
// and from the webhook: only the first call that moves the order to "paid" creates the enrollment
// (and gets the paid order back; the others get null).
export async function markOrderPaid(
  db: Db,
  input: { order: Order; razorpayPaymentId: string; method?: string | null; raw?: unknown },
): Promise<Order | null> {
  return db.transaction(async (tx) => {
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
    if (!paid) return null;

    await grantOrderItem(tx as unknown as Db, paid, 'purchase');
    return paid;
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

// "Payment received" for the buyer, once per order.
export async function notifyOrderPaid(db: Db, notifier: Notifier, order: Order): Promise<void> {
  const [course] = order.courseId
    ? await db.select({ title: courses.title, slug: courses.slug }).from(courses).where(eq(courses.id, order.courseId))
    : [];
  const [liveClass] = order.liveClassId
    ? await db.select({ title: liveClasses.title }).from(liveClasses).where(eq(liveClasses.id, order.liveClassId))
    : [];
  const item = course?.title ?? liveClass?.title ?? 'your purchase';
  await notifier.notify([order.userId], {
    kind: 'payment',
    title: 'Payment received',
    body: `₹${(order.amountPaise / 100).toLocaleString('en-IN')} paid for ${item}. You have access now.`,
    data: course
      ? { screen: 'CoursePlayer', slug: course.slug }
      : order.liveClassId
        ? { screen: 'LiveClass', liveClassId: order.liveClassId }
        : { screen: 'Orders' },
  });
}

// Emails the buyer a receipt when their profile has an email. Never throws.
export async function emailReceipt(
  db: Db,
  mailer: Mailer | null,
  log: { warn(obj: object, msg: string): void },
  order: Order,
): Promise<void> {
  await emailQuietly(mailer, log, async () => {
    const [buyer] = await db
      .select({ email: profiles.email, name: profiles.fullName })
      .from(profiles)
      .where(eq(profiles.id, order.userId));
    if (!buyer?.email) return null;
    const [course] = order.courseId
      ? await db.select({ title: courses.title }).from(courses).where(eq(courses.id, order.courseId))
      : [];
    const [liveClass] = order.liveClassId
      ? await db.select({ title: liveClasses.title }).from(liveClasses).where(eq(liveClasses.id, order.liveClassId))
      : [];
    return receiptEmail({
      to: buyer.email,
      name: buyer.name,
      orderId: order.id,
      item: course?.title ?? liveClass?.title ?? 'your purchase',
      amountPaise: order.amountPaise,
      paidAt: order.paidAt ?? new Date(),
    });
  });
}

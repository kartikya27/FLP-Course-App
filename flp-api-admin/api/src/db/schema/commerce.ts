import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { courses } from './catalog.js';
import { liveClasses } from './live.js';
import { profiles } from './profiles.js';

export const orderStatus = pgEnum('order_status', ['created', 'paid', 'failed', 'refunded']);
export const orderProvider = pgEnum('order_provider', ['razorpay', 'free']);
export const paymentStatus = pgEnum('payment_status', ['captured', 'failed', 'refunded']);
export const enrollmentSource = pgEnum('enrollment_source', ['purchase', 'free', 'admin_assigned']);
export const enrollmentStatus = pgEnum('enrollment_status', ['active', 'revoked']);

const exactlyOneItem = (courseId: unknown, liveClassId: unknown) =>
  sql`(${courseId} is null) <> (${liveClassId} is null)`;

export const orders = pgTable(
  'orders',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    courseId: uuid('course_id').references(() => courses.id, { onDelete: 'restrict' }),
    liveClassId: uuid('live_class_id').references(() => liveClasses.id, { onDelete: 'restrict' }),
    amountPaise: integer('amount_paise').notNull(),
    currency: text('currency').notNull().default('INR'),
    status: orderStatus('status').notNull().default('created'),
    provider: orderProvider('provider').notNull(),
    razorpayOrderId: text('razorpay_order_id').unique(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    paidAt: timestamp('paid_at', { withTimezone: true }),
  },
  (t) => [
    check('orders_one_item_check', exactlyOneItem(t.courseId, t.liveClassId)),
    check('orders_amount_check', sql`${t.amountPaise} >= 0`),
    index('orders_user_idx').on(t.userId),
  ],
).enableRLS();

export const payments = pgTable(
  'payments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    razorpayPaymentId: text('razorpay_payment_id').notNull().unique(),
    status: paymentStatus('status').notNull(),
    method: text('method'),
    raw: jsonb('raw'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('payments_order_idx').on(t.orderId)],
).enableRLS();

export const enrollments = pgTable(
  'enrollments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    courseId: uuid('course_id').references(() => courses.id, { onDelete: 'cascade' }),
    liveClassId: uuid('live_class_id').references(() => liveClasses.id, { onDelete: 'cascade' }),
    source: enrollmentSource('source').notNull(),
    orderId: uuid('order_id').references(() => orders.id, { onDelete: 'set null' }),
    grantedBy: uuid('granted_by').references(() => profiles.id, { onDelete: 'set null' }),
    status: enrollmentStatus('status').notNull().default('active'),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('enrollments_one_item_check', exactlyOneItem(t.courseId, t.liveClassId)),
    uniqueIndex('enrollments_active_course_uq')
      .on(t.userId, t.courseId)
      .where(sql`${t.status} = 'active' and ${t.courseId} is not null`),
    uniqueIndex('enrollments_active_live_class_uq')
      .on(t.userId, t.liveClassId)
      .where(sql`${t.status} = 'active' and ${t.liveClassId} is not null`),
  ],
).enableRLS();

export type Order = typeof orders.$inferSelect;
export type Enrollment = typeof enrollments.$inferSelect;

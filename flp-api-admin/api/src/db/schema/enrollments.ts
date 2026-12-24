import { sql } from 'drizzle-orm';
import { index, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { courses } from './courses.js';
import { profiles } from './profiles.js';

export const enrollmentSource = pgEnum('enrollment_source', [
  'purchase',
  'admin_assigned',
  // Given by an external system through /v1/integration (the LMS).
  'lms_assigned',
]);
export const enrollmentStatus = pgEnum('enrollment_status', ['active', 'revoked']);

export const enrollments = pgTable(
  'enrollments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    courseId: uuid('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'restrict' }),
    source: enrollmentSource('source').notNull(),
    // Name of the integration client that gave the access, for lms_assigned.
    grantedBy: text('granted_by'),
    status: enrollmentStatus('status').notNull().default('active'),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('enrollments_active_course_unique')
      .on(t.userId, t.courseId)
      .where(sql`${t.status} = 'active'`),
    index('enrollments_course_idx').on(t.courseId),
  ],
).enableRLS();

export type Enrollment = typeof enrollments.$inferSelect;

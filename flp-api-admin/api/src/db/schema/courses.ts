import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { profiles } from './profiles.js';

export const courseStatus = pgEnum('course_status', ['draft', 'published', 'archived']);

export const courses = pgTable(
  'courses',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    title: text('title').notNull(),
    slug: text('slug').notNull().unique(),
    shortDescription: text('short_description'),
    description: text('description'),
    thumbnailUrl: text('thumbnail_url'),
    instructorName: text('instructor_name'),
    pricePaise: integer('price_paise').notNull().default(0),
    // Days of access after enrolling; null = no end date.
    validityDays: integer('validity_days'),
    status: courseStatus('status').notNull().default('draft'),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('courses_price_not_negative', sql`${t.pricePaise} >= 0`),
    check('courses_validity_positive', sql`${t.validityDays} > 0`),
  ],
).enableRLS();

// Teachers who see the course in the app. Independent of `instructor_name`, which is only a label.
export const courseTeachers = pgTable(
  'course_teachers',
  {
    courseId: uuid('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.courseId, t.userId] }), index('course_teachers_user_idx').on(t.userId)],
).enableRLS();

export type Course = typeof courses.$inferSelect;
export type CourseStatus = (typeof courseStatus.enumValues)[number];

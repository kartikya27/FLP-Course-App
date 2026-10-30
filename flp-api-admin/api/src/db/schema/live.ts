import { sql } from 'drizzle-orm';
import { check, index, integer, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { courses } from './catalog.js';

export const liveClassStatus = pgEnum('live_class_status', ['scheduled', 'live', 'ended', 'cancelled']);

export const liveClasses = pgTable(
  'live_classes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    courseId: uuid('course_id').references(() => courses.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    instructorName: text('instructor_name').notNull(),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    durationMinutes: integer('duration_minutes').notNull(),
    // Null when the class only comes with its course; required for a standalone class.
    pricePaise: integer('price_paise'),
    zoomMeetingId: text('zoom_meeting_id'),
    zoomPasscode: text('zoom_passcode'),
    status: liveClassStatus('status').notNull().default('scheduled'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('live_classes_sellable_check', sql`${t.courseId} is not null or ${t.pricePaise} is not null`),
    check('live_classes_price_check', sql`${t.pricePaise} is null or ${t.pricePaise} >= 0`),
    check('live_classes_duration_check', sql`${t.durationMinutes} > 0`),
    index('live_classes_starts_at_idx').on(t.startsAt),
  ],
).enableRLS();

export type LiveClass = typeof liveClasses.$inferSelect;

import { index, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { courses, lessons } from './catalog.js';
import { profiles } from './profiles.js';

export const doubtStatus = pgEnum('doubt_status', ['open', 'answered']);

export const doubts = pgTable(
  'doubts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    courseId: uuid('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    lessonId: uuid('lesson_id').references(() => lessons.id, { onDelete: 'set null' }),
    authorId: uuid('author_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    body: text('body').notNull(),
    status: doubtStatus('status').notNull().default('open'),
    lastActivityAt: timestamp('last_activity_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('doubts_course_activity_idx').on(t.courseId, t.lastActivityAt)],
).enableRLS();

export const doubtReplies = pgTable(
  'doubt_replies',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    doubtId: uuid('doubt_id')
      .notNull()
      .references(() => doubts.id, { onDelete: 'cascade' }),
    authorId: uuid('author_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    body: text('body').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('doubt_replies_doubt_idx').on(t.doubtId, t.createdAt)],
).enableRLS();

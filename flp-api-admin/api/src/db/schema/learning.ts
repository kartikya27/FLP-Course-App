import { integer, pgTable, primaryKey, timestamp, uuid } from 'drizzle-orm/pg-core';
import { lessons } from './catalog.js';
import { profiles } from './profiles.js';

export const lessonProgress = pgTable(
  'lesson_progress',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    lessonId: uuid('lesson_id')
      .notNull()
      .references(() => lessons.id, { onDelete: 'cascade' }),
    positionSeconds: integer('position_seconds').notNull().default(0),
    // The furthest point of the video the student has really watched. It grows no faster than
    // the fastest playback speed allows (see learning/watch.ts), so skipping ahead earns nothing.
    watchedSeconds: integer('watched_seconds').notNull().default(0),
    // When watching was last credited; the next report may add at most the time since then.
    creditedAt: timestamp('credited_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.lessonId] })],
).enableRLS();

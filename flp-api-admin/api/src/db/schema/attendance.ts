import { index, pgEnum, pgTable, primaryKey, timestamp, uuid } from 'drizzle-orm/pg-core';
import { attendanceMode } from './batches.js';
import { liveClasses } from './live.js';
import { profiles } from './profiles.js';

export const attendanceStatus = pgEnum('attendance_status', ['present', 'absent']);

// One student's attendance for one class. A row appears when the student picks how they'll attend,
// joins from the app (marked present automatically), or a teacher marks them.
export const classAttendance = pgTable(
  'class_attendance',
  {
    liveClassId: uuid('live_class_id')
      .notNull()
      .references(() => liveClasses.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    // How the student attends this class; null = their usual mode in the batch.
    mode: attendanceMode('mode'),
    // When the student chose the mode for this class in the app.
    modeRequestedAt: timestamp('mode_requested_at', { withTimezone: true }),
    // Null until marked.
    status: attendanceStatus('status'),
    // Who marked it; null when it was marked automatically by joining from the app.
    markedBy: uuid('marked_by').references(() => profiles.id, { onDelete: 'set null' }),
    markedAt: timestamp('marked_at', { withTimezone: true }),
    // First time the student pressed Join in the app.
    joinedAt: timestamp('joined_at', { withTimezone: true }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.liveClassId, t.userId] }), index('class_attendance_user_idx').on(t.userId)],
).enableRLS();

export type ClassAttendance = typeof classAttendance.$inferSelect;
export type AttendanceMode = (typeof attendanceMode.enumValues)[number];
export type AttendanceStatus = (typeof attendanceStatus.enumValues)[number];

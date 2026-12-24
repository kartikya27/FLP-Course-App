import { sql } from 'drizzle-orm';
import { bigint, check, index, integer, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { batches } from './batches.js';
import { courses } from './catalog.js';
import { teachers } from './teachers.js';

export const liveClassStatus = pgEnum('live_class_status', ['scheduled', 'live', 'ended', 'cancelled']);

export const liveClasses = pgTable(
  'live_classes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    courseId: uuid('course_id').references(() => courses.id, { onDelete: 'cascade' }),
    // A batch session: only the batch's members can see and join it.
    batchId: uuid('batch_id').references(() => batches.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    // Display copy of the teacher's name, kept in sync by the API.
    instructorName: text('instructor_name').notNull(),
    teacherId: uuid('teacher_id').references(() => teachers.id, { onDelete: 'set null' }),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    durationMinutes: integer('duration_minutes').notNull(),
    // Null when the class only comes with its course; required for a standalone class.
    pricePaise: integer('price_paise'),
    zoomMeetingId: text('zoom_meeting_id'),
    zoomPasscode: text('zoom_passcode'),
    zoomJoinUrl: text('zoom_join_url'),
    // Minutes the teacher added while the class ran; the class ends at start + duration + this.
    extendedMinutes: integer('extended_minutes').notNull().default(0),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    // When students were reminded that the class starts soon (push and notification page).
    reminderSentAt: timestamp('reminder_sent_at', { withTimezone: true }),
    status: liveClassStatus('status').notNull().default('scheduled'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      'live_classes_sellable_check',
      sql`${t.courseId} is not null or ${t.pricePaise} is not null or ${t.batchId} is not null`,
    ),
    check('live_classes_extension_check', sql`${t.extendedMinutes} between 0 and 180`),
    check('live_classes_price_check', sql`${t.pricePaise} is null or ${t.pricePaise} >= 0`),
    check('live_classes_duration_check', sql`${t.durationMinutes} > 0`),
    index('live_classes_starts_at_idx').on(t.startsAt),
    index('live_classes_batch_idx').on(t.batchId),
  ],
).enableRLS();

export type LiveClass = typeof liveClasses.$inferSelect;

export const recordingStatus = pgEnum('recording_status', ['pending', 'copying', 'ready', 'failed']);

// Zoom cloud recordings, copied into Bunny Stream (FLP's own video storage).
export const classRecordings = pgTable(
  'class_recordings',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    liveClassId: uuid('live_class_id')
      .notNull()
      .references(() => liveClasses.id, { onDelete: 'cascade' }),
    zoomFileId: text('zoom_file_id').notNull().unique(),
    recordingType: text('recording_type').notNull(),
    // Zoom's download link plus its short-lived token; cleared once the copy is done.
    downloadUrl: text('download_url'),
    startedAt: timestamp('started_at', { withTimezone: true }),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    fileSize: bigint('file_size', { mode: 'number' }),
    status: recordingStatus('status').notNull().default('pending'),
    bunnyVideoId: text('bunny_video_id'),
    attempts: integer('attempts').notNull().default(0),
    error: text('error'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('class_recordings_class_idx').on(t.liveClassId), index('class_recordings_status_idx').on(t.status)],
).enableRLS();

export type ClassRecording = typeof classRecordings.$inferSelect;

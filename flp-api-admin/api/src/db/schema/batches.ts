import { sql } from 'drizzle-orm';
import {
  check,
  date,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { branches } from './branches.js';
import { courses } from './catalog.js';
import { profiles } from './profiles.js';
import { teachers } from './teachers.js';

export const batchStatus = pgEnum('batch_status', ['active', 'completed', 'archived']);

// A small group of students taught together by one teacher, usually for one course.
export const batches = pgTable(
  'batches',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    courseId: uuid('course_id').references(() => courses.id, { onDelete: 'set null' }),
    teacherId: uuid('teacher_id')
      .notNull()
      .references(() => teachers.id, { onDelete: 'restrict' }),
    startsOn: date('starts_on').notNull(),
    endsOn: date('ends_on'),
    capacity: integer('capacity'),
    status: batchStatus('status').notNull().default('active'),
    branchId: uuid('branch_id').references(() => branches.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('batches_capacity_check', sql`${t.capacity} is null or ${t.capacity} > 0`),
    check('batches_dates_check', sql`${t.endsOn} is null or ${t.endsOn} >= ${t.startsOn}`),
    index('batches_teacher_idx').on(t.teacherId),
    index('batches_branch_idx').on(t.branchId),
  ],
).enableRLS();

// How a batch student attends: online (joins the Zoom class from the app) or offline (in the
// classroom; the teacher marks their attendance).
export const attendanceMode = pgEnum('attendance_mode', ['online', 'offline']);

export const batchMembers = pgTable(
  'batch_members',
  {
    batchId: uuid('batch_id')
      .notNull()
      .references(() => batches.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    addedBy: uuid('added_by').references(() => profiles.id, { onDelete: 'set null' }),
    addedAt: timestamp('added_at', { withTimezone: true }).notNull().defaultNow(),
    // The student's usual way of attending; they can change it for a single class.
    mode: attendanceMode('mode').notNull().default('online'),
  },
  (t) => [primaryKey({ columns: [t.batchId, t.userId] }), index('batch_members_user_idx').on(t.userId)],
).enableRLS();

// announcement: teacher → every member. to_teacher: a student → the teacher (no other student sees it).
// to_student: teacher → one student (private message, or a reply tagging that student).
export const batchMessageKind = pgEnum('batch_message_kind', ['announcement', 'to_teacher', 'to_student']);

export const batchMessages = pgTable(
  'batch_messages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    batchId: uuid('batch_id')
      .notNull()
      .references(() => batches.id, { onDelete: 'cascade' }),
    senderId: uuid('sender_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    kind: batchMessageKind('kind').notNull(),
    recipientId: uuid('recipient_id').references(() => profiles.id, { onDelete: 'cascade' }),
    replyToId: uuid('reply_to_id').references((): AnyPgColumn => batchMessages.id, { onDelete: 'set null' }),
    body: text('body').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (t) => [
    check('batch_messages_recipient_check', sql`(${t.kind} = 'to_student') = (${t.recipientId} is not null)`),
    check('batch_messages_body_check', sql`char_length(${t.body}) between 1 and 2000`),
    index('batch_messages_batch_idx').on(t.batchId, t.createdAt),
  ],
).enableRLS();

// Where each person (student or staff) has read a batch chat up to.
export const batchReads = pgTable(
  'batch_reads',
  {
    batchId: uuid('batch_id')
      .notNull()
      .references(() => batches.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    lastReadAt: timestamp('last_read_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.batchId, t.userId] })],
).enableRLS();

export type Batch = typeof batches.$inferSelect;
export type BatchMember = typeof batchMembers.$inferSelect;
export type BatchMessage = typeof batchMessages.$inferSelect;

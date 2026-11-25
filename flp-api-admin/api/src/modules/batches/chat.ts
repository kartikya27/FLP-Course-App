import { aliasedTable, and, asc, desc, eq, gt, inArray, isNull, lt, or, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../../db/client.js';
import { batchMessages, batchReads, profiles, teachers, type BatchMessage, type ProfileRole } from '../../db/schema/index.js';

// Privacy (spec Phase 3): a student sees announcements, their own messages, and messages addressed
// to them. Nothing else — no other student's message, name, or a reply sent to someone else.
export function visibleToStudent(batchId: string, studentId: string): SQL {
  return and(
    eq(batchMessages.batchId, batchId),
    isNull(batchMessages.deletedAt),
    or(
      eq(batchMessages.kind, 'announcement'),
      eq(batchMessages.senderId, studentId),
      eq(batchMessages.recipientId, studentId),
    ),
  )!;
}

export const liveInBatch = (batchId: string) => and(eq(batchMessages.batchId, batchId), isNull(batchMessages.deletedAt))!;

const sender = aliasedTable(profiles, 'sender');
const recipient = aliasedTable(profiles, 'recipient');
const senderTeacher = aliasedTable(teachers, 'sender_teacher');

function messageRows(db: Db) {
  return db
    .select({
      message: batchMessages,
      senderName: sql<string | null>`coalesce(${senderTeacher.fullName}, ${sender.fullName})`,
      senderRole: sender.role,
      recipientName: recipient.fullName,
    })
    .from(batchMessages)
    .innerJoin(sender, eq(batchMessages.senderId, sender.id))
    .leftJoin(senderTeacher, eq(senderTeacher.profileId, sender.id))
    .leftJoin(recipient, eq(batchMessages.recipientId, recipient.id))
    .$dynamic();
}

export interface MessageRow {
  message: BatchMessage;
  senderName: string | null;
  senderRole: ProfileRole;
  recipientName: string | null;
}

export const PAGE_SIZE = 100;
const PREVIEW = 140;

export const pageQuery = z.object({
  // Newer than this (polling for new messages) or older than this (loading earlier ones).
  after: z.coerce.date().optional(),
  before: z.coerce.date().optional(),
});

// Oldest first; the latest page unless `before` asks for earlier messages.
export async function listMessages(db: Db, where: SQL, page: { after?: Date; before?: Date }): Promise<MessageRow[]> {
  const found: MessageRow[] = await messageRows(db)
    .where(
      and(
        where,
        page.after ? gt(batchMessages.createdAt, page.after) : undefined,
        page.before ? lt(batchMessages.createdAt, page.before) : undefined,
      ),
    )
    .orderBy(page.after ? asc(batchMessages.createdAt) : desc(batchMessages.createdAt))
    .limit(PAGE_SIZE);
  return page.after ? found : found.reverse();
}

export async function loadMessages(db: Db, where: SQL): Promise<MessageRow[]> {
  return messageRows(db).where(where);
}

// The quoted messages, but only those the viewer may see.
export async function replyPreviews(db: Db, rows: MessageRow[], visible: SQL) {
  const ids = [...new Set(rows.map((r) => r.message.replyToId).filter((id): id is string => Boolean(id)))];
  if (!ids.length) return new Map<string, MessageRow>();
  const found: MessageRow[] = await messageRows(db).where(and(inArray(batchMessages.id, ids), visible));
  return new Map(found.map((r) => [r.message.id, r]));
}

const isStaffRole = (role: string) => role === 'teacher' || role === 'admin';

export const studentMessageSchema = z.object({
  id: z.uuid(),
  kind: z.enum(['announcement', 'to_teacher', 'to_student']),
  body: z.string(),
  createdAt: z.date(),
  mine: z.boolean(),
  // True for a message only the teacher and this student can see.
  isPrivate: z.boolean(),
  sender: z.object({ name: z.string(), isTeacher: z.boolean() }),
  replyTo: z.object({ id: z.uuid(), body: z.string(), senderName: z.string() }).nullable(),
});

function studentSenderName(row: MessageRow, viewerId: string) {
  if (row.message.senderId === viewerId) return 'You';
  // Every other message a student can see was sent by staff.
  return row.senderName ?? 'FLP team';
}

export function toStudentMessage(row: MessageRow, viewerId: string, previews: Map<string, MessageRow>) {
  const m = row.message;
  const quoted = m.replyToId ? previews.get(m.replyToId) : undefined;
  return {
    id: m.id,
    kind: m.kind,
    body: m.body,
    createdAt: m.createdAt,
    mine: m.senderId === viewerId,
    isPrivate: m.kind !== 'announcement',
    sender: { name: studentSenderName(row, viewerId), isTeacher: isStaffRole(row.senderRole) },
    replyTo: quoted
      ? { id: quoted.message.id, body: quoted.message.body.slice(0, PREVIEW), senderName: studentSenderName(quoted, viewerId) }
      : null,
  };
}

export const staffMessageSchema = z.object({
  id: z.uuid(),
  kind: z.enum(['announcement', 'to_teacher', 'to_student']),
  body: z.string(),
  createdAt: z.date(),
  mine: z.boolean(),
  sender: z.object({ id: z.uuid(), name: z.string(), isTeacher: z.boolean() }),
  recipient: z.object({ id: z.uuid(), name: z.string() }).nullable(),
  replyTo: z.object({ id: z.uuid(), body: z.string(), senderName: z.string() }).nullable(),
});

export function toStaffMessage(row: MessageRow, viewerId: string, previews: Map<string, MessageRow>) {
  const m = row.message;
  const quoted = m.replyToId ? previews.get(m.replyToId) : undefined;
  return {
    id: m.id,
    kind: m.kind,
    body: m.body,
    createdAt: m.createdAt,
    mine: m.senderId === viewerId,
    sender: { id: m.senderId, name: row.senderName ?? 'Student', isTeacher: isStaffRole(row.senderRole) },
    recipient: m.recipientId ? { id: m.recipientId, name: row.recipientName ?? 'Student' } : null,
    replyTo: quoted
      ? { id: quoted.message.id, body: quoted.message.body.slice(0, PREVIEW), senderName: quoted.senderName ?? 'Student' }
      : null,
  };
}

export async function markRead(db: Db, batchId: string, userId: string) {
  await db
    .insert(batchReads)
    .values({ batchId, userId })
    .onConflictDoUpdate({ target: [batchReads.batchId, batchReads.userId], set: { lastReadAt: sql`now()` } });
}

// Messages after the viewer's last read that they can see and did not send. Written with explicit
// aliases because it runs as a subquery of a batches query.
export function unreadCountSql(userId: string, extra: SQL) {
  return sql<number>`(select count(*)::int from batch_messages bm
    where bm.batch_id = "batches"."id" and bm.deleted_at is null and bm.sender_id <> ${userId} and ${extra}
      and bm.created_at > coalesce((select r.last_read_at from batch_reads r
        where r.batch_id = bm.batch_id and r.user_id = ${userId}), '-infinity'::timestamptz))`;
}

export const studentUnread = (userId: string) => sql`(bm.kind = 'announcement' or bm.recipient_id = ${userId})`;
export const staffUnread = sql`bm.kind = 'to_teacher'`;

export type { BatchMessage };

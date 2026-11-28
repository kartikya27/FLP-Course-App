import { check, index, integer, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

// student: a phone number, code sent by WhatsApp or SMS. staff: an admin or teacher email.
export const loginCodePurpose = pgEnum('login_code_purpose', ['student', 'staff']);

// One-time login codes the API sends itself (instead of Supabase). Only a keyed hash of the code
// is kept. A new code for the same person replaces the older one.
export const loginCodes = pgTable(
  'login_codes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    purpose: loginCodePurpose('purpose').notNull(),
    // E.164 phone for students, lower-case email for staff.
    target: text('target').notNull(),
    codeHash: text('code_hash').notNull(),
    // whatsapp, sms or email.
    channel: text('channel').notNull(),
    attempts: integer('attempts').notNull().default(0),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    // Set when the code is used, or replaced by a newer one.
    consumedAt: timestamp('consumed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('login_codes_target_idx').on(t.purpose, t.target, t.createdAt),
    check('login_codes_attempts_check', sql`${t.attempts} >= 0`),
  ],
).enableRLS();

export type LoginCode = typeof loginCodes.$inferSelect;

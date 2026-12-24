import { index, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { authUsers } from 'drizzle-orm/supabase';
import { branches } from './branches.js';

export const profileRole = pgEnum('profile_role', ['student', 'admin', 'teacher']);
export const profileStatus = pgEnum('profile_status', ['active', 'blocked']);

export const profiles = pgTable('profiles', {
  id: uuid('id')
    .primaryKey()
    .references(() => authUsers.id, { onDelete: 'cascade' }),
  role: profileRole('role').notNull().default('student'),
  fullName: text('full_name'),
  phone: text('phone').unique(),
  email: text('email'),
  status: profileStatus('status').notNull().default('active'),
  // A student's branch (centre); null until the admin sets one.
  branchId: uuid('branch_id').references(() => branches.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('profiles_branch_idx').on(t.branchId)]).enableRLS();

export type Profile = typeof profiles.$inferSelect;
export type ProfileRole = (typeof profileRole.enumValues)[number];

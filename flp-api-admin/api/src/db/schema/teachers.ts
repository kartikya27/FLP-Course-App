import { sql } from 'drizzle-orm';
import { pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { branches } from './branches.js';
import { profiles } from './profiles.js';

export const teacherStatus = pgEnum('teacher_status', ['active', 'inactive']);

// Teachers are added by the admin. One with an email gets a login (a profile with role teacher).
export const teachers = pgTable(
  'teachers',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    profileId: uuid('profile_id')
      .unique()
      .references(() => profiles.id, { onDelete: 'set null' }),
    fullName: text('full_name').notNull(),
    email: text('email'),
    phone: text('phone'),
    headline: text('headline').notNull().default(''),
    bio: text('bio').notNull().default(''),
    photoUrl: text('photo_url'),
    // Zoom user (email or id) that hosts this teacher's meetings; null uses the account default.
    zoomUser: text('zoom_user'),
    status: teacherStatus('status').notNull().default('active'),
    branchId: uuid('branch_id').references(() => branches.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('teachers_email_idx').on(sql`lower(${t.email})`)],
).enableRLS();

export type Teacher = typeof teachers.$inferSelect;

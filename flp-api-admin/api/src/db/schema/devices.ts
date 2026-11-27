import { sql } from 'drizzle-orm';
import { index, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { profiles } from './profiles.js';

// A phone a user is signed in on. A student may be signed in on one phone at a time: signing in
// on a new one revokes the others (see sessions/device-sessions.ts). The push token lets the
// server reach the phone with notifications, and tell a replaced phone to sign out at once.
export const deviceSessions = pgTable(
  'device_sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    // Chosen by the app on install; the same phone signing in again reuses its row.
    deviceId: text('device_id').notNull(),
    deviceName: text('device_name'),
    platform: text('platform'),
    pushToken: text('push_token'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
  },
  (t) => [
    index('device_sessions_user_idx').on(t.userId),
    uniqueIndex('device_sessions_user_device_idx').on(t.userId, t.deviceId),
  ],
).enableRLS();

// What the app's notification page lists. Push notifications are sent for the same rows.
export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    title: text('title').notNull(),
    body: text('body').notNull(),
    // Where tapping it goes in the app, e.g. { screen: 'Batch', batchId }.
    data: jsonb('data').$type<Record<string, string>>().notNull().default(sql`'{}'::jsonb`),
    sentBy: uuid('sent_by').references(() => profiles.id, { onDelete: 'set null' }),
    readAt: timestamp('read_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('notifications_user_created_idx').on(t.userId, t.createdAt)],
).enableRLS();

export type DeviceSession = typeof deviceSessions.$inferSelect;
export type Notification = typeof notifications.$inferSelect;

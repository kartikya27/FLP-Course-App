import { sql } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createLocalAuthUserProvisioner } from '../src/modules/auth/demo-auth.js';
import { seedDemoData } from '../src/modules/seed/demo-data.js';
import { createTestDb, resetDb } from './setup/db.js';

describe('seedDemoData', () => {
  const db = createTestDb();

  beforeEach(async () => {
    await resetDb(db);
  });

  afterAll(async () => {
    await db.$client.end();
  });

  const count = async (table: string, where = 'true') =>
    Number((await db.execute<{ c: string }>(sql.raw(`select count(*)::text as c from ${table} where ${where}`)))[0]?.c);

  it('creates published courses with lessons, one free, and live classes including one live now', async () => {
    await seedDemoData(db);

    expect(await count('courses', "status = 'published'")).toBe(5);
    expect(await count('courses', 'price_paise = 0')).toBe(1);
    expect(await count('lessons')).toBeGreaterThanOrEqual(20);
    expect(await count('lessons', 'is_free_preview')).toBeGreaterThanOrEqual(4);
    expect(await count('live_classes', 'batch_id is null')).toBe(5);
    expect(
      await count(
        'live_classes',
        'batch_id is null and starts_at <= now() and starts_at + make_interval(mins => duration_minutes) > now()',
      ),
    ).toBe(1);
    expect(await count('live_classes', 'course_id is null and price_paise > 0')).toBe(1);
  });

  it('can run again without duplicating anything, and moves live class times forward', async () => {
    await seedDemoData(db, { now: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) });
    await seedDemoData(db);

    expect(await count('categories')).toBe(4);
    expect(await count('courses')).toBe(5);
    expect(await count('live_classes', 'batch_id is null')).toBe(5);
    expect(await count('live_classes', 'batch_id is null and starts_at > now()')).toBe(3);
  });

  it('adds teachers with logins and a demo batch with students, classes, a recording and a chat', async () => {
    const provision = createLocalAuthUserProvisioner(db);
    await seedDemoData(db, { provision });
    await seedDemoData(db, { provision });

    expect(await count('teachers', "email = 'teacher@flp.com' and profile_id is not null")).toBe(1);
    expect(await count('courses', 'teacher_id is null')).toBe(0);
    expect(await count('batches')).toBe(1);
    expect(await count('batch_members')).toBe(4);
    expect(await count('profiles', "phone = '+919876543210'")).toBe(1);
    expect(await count('live_classes', 'batch_id is not null')).toBe(5);
    expect(
      await count('live_classes', 'batch_id is not null and starts_at <= now() and starts_at + make_interval(mins => duration_minutes) > now()'),
    ).toBe(1);
    expect(await count('class_recordings', "status = 'ready'")).toBe(1);
    expect(await count('batch_messages')).toBe(5);
    expect(await count('batch_messages', "kind = 'to_student'")).toBe(1);
  });
});

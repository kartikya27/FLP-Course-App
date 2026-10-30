import { sql } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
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
    expect(await count('live_classes')).toBe(5);
    expect(
      await count('live_classes', 'starts_at <= now() and starts_at + make_interval(mins => duration_minutes) > now()'),
    ).toBe(1);
    expect(await count('live_classes', 'course_id is null and price_paise > 0')).toBe(1);
  });

  it('can run again without duplicating anything, and moves live class times forward', async () => {
    await seedDemoData(db, { now: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) });
    await seedDemoData(db);

    expect(await count('categories')).toBe(4);
    expect(await count('courses')).toBe(5);
    expect(await count('live_classes')).toBe(5);
    expect(await count('live_classes', 'starts_at > now()')).toBe(3);
  });
});

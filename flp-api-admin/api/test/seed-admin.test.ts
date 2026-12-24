import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { seedAdmin } from '../src/modules/profiles/seed-admin.js';
import { createAuthUser, createTestDb, resetDb } from './setup/db.js';

describe('seedAdmin', () => {
  const db = createTestDb();

  beforeEach(async () => {
    await resetDb(db);
  });

  afterAll(async () => {
    await db.$client.end();
  });

  it('creates the auth user and gives the profile the admin role', async () => {
    const created: Array<{ email: string; password: string }> = [];
    const upsertUser = async (email: string, password: string) => {
      created.push({ email, password });
      return { id: await createAuthUser(db), created: true };
    };

    const profile = await seedAdmin(db, upsertUser, { email: 'Owner@FLP.example ', password: 's3cret-pass' });

    expect(created).toEqual([{ email: 'owner@flp.example', password: 's3cret-pass' }]);
    expect(profile).toMatchObject({ role: 'admin', status: 'active', email: 'owner@flp.example', fullName: 'FLP Admin' });
  });

  it('runs again for the same email: same account, new password, still admin', async () => {
    const id = await createAuthUser(db);
    const passwords: string[] = [];
    const upsertUser = async (_email: string, password: string) => {
      passwords.push(password);
      return { id, created: passwords.length === 1 };
    };

    await seedAdmin(db, upsertUser, { email: 'owner@flp.example', password: 'first-pass' });
    const again = await seedAdmin(db, upsertUser, { email: 'owner@flp.example', password: 'second-pass' });

    expect(passwords).toEqual(['first-pass', 'second-pass']);
    expect(again).toMatchObject({ id, role: 'admin' });
  });

  it('refuses a short password before touching any account', async () => {
    const upsertUser = async () => {
      throw new Error('should not be called');
    };

    await expect(seedAdmin(db, upsertUser, { email: 'owner@flp.example', password: 'short' })).rejects.toThrow(
      /at least 8 characters/,
    );
  });
});

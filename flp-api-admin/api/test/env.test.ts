import { describe, expect, it } from 'vitest';
import { loadEnv } from '../src/config/env.js';

const required = {
  DATABASE_URL: 'postgresql://localhost:5432/flp',
  SUPABASE_URL: 'https://abc.supabase.co',
};

describe('loadEnv', () => {
  it('applies defaults', () => {
    const env = loadEnv(required);

    expect(env.PORT).toBe(4000);
    expect(env.HOST).toBe('0.0.0.0');
    expect(env.NODE_ENV).toBe('development');
    expect(env.SUPABASE_SERVICE_ROLE_KEY).toBeUndefined();
  });

  it('rejects an invalid port', () => {
    expect(() => loadEnv({ ...required, PORT: 'abc' })).toThrow(/PORT/);
  });

  it('requires DATABASE_URL and SUPABASE_URL', () => {
    expect(() => loadEnv({})).toThrow(/DATABASE_URL[\s\S]*SUPABASE_URL/);
  });
});

describe('INTEGRATION_KEY_HASHES', () => {
  const base = { DATABASE_URL: 'postgresql://localhost/x', SUPABASE_URL: 'https://x.supabase.co' };

  it('is off by default and reads several keys', () => {
    const hash = 'ab'.repeat(32);
    expect(loadEnv(base).INTEGRATION_KEY_HASHES).toEqual([]);
    expect(
      loadEnv({ ...base, INTEGRATION_KEY_HASHES: `lms:${hash}, lms:${hash}` }).INTEGRATION_KEY_HASHES.map((k) => k.name),
    ).toEqual(['lms', 'lms']);
  });

  it('refuses a key that was not hashed', () => {
    expect(() => loadEnv({ ...base, INTEGRATION_KEY_HASHES: 'lms:flpk_secret' })).toThrow(/INTEGRATION_KEY_HASHES/);
  });
});

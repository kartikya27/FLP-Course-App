import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { createSupabaseAuthUserProvisioner } from '../src/modules/auth/demo-auth.js';

// A Supabase stand-in whose createUser answers as given.
function fakeSupabase(answer: { id?: string; error?: string }) {
  return {
    auth: {
      admin: {
        createUser: async () =>
          answer.error ? { data: { user: null }, error: { message: answer.error } } : { data: { user: { id: answer.id } }, error: null },
      },
    },
  } as unknown as SupabaseClient;
}

describe('creating the login for a new student', () => {
  it('creates a new Supabase login', async () => {
    const provision = createSupabaseAuthUserProvisioner(fakeSupabase({ id: 'new-id' }), async () => 'old-id');
    expect(await provision({ phone: '+919876543210' })).toBe('new-id');
  });

  it('reuses the login that already has the number (its profile was removed)', async () => {
    const asked: unknown[] = [];
    const provision = createSupabaseAuthUserProvisioner(
      fakeSupabase({ error: 'A user with this phone number has already been registered' }),
      async (identity) => {
        asked.push(identity);
        return 'old-id';
      },
    );
    expect(await provision({ phone: '+919876543210' })).toBe('old-id');
    expect(asked).toEqual([{ phone: '+919876543210', email: undefined }]);
  });

  it('fails plainly when there is no login to reuse', async () => {
    const provision = createSupabaseAuthUserProvisioner(fakeSupabase({ error: 'Database error' }), async () => null);
    await expect(provision({ phone: '+919876543210' })).rejects.toMatchObject({ statusCode: 502, code: 'UPSTREAM_ERROR' });
  });
});

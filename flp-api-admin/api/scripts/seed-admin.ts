// Creates (or updates) the admin who logs in to the admin panel with email and password.
// The password is stored hashed by Supabase Auth, not in any setting.
//
//   Local database:          npm run seed:admin -w api -- --email owner@example.com
//   Hosted (Supabase) one:   npm run seed:admin:hosted -w api -- --email owner@example.com
//
// It asks for the password without showing it. Run it again to change the password.
import { parseArgs } from 'node:util';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { loadEnv } from '../src/config/env.js';
import { createDb } from '../src/db/client.js';
import { MIN_ADMIN_PASSWORD, seedAdmin } from '../src/modules/profiles/seed-admin.js';
import { askHidden } from './lib/prompt.js';

const { values } = parseArgs({
  options: { email: { type: 'string' }, password: { type: 'string' } },
});
if (!values.email) {
  console.error('Usage: npm run seed:admin:hosted -w api -- --email <email>');
  process.exit(1);
}

const env = loadEnv();
if (!env.SUPABASE_SERVICE_ROLE_KEY) {
  console.error('SUPABASE_SERVICE_ROLE_KEY (the sb_secret_ key) is missing from the env file');
  process.exit(1);
}

let password = values.password ?? process.env.SEED_ADMIN_PASSWORD ?? '';
if (!password) {
  password = await askHidden(`New password for ${values.email} (at least ${MIN_ADMIN_PASSWORD} characters): `);
  const again = await askHidden('Type it again: ');
  if (password !== again) {
    console.error('The two passwords are different. Nothing was changed.');
    process.exit(1);
  }
}

async function findUserId(supabase: SupabaseClient, email: string): Promise<string | null> {
  for (let page = 1; page <= 50; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error(`Could not list Supabase users: ${error.message}`);
    const match = data.users.find((u) => u.email?.toLowerCase() === email);
    if (match) return match.id;
    if (data.users.length < 1000) return null;
  }
  return null;
}

const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const db = createDb(env.DATABASE_URL);

try {
  const profile = await seedAdmin(
    db,
    async (email, pass) => {
      const { data, error } = await supabase.auth.admin.createUser({ email, password: pass, email_confirm: true });
      if (!error) return { id: data.user.id, created: true };
      // Already registered (e.g. from an earlier demo login): set the new password on that account.
      const id = await findUserId(supabase, email);
      if (!id) throw new Error(`Could not create the Supabase user: ${error.message}`);
      const update = await supabase.auth.admin.updateUserById(id, { password: pass, email_confirm: true });
      if (update.error) throw new Error(`Could not set the password: ${update.error.message}`);
      return { id, created: false };
    },
    { email: values.email, password },
  );
  console.log(`Admin ready: ${profile.email}. Log in to the admin panel with this email and the password you just set.`);
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  await db.$client.end();
}

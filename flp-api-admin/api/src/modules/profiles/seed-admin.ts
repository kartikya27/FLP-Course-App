import type { Db } from '../../db/client.js';
import type { Profile } from '../../db/schema/index.js';
import { ensureProfile, setProfileRole, updateProfile } from './profiles.repo.js';

// Creates the login user, or sets a new password on the existing one with that email.
export type UpsertAuthUser = (email: string, password: string) => Promise<{ id: string; created: boolean }>;

export const MIN_ADMIN_PASSWORD = 8;

// An admin who logs in with email and password stored (hashed) in Supabase Auth. Safe to run again:
// it keeps the same account and only sets the new password.
export async function seedAdmin(
  db: Db,
  upsertUser: UpsertAuthUser,
  input: { email: string; password: string },
): Promise<Profile> {
  const email = input.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Enter a valid email address');
  if (input.password.length < MIN_ADMIN_PASSWORD) {
    throw new Error(`Use a password of at least ${MIN_ADMIN_PASSWORD} characters`);
  }

  const user = await upsertUser(email, input.password);
  let profile = await ensureProfile(db, { id: user.id, phone: null, email });
  if (profile.role !== 'admin') profile = await setProfileRole(db, user.id, 'admin');
  if (!profile.fullName) profile = await updateProfile(db, user.id, { fullName: 'FLP Admin' });
  return profile;
}

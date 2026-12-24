import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { courseTeachers, profiles, type Profile } from '../../db/schema/index.js';
import { AppError } from '../../lib/errors.js';
import { ensureProfile, setProfileRole } from '../profiles/profiles.repo.js';

export type CreatePhoneUser = (phone: string) => Promise<{ id: string }>;

export interface PersonInput {
  phone: string;
  fullName: string;
}

// Someone who signed up in the app but has not opened it since has a login and maybe no profile yet.
// Supabase stores auth.users.phone without the "+".
async function findAuthUserId(db: Db, phone: string): Promise<string | null> {
  const rows = await db.execute<{ id: string }>(
    sql`select id from auth.users where phone = ${phone.slice(1)} limit 1`,
  );
  return rows[0]?.id ?? null;
}

async function findOrCreateLogin(db: Db, phone: string, create?: CreatePhoneUser): Promise<string> {
  const existing = await findAuthUserId(db, phone);
  if (existing) return existing;
  if (!create) {
    throw new AppError(503, 'LOGINS_NOT_CONFIGURED', 'The course app cannot create logins: SUPABASE_SERVICE_ROLE_KEY is missing.');
  }
  try {
    return (await create(phone)).id;
  } catch (err) {
    // Created by a request at the same moment.
    const raced = await findAuthUserId(db, phone);
    if (raced) return raced;
    throw new AppError(502, 'UPSTREAM_ERROR', `The login could not be created: ${(err as Error).message}`);
  }
}

/**
 * Finds the person by phone number, or creates a login they can use with an OTP straight away.
 * The number is the identity: it is what people log in to the app with.
 */
export async function ensurePerson(
  db: Db,
  input: PersonInput,
  role: 'student' | 'teacher',
  create?: CreatePhoneUser,
): Promise<Profile> {
  let [profile] = await db.select().from(profiles).where(eq(profiles.phone, input.phone));

  if (!profile) {
    const id = await findOrCreateLogin(db, input.phone, create);
    profile = await ensureProfile(db, { id, phone: input.phone, email: null });
  }

  if (profile.role === 'admin') {
    throw new AppError(409, 'IS_ADMIN', 'This phone number belongs to an admin of the course app.');
  }

  // A name the person entered in the app wins.
  if (!profile.fullName) {
    const [named] = await db
      .update(profiles)
      .set({ fullName: input.fullName, updatedAt: sql`now()` })
      .where(and(eq(profiles.id, profile.id), isNull(profiles.fullName)))
      .returning();
    profile = named ?? profile;
  }

  // Never the other way round: enrolling a teacher in a course must not take their teacher access.
  if (role === 'teacher' && profile.role === 'student') {
    profile = await setProfileRole(db, profile.id, 'teacher');
  }
  return profile;
}

export function listTeachers(db: Db): Promise<Profile[]> {
  return db
    .select()
    .from(profiles)
    .where(eq(profiles.role, 'teacher'))
    .orderBy(asc(profiles.fullName), asc(profiles.id));
}

export async function getTeacher(db: Db, id: string): Promise<Profile> {
  const [profile] = await db
    .select()
    .from(profiles)
    .where(and(eq(profiles.id, id), eq(profiles.role, 'teacher')));
  if (!profile) throw new AppError(404, 'TEACHER_NOT_FOUND', 'Teacher not found in the course app.');
  return profile;
}

/** The login stays: the person can still use the app as a student. */
export async function removeTeacherAccess(db: Db, id: string): Promise<void> {
  await getTeacher(db, id);
  await db.transaction(async (tx) => {
    await tx.delete(courseTeachers).where(eq(courseTeachers.userId, id));
    await tx
      .update(profiles)
      .set({ role: 'student', updatedAt: sql`now()` })
      .where(eq(profiles.id, id));
  });
}

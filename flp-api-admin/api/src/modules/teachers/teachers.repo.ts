import { and, eq, isNull, ne, or, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { courses, liveClasses, profiles, teachers, type Profile, type Teacher } from '../../db/schema/index.js';
import { AppError } from '../../lib/errors.js';
import type { ProvisionAuthUser } from '../auth/demo-auth.js';
import { ensureProfile, setProfileRole, updateProfile } from '../profiles/profiles.repo.js';

export async function teacherForProfile(db: Db, profileId: string): Promise<Teacher | undefined> {
  const [row] = await db.select().from(teachers).where(eq(teachers.profileId, profileId));
  return row;
}

export async function findTeacher(db: Db, id: string): Promise<Teacher> {
  const [row] = await db.select().from(teachers).where(eq(teachers.id, id));
  if (!row) throw new AppError(404, 'TEACHER_NOT_FOUND', 'Teacher not found');
  return row;
}

// The teacher picked for a course or class, which must be active.
export async function assignableTeacher(db: Db, id: string): Promise<Teacher> {
  const [row] = await db.select().from(teachers).where(eq(teachers.id, id));
  if (!row || row.status !== 'active') throw new AppError(400, 'VALIDATION_ERROR', 'Choose an active teacher');
  return row;
}

// Gives a teacher with an email a login: an auth user and a profile with role teacher.
// An existing account with that email is reused (an admin keeps the admin role).
export async function ensureTeacherLogin(
  db: Db,
  teacher: Teacher,
  provision: ProvisionAuthUser | undefined,
): Promise<Profile | null> {
  if (teacher.profileId) {
    const [linked] = await db.select().from(profiles).where(eq(profiles.id, teacher.profileId));
    if (linked) return linked.role === 'student' ? setProfileRole(db, linked.id, 'teacher') : linked;
  }
  if (!teacher.email || !provision) return null;

  const email = teacher.email.toLowerCase();
  // A phone-login student types their own email and it is never checked, so it can't claim a staff
  // login. (A profile without a phone got its email from a real email login.)
  const [existing] = await db
    .select({ id: profiles.id })
    .from(profiles)
    .where(and(eq(sql`lower(${profiles.email})`, email), or(ne(profiles.role, 'student'), isNull(profiles.phone))));
  const id = existing?.id ?? (await provision({ email }));
  let profile = await ensureProfile(db, { id, phone: null, email });
  if (profile.role === 'student') profile = await setProfileRole(db, id, 'teacher');
  if (!profile.fullName) profile = await updateProfile(db, id, { fullName: teacher.fullName });
  await db.update(teachers).set({ profileId: id, updatedAt: sql`now()` }).where(eq(teachers.id, teacher.id));
  return profile;
}

// Courses and classes keep a display copy of the teacher's name.
export async function syncTeacherName(db: Db, teacherId: string, fullName: string): Promise<void> {
  await db.update(courses).set({ instructorName: fullName }).where(eq(courses.teacherId, teacherId));
  await db.update(liveClasses).set({ instructorName: fullName }).where(eq(liveClasses.teacherId, teacherId));
}

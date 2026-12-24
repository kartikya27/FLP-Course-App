import { and, asc, desc, eq, isNotNull, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { adminAuditLog, courses, enrollments, profiles, teachers, type Course, type Profile, type Teacher } from '../../db/schema/index.js';
import { AppError } from '../../lib/errors.js';
import { normalizeIndianPhone } from '../../lib/phone.js';
import type { ProvisionAuthUser } from '../auth/demo-auth.js';
import { ensureProfile, updateProfile } from '../profiles/profiles.repo.js';
import { ensureTeacherLogin, findTeacher } from '../teachers/teachers.repo.js';

// What an external system did is kept in the audit log, without an admin and with its name.
export async function recordClientAudit(
  db: Db,
  client: string,
  entry: { action: string; entityType: string; entityId: string; details?: object },
): Promise<void> {
  await db.insert(adminAuditLog).values({ ...entry, adminId: null, details: { ...entry.details, client } });
}

const noAccounts = () =>
  new AppError(503, 'ACCOUNTS_NOT_CONFIGURED', 'The course app cannot create logins: it needs the Supabase service-role key.');

export async function findCourse(db: Db, id: string): Promise<Course> {
  const [course] = await db.select().from(courses).where(eq(courses.id, id));
  if (!course) throw new AppError(404, 'COURSE_NOT_FOUND', 'Course not found in the course app.');
  return course;
}

// --- Teachers ---

export function activeTeachers(db: Db): Promise<Teacher[]> {
  return db.select().from(teachers).where(eq(teachers.status, 'active')).orderBy(asc(teachers.fullName));
}

/** Finds the teacher by email, the thing they log in with, or adds them. Their profile here is not overwritten. */
export async function giveTeacherAccess(
  db: Db,
  input: { email: string; fullName: string; phone?: string | null },
  provision: ProvisionAuthUser | undefined,
): Promise<{ teacher: Teacher; created: boolean }> {
  const byEmail = eq(sql`lower(${teachers.email})`, input.email);
  let [teacher] = await db.select().from(teachers).where(byEmail);
  if (!teacher?.profileId && !provision) throw noAccounts();

  let created = false;
  if (!teacher) {
    const [added] = await db
      .insert(teachers)
      .values({ email: input.email, fullName: input.fullName, phone: normalizeIndianPhone(input.phone ?? '') })
      .onConflictDoNothing()
      .returning();
    created = Boolean(added);
    // Nothing returned: added by a request at the same moment.
    teacher = added ?? (await db.select().from(teachers).where(byEmail))[0]!;
  } else if (teacher.status !== 'active') {
    await db.update(teachers).set({ status: 'active', updatedAt: sql`now()` }).where(eq(teachers.id, teacher.id));
  }

  await ensureTeacherLogin(db, teacher, provision);
  return { teacher: await findTeacher(db, teacher.id), created };
}

/** Inactive teachers cannot log in. Their courses, batches and history stay. */
export async function removeTeacherAccess(db: Db, id: string): Promise<void> {
  const teacher = await findTeacher(db, id);
  await db.update(teachers).set({ status: 'inactive', updatedAt: sql`now()` }).where(eq(teachers.id, teacher.id));
}

// --- Students ---

/** Finds the student by phone number, the thing they log in with, or creates the login. */
async function ensureStudent(
  db: Db,
  input: { phone: string; fullName: string },
  provision: ProvisionAuthUser | undefined,
): Promise<Profile> {
  const phone = normalizeIndianPhone(input.phone);
  if (!phone) throw new AppError(400, 'VALIDATION_ERROR', 'Not a valid 10-digit mobile number');

  const find = async () => (await db.select().from(profiles).where(eq(profiles.phone, phone)))[0];
  let profile = await find();
  if (!profile) {
    if (!provision) throw noAccounts();
    const id = await provision({ phone });
    try {
      profile = await ensureProfile(db, { id, phone, email: null });
    } catch (err) {
      // The number is unique: a request at the same moment added it.
      profile = await find();
      if (!profile) throw err;
    }
  }
  if (profile.role !== 'student') {
    throw new AppError(409, 'NOT_A_STUDENT', 'This number belongs to a staff account of the course app.');
  }
  if (profile.status === 'blocked') {
    throw new AppError(409, 'STUDENT_BLOCKED', 'This student is blocked in the course app.');
  }
  // A name the student entered in the app wins.
  return profile.fullName ? profile : updateProfile(db, profile.id, { fullName: input.fullName });
}

export async function giveCourse(
  db: Db,
  course: Course,
  input: { phone: string; fullName: string },
  client: string,
  provision: ProvisionAuthUser | undefined,
): Promise<{ id: string; added: boolean }> {
  const student = await ensureStudent(db, input, provision);

  const added = await db.transaction(async (tx) => {
    // Expired access still counts as "active" for the unique index: close it first.
    await tx
      .update(enrollments)
      .set({ status: 'revoked' })
      .where(
        and(
          eq(enrollments.userId, student.id),
          eq(enrollments.courseId, course.id),
          eq(enrollments.status, 'active'),
          sql`${enrollments.expiresAt} <= now()`,
        ),
      );
    const [enrollment] = await tx
      .insert(enrollments)
      .values({
        userId: student.id,
        courseId: course.id,
        source: 'admin_assigned',
        expiresAt: course.validityDays ? sql`now() + make_interval(days => ${course.validityDays})` : null,
      })
      .onConflictDoNothing()
      .returning();
    if (enrollment) {
      // Also marks the access as given by this client: only that can be taken back by it.
      await recordClientAudit(tx as unknown as Db, client, {
        action: 'enrollment.create',
        entityType: 'enrollment',
        entityId: enrollment.id,
        details: { studentId: student.id, courseId: course.id },
      });
    }
    return Boolean(enrollment);
  });
  return { id: student.id, added };
}

const givenByClient = sql<boolean>`exists (
  select 1 from ${adminAuditLog} a
  where a.entity_id = "enrollments"."id" and a.action = 'enrollment.create' and a.details->>'client' is not null
)`;

export async function courseStudents(db: Db, courseId: string) {
  const rows = await db
    .select({ enrollment: enrollments, fullName: profiles.fullName, phone: profiles.phone, givenByClient })
    .from(enrollments)
    .innerJoin(profiles, eq(profiles.id, enrollments.userId))
    .where(
      and(
        eq(enrollments.courseId, courseId),
        eq(enrollments.status, 'active'),
        sql`(${enrollments.expiresAt} is null or ${enrollments.expiresAt} > now())`,
        isNotNull(enrollments.courseId),
      ),
    )
    .orderBy(asc(profiles.fullName), desc(enrollments.createdAt));
  return rows.map(({ enrollment, givenByClient: ours, ...person }) => ({
    id: enrollment.userId,
    ...person,
    source: ours ? ('lms_assigned' as const) : enrollment.source,
    startsAt: enrollment.startsAt,
    expiresAt: enrollment.expiresAt,
  }));
}

export async function takeCourse(db: Db, courseId: string, userId: string, client: string): Promise<void> {
  const [current] = await db
    .select({ id: enrollments.id, source: enrollments.source, givenByClient })
    .from(enrollments)
    .where(and(eq(enrollments.courseId, courseId), eq(enrollments.userId, userId), eq(enrollments.status, 'active')));
  if (!current) throw new AppError(404, 'NOT_ENROLLED', 'This student does not have the course.');
  if (!current.givenByClient) {
    throw new AppError(
      409,
      'NOT_ASSIGNED_HERE',
      current.source === 'admin_assigned'
        ? 'This course was given in the app’s own admin panel. Remove it there.'
        : 'This student got the course in the app, so it cannot be removed from here.',
    );
  }
  await db.update(enrollments).set({ status: 'revoked' }).where(eq(enrollments.id, current.id));
  await recordClientAudit(db, client, {
    action: 'enrollment.revoke',
    entityType: 'enrollment',
    entityId: current.id,
    details: { studentId: userId },
  });
}

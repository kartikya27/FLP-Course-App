import { and, eq, gt, inArray, isNull, or, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { batchMembers, enrollments, type Enrollment, type Profile } from '../../db/schema/index.js';

// "Active access" (spec §6): status active and not expired.
const isActive = () =>
  and(eq(enrollments.status, 'active'), or(isNull(enrollments.expiresAt), gt(enrollments.expiresAt, sql`now()`)));

export async function activeCourseEnrollment(
  db: Db,
  userId: string,
  courseId: string,
): Promise<Enrollment | undefined> {
  const [row] = await db
    .select()
    .from(enrollments)
    .where(and(eq(enrollments.userId, userId), eq(enrollments.courseId, courseId), isActive()))
    .limit(1);
  return row;
}

export async function activeCourseEnrollments(db: Db, userId: string): Promise<Enrollment[]> {
  return db
    .select()
    .from(enrollments)
    .where(and(eq(enrollments.userId, userId), sql`${enrollments.courseId} is not null`, isActive()));
}

export async function enrolledCourseIds(db: Db, userId: string, courseIds: string[]): Promise<Set<string>> {
  if (courseIds.length === 0) return new Set();
  const rows = await db
    .select({ courseId: enrollments.courseId })
    .from(enrollments)
    .where(and(eq(enrollments.userId, userId), inArray(enrollments.courseId, courseIds), isActive()));
  return new Set(rows.map((r) => r.courseId!));
}

export async function enrolledLiveClassIds(db: Db, userId: string): Promise<Set<string>> {
  const rows = await db
    .select({ liveClassId: enrollments.liveClassId })
    .from(enrollments)
    .where(and(eq(enrollments.userId, userId), sql`${enrollments.liveClassId} is not null`, isActive()));
  return new Set(rows.map((r) => r.liveClassId!));
}

export async function memberBatchIds(db: Db, userId: string): Promise<Set<string>> {
  const rows = await db.select({ batchId: batchMembers.batchId }).from(batchMembers).where(eq(batchMembers.userId, userId));
  return new Set(rows.map((r) => r.batchId));
}

export async function isBatchMember(db: Db, userId: string, batchId: string): Promise<boolean> {
  const [row] = await db
    .select({ batchId: batchMembers.batchId })
    .from(batchMembers)
    .where(and(eq(batchMembers.batchId, batchId), eq(batchMembers.userId, userId)));
  return Boolean(row);
}

// A batch session is open to the batch's members only. Any other live class is open to students
// enrolled in it, or in the course it belongs to.
export async function hasLiveClassAccess(
  db: Db,
  profile: Profile,
  liveClass: { id: string; courseId: string | null; batchId?: string | null },
): Promise<boolean> {
  if (profile.role === 'admin') return true;
  if (liveClass.batchId) return isBatchMember(db, profile.id, liveClass.batchId);
  const [row] = await db
    .select({ id: enrollments.id })
    .from(enrollments)
    .where(
      and(
        eq(enrollments.userId, profile.id),
        isActive(),
        liveClass.courseId
          ? or(eq(enrollments.liveClassId, liveClass.id), eq(enrollments.courseId, liveClass.courseId))
          : eq(enrollments.liveClassId, liveClass.id),
      ),
    )
    .limit(1);
  return Boolean(row);
}

// Everyone a live class is for: its batch's members, or the students enrolled in it or its course.
export async function liveClassParticipantIds(
  db: Db,
  liveClass: { id: string; courseId: string | null; batchId?: string | null },
): Promise<string[]> {
  if (liveClass.batchId) {
    const rows = await db
      .select({ userId: batchMembers.userId })
      .from(batchMembers)
      .where(eq(batchMembers.batchId, liveClass.batchId));
    return rows.map((r) => r.userId);
  }
  const rows = await db
    .selectDistinct({ userId: enrollments.userId })
    .from(enrollments)
    .where(
      and(
        isActive(),
        liveClass.courseId
          ? or(eq(enrollments.liveClassId, liveClass.id), eq(enrollments.courseId, liveClass.courseId))
          : eq(enrollments.liveClassId, liveClass.id),
      ),
    );
  return rows.map((r) => r.userId);
}

import { and, asc, eq, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { enrollments, profiles, type Course } from '../../db/schema/index.js';
import { AppError } from '../../lib/errors.js';
import { hasActiveAccess } from '../courses/courses.repo.js';

/** @returns false when the student already has access. */
export async function enroll(db: Db, course: Course, userId: string, client: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    // An expired enrollment still counts as "active" for the unique index: close it first.
    await tx
      .update(enrollments)
      .set({ status: 'revoked', updatedAt: sql`now()` })
      .where(
        and(
          eq(enrollments.userId, userId),
          eq(enrollments.courseId, course.id),
          eq(enrollments.status, 'active'),
          sql`${enrollments.expiresAt} <= now()`,
        ),
      );

    const added = await tx
      .insert(enrollments)
      .values({
        userId,
        courseId: course.id,
        source: 'lms_assigned',
        grantedBy: client,
        expiresAt: course.validityDays ? sql`now() + make_interval(days => ${course.validityDays})` : null,
      })
      .onConflictDoNothing()
      .returning({ id: enrollments.id });
    return added.length > 0;
  });
}

export function listCourseStudents(db: Db, courseId: string) {
  return db
    .select({
      id: profiles.id,
      fullName: profiles.fullName,
      phone: profiles.phone,
      source: enrollments.source,
      startsAt: enrollments.startsAt,
      expiresAt: enrollments.expiresAt,
    })
    .from(enrollments)
    .innerJoin(profiles, eq(profiles.id, enrollments.userId))
    .where(and(eq(enrollments.courseId, courseId), hasActiveAccess))
    .orderBy(asc(profiles.fullName), asc(profiles.id));
}

export async function revoke(db: Db, courseId: string, userId: string): Promise<void> {
  const [current] = await db
    .select()
    .from(enrollments)
    .where(
      and(eq(enrollments.courseId, courseId), eq(enrollments.userId, userId), eq(enrollments.status, 'active')),
    );
  if (!current) throw new AppError(404, 'NOT_ENROLLED', 'This student is not in the course.');
  if (current.source !== 'lms_assigned') {
    throw new AppError(
      409,
      'NOT_ASSIGNED_HERE',
      current.source === 'purchase'
        ? 'This student bought the course in the app, so it cannot be removed from here.'
        : 'This course was assigned in the app’s own admin panel. Remove it there.',
    );
  }
  await db
    .update(enrollments)
    .set({ status: 'revoked', updatedAt: sql`now()` })
    .where(eq(enrollments.id, current.id));
}

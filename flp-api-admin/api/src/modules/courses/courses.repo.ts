import { and, asc, count, desc, eq, gt, isNull, ne, or, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { courses, courseTeachers, enrollments, type Course } from '../../db/schema/index.js';
import { AppError } from '../../lib/errors.js';

export type CourseInput = Partial<
  Pick<
    Course,
    | 'title'
    | 'shortDescription'
    | 'description'
    | 'thumbnailUrl'
    | 'instructorName'
    | 'pricePaise'
    | 'validityDays'
    | 'status'
  >
>;

// "Active access" as defined in the spec: not revoked and not expired.
export const hasActiveAccess = and(
  eq(enrollments.status, 'active'),
  or(isNull(enrollments.expiresAt), gt(enrollments.expiresAt, sql`now()`)),
);

export function slugify(title: string): string {
  return (
    title
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'course'
  );
}

export async function getCourse(db: Db, id: string): Promise<Course> {
  const [course] = await db.select().from(courses).where(eq(courses.id, id));
  if (!course) throw new AppError(404, 'COURSE_NOT_FOUND', 'Course not found.');
  return course;
}

export async function createCourse(db: Db, input: CourseInput & { title: string }): Promise<Course> {
  const base = slugify(input.title);
  const publishedAt = input.status === 'published' ? new Date() : null;

  // The slug is unique: on a clash, try again with a random ending.
  for (let attempt = 0; attempt < 5; attempt++) {
    const slug = attempt === 0 ? base : `${base}-${Math.random().toString(36).slice(2, 7)}`;
    const [course] = await db
      .insert(courses)
      .values({ ...input, slug, publishedAt })
      .onConflictDoNothing({ target: courses.slug })
      .returning();
    if (course) return course;
  }
  throw new Error(`No free slug for "${input.title}"`);
}

export async function updateCourse(db: Db, id: string, patch: CourseInput): Promise<Course> {
  await getCourse(db, id);
  const [course] = await db
    .update(courses)
    .set({
      ...patch,
      // Keeps the date of the first time it was published.
      ...(patch.status === 'published' ? { publishedAt: sql`coalesce(${courses.publishedAt}, now())` } : {}),
      updatedAt: sql`now()`,
    })
    .where(eq(courses.id, id))
    .returning();
  return course!;
}

function activeStudents(db: Db) {
  return db
    .select({ courseId: enrollments.courseId, total: count().as('total') })
    .from(enrollments)
    .where(hasActiveAccess)
    .groupBy(enrollments.courseId)
    .as('active_students');
}

export async function listCoursesWithCounts(db: Db) {
  const students = activeStudents(db);
  const rows = await db
    .select({ course: courses, studentsCount: students.total })
    .from(courses)
    .leftJoin(students, eq(students.courseId, courses.id))
    .orderBy(desc(courses.createdAt), asc(courses.id));
  return rows.map((row) => ({ ...row.course, studentsCount: row.studentsCount ?? 0 }));
}

/** Archived courses stay visible to students who have them; drafts appear once published. */
export async function listStudentCourses(db: Db, userId: string) {
  return db
    .select({ course: courses, expiresAt: enrollments.expiresAt })
    .from(enrollments)
    .innerJoin(courses, eq(courses.id, enrollments.courseId))
    .where(and(eq(enrollments.userId, userId), hasActiveAccess, ne(courses.status, 'draft')))
    .orderBy(desc(enrollments.startsAt), asc(courses.id));
}

export async function listTeachingCourses(db: Db, userId: string) {
  const students = activeStudents(db);
  const rows = await db
    .select({ course: courses, studentsCount: students.total })
    .from(courseTeachers)
    .innerJoin(courses, eq(courses.id, courseTeachers.courseId))
    .leftJoin(students, eq(students.courseId, courses.id))
    .where(eq(courseTeachers.userId, userId))
    .orderBy(asc(courses.title), asc(courses.id));
  return rows.map((row) => ({ course: row.course, studentsCount: row.studentsCount ?? 0 }));
}

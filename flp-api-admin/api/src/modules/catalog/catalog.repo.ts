import { and, asc, desc, eq, ilike, inArray, sql, type SQL } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import {
  categories,
  courseSections,
  courses,
  lessonProgress,
  lessons,
  type Course,
  type Lesson,
} from '../../db/schema/index.js';
import type { CourseCard } from './catalog.dto.js';

export async function listCategories(db: Db) {
  return db
    .select({ id: categories.id, name: categories.name, slug: categories.slug })
    .from(categories)
    .orderBy(asc(categories.sortOrder), asc(categories.name));
}

export interface CourseRow {
  course: Course;
  category: { name: string; slug: string } | null;
  lessonCount: number;
  totalDurationSeconds: number;
}

const escapeLike = (text: string) => text.replace(/[\\%_]/g, (c) => `\\${c}`);

function courseRows(db: Db) {
  const stats = db
    .select({
      courseId: courseSections.courseId,
      lessonCount: sql<number>`count(${lessons.id})::int`.as('lesson_count'),
      totalDurationSeconds: sql<number>`coalesce(sum(${lessons.durationSeconds}), 0)::int`.as('total_duration'),
    })
    .from(courseSections)
    .leftJoin(lessons, eq(lessons.sectionId, courseSections.id))
    .groupBy(courseSections.courseId)
    .as('stats');

  return db
    .select({
      course: courses,
      categoryName: categories.name,
      categorySlug: categories.slug,
      lessonCount: sql<number>`coalesce(${stats.lessonCount}, 0)::int`,
      totalDurationSeconds: sql<number>`coalesce(${stats.totalDurationSeconds}, 0)::int`,
    })
    .from(courses)
    .leftJoin(categories, eq(courses.categoryId, categories.id))
    .leftJoin(stats, eq(stats.courseId, courses.id))
    .$dynamic();
}

function toRow(r: {
  course: Course;
  categoryName: string | null;
  categorySlug: string | null;
  lessonCount: number;
  totalDurationSeconds: number;
}): CourseRow {
  return {
    course: r.course,
    category: r.categoryName && r.categorySlug ? { name: r.categoryName, slug: r.categorySlug } : null,
    lessonCount: r.lessonCount,
    totalDurationSeconds: r.totalDurationSeconds,
  };
}

export async function listPublishedCourses(
  db: Db,
  opts: { categorySlug?: string; search?: string; page: number; pageSize: number },
): Promise<{ rows: CourseRow[]; total: number }> {
  const conditions: SQL[] = [eq(courses.status, 'published')];
  if (opts.categorySlug) conditions.push(eq(categories.slug, opts.categorySlug));
  if (opts.search) conditions.push(ilike(courses.title, `%${escapeLike(opts.search)}%`));
  const where = and(...conditions);

  const rows = await courseRows(db)
    .where(where)
    .orderBy(desc(courses.publishedAt), asc(courses.title))
    .limit(opts.pageSize)
    .offset((opts.page - 1) * opts.pageSize);
  const [count] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(courses)
    .leftJoin(categories, eq(courses.categoryId, categories.id))
    .where(where);
  return { rows: rows.map(toRow), total: count?.total ?? 0 };
}

export async function findPublishedCourse(db: Db, slug: string): Promise<CourseRow | undefined> {
  const [row] = await courseRows(db).where(and(eq(courses.slug, slug), eq(courses.status, 'published')));
  return row ? toRow(row) : undefined;
}

// Enrolled students keep access to archived courses, so "my courses" includes them.
export async function findCoursesByIds(db: Db, ids: string[]): Promise<CourseRow[]> {
  if (ids.length === 0) return [];
  const rows = await courseRows(db).where(
    and(inArray(courses.id, ids), inArray(courses.status, ['published', 'archived'])),
  );
  return rows.map(toRow);
}

export function toCourseCard(row: CourseRow, isEnrolled: boolean): CourseCard {
  const c = row.course;
  return {
    id: c.id,
    slug: c.slug,
    title: c.title,
    shortDescription: c.shortDescription,
    thumbnailUrl: c.thumbnailUrl,
    instructorName: c.instructorName,
    pricePaise: c.pricePaise,
    validityDays: c.validityDays,
    category: row.category,
    lessonCount: row.lessonCount,
    totalDurationSeconds: row.totalDurationSeconds,
    isEnrolled,
  };
}

export interface CurriculumSection {
  id: string;
  title: string;
  lessons: Lesson[];
}

// Lessons of the given courses in course order: section by section, then lesson by lesson.
export async function orderedLessons(db: Db, courseIds: string[]) {
  if (courseIds.length === 0) return [];
  return db
    .select({ lesson: lessons, courseId: courseSections.courseId, sectionTitle: courseSections.title })
    .from(lessons)
    .innerJoin(courseSections, eq(lessons.sectionId, courseSections.id))
    .where(inArray(courseSections.courseId, courseIds))
    .orderBy(asc(courseSections.courseId), asc(courseSections.sortOrder), asc(lessons.sortOrder));
}

export async function getCurriculum(db: Db, courseId: string): Promise<CurriculumSection[]> {
  const sections = await db
    .select()
    .from(courseSections)
    .where(eq(courseSections.courseId, courseId))
    .orderBy(asc(courseSections.sortOrder));
  const rows = await orderedLessons(db, [courseId]);
  return sections.map((s) => ({
    id: s.id,
    title: s.title,
    lessons: rows.filter((r) => r.lesson.sectionId === s.id).map((r) => r.lesson),
  }));
}

export async function completedLessonIds(db: Db, userId: string, lessonIds: string[]): Promise<Set<string>> {
  if (lessonIds.length === 0) return new Set();
  const rows = await db
    .select({ lessonId: lessonProgress.lessonId })
    .from(lessonProgress)
    .where(
      and(
        eq(lessonProgress.userId, userId),
        inArray(lessonProgress.lessonId, lessonIds),
        sql`${lessonProgress.completedAt} is not null`,
      ),
    );
  return new Set(rows.map((r) => r.lessonId));
}

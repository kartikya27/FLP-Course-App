import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { teachers } from './teachers.js';

export const courseStatus = pgEnum('course_status', ['draft', 'published', 'archived']);
export const lessonType = pgEnum('lesson_type', ['video', 'pdf', 'text']);

export const categories = pgTable('categories', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}).enableRLS();

export const courses = pgTable(
  'courses',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    categoryId: uuid('category_id').references(() => categories.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    slug: text('slug').notNull().unique(),
    shortDescription: text('short_description').notNull().default(''),
    description: text('description').notNull().default(''),
    thumbnailUrl: text('thumbnail_url'),
    // Display copy of the teacher's name, kept in sync by the API.
    instructorName: text('instructor_name').notNull(),
    teacherId: uuid('teacher_id').references(() => teachers.id, { onDelete: 'set null' }),
    pricePaise: integer('price_paise').notNull(),
    validityDays: integer('validity_days'),
    status: courseStatus('status').notNull().default('draft'),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('courses_price_check', sql`${t.pricePaise} >= 0`),
    check('courses_validity_check', sql`${t.validityDays} is null or ${t.validityDays} > 0`),
    index('courses_status_idx').on(t.status),
  ],
).enableRLS();

export const courseSections = pgTable(
  'course_sections',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    courseId: uuid('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    // What the chapter teaches, in a few lines. The AI writes the chapter quiz from it (and the
    // lesson titles and reading lessons).
    description: text('description').notNull().default(''),
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (t) => [index('course_sections_course_idx').on(t.courseId)],
).enableRLS();

export const lessons = pgTable(
  'lessons',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sectionId: uuid('section_id')
      .notNull()
      .references(() => courseSections.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    type: lessonType('type').notNull(),
    bunnyVideoId: text('bunny_video_id'),
    filePath: text('file_path'),
    body: text('body'),
    durationSeconds: integer('duration_seconds'),
    isFreePreview: boolean('is_free_preview').notNull().default(false),
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (t) => [index('lessons_section_idx').on(t.sectionId)],
).enableRLS();

export type Category = typeof categories.$inferSelect;
export type Course = typeof courses.$inferSelect;
export type CourseSection = typeof courseSections.$inferSelect;
export type Lesson = typeof lessons.$inferSelect;

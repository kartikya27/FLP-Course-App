import { sql } from 'drizzle-orm';
import { boolean, check, index, integer, jsonb, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { courseSections, courses } from './catalog.js';
import { profiles } from './profiles.js';

// Chapter quizzes: a bank of short-answer questions per chapter (written by the AI from the
// chapter, or by staff). Each attempt asks a student 3 random ones; the AI marks the answers and
// the teacher sees the report.

export const quizQuestionSource = pgEnum('quiz_question_source', ['ai', 'staff']);

export const quizQuestions = pgTable(
  'quiz_questions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sectionId: uuid('section_id')
      .notNull()
      .references(() => courseSections.id, { onDelete: 'cascade' }),
    question: text('question').notNull(),
    // What a correct answer must contain; the AI marks against it.
    answerKey: text('answer_key').notNull(),
    source: quizQuestionSource('source').notNull(),
    // Hidden questions stay in old reports but are no longer asked.
    active: boolean('active').notNull().default(true),
    createdBy: uuid('created_by').references(() => profiles.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('quiz_questions_section_idx').on(t.sectionId),
    check('quiz_questions_text_check', sql`char_length(${t.question}) between 5 and 1000 and char_length(${t.answerKey}) between 1 and 2000`),
  ],
).enableRLS();

// open: questions shown, not answered yet. grading: answers in, the AI is marking.
// graded: marked (by the AI, or by the teacher). needs_review: the AI couldn't mark it; the
// teacher marks it.
export const quizAttemptStatus = pgEnum('quiz_attempt_status', ['open', 'grading', 'graded', 'needs_review']);

export type QuizVerdict = 'correct' | 'partly' | 'wrong';

// One asked question, with the student's answer and its mark. A copy of the question is kept so
// reports stay readable after the bank changes.
export interface QuizItem {
  questionId: string;
  question: string;
  answerKey: string;
  answer: string | null;
  verdict: QuizVerdict | null;
  feedback: string | null;
  // The teacher changed the AI's mark.
  byTeacher?: boolean;
}

export const quizAttempts = pgTable(
  'quiz_attempts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    courseId: uuid('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    sectionId: uuid('section_id')
      .notNull()
      .references(() => courseSections.id, { onDelete: 'cascade' }),
    status: quizAttemptStatus('status').notNull().default('open'),
    items: jsonb('items').$type<QuizItem[]>().notNull(),
    correct: integer('correct'),
    partly: integer('partly'),
    total: integer('total').notNull(),
    // Times the AI tried to mark it (it is retried a few times before needs_review), and when the
    // latest try began (a try that never finished, e.g. across a restart, is picked up again).
    gradingTries: integer('grading_tries').notNull().default(0),
    gradingStartedAt: timestamp('grading_started_at', { withTimezone: true }),
    gradingError: text('grading_error'),
    teacherNote: text('teacher_note'),
    reviewedBy: uuid('reviewed_by').references(() => profiles.id, { onDelete: 'set null' }),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    submittedAt: timestamp('submitted_at', { withTimezone: true }),
    gradedAt: timestamp('graded_at', { withTimezone: true }),
  },
  (t) => [
    index('quiz_attempts_user_section_idx').on(t.userId, t.sectionId),
    index('quiz_attempts_course_idx').on(t.courseId, t.submittedAt),
  ],
).enableRLS();

export type QuizQuestion = typeof quizQuestions.$inferSelect;
export type QuizAttempt = typeof quizAttempts.$inferSelect;

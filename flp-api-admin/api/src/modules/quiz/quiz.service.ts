import { and, asc, eq, inArray, isNotNull, lt, ne, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import {
  courseSections,
  courses,
  lessonProgress,
  lessons,
  quizAttempts,
  quizQuestions,
  type QuizAttempt,
  type QuizItem,
  type QuizVerdict,
} from '../../db/schema/index.js';
import { AppError } from '../../lib/errors.js';
import type { ChapterContent, QuizAi } from './quiz-ai.js';

// Each attempt asks this many questions, chosen at random from the chapter's active ones.
export const QUIZ_SIZE = 3;
// Attempts a student gets per chapter (each with a new random set).
export const MAX_ATTEMPTS = 3;
// Tries the AI gets to mark an attempt before the teacher is asked to mark it.
export const MAX_GRADING_TRIES = 3;

type Log = { warn(obj: object, msg: string): void; error(obj: object, msg: string): void };

export async function findSection(db: Db, sectionId: string) {
  const [row] = await db
    .select({ section: courseSections, courseTitle: courses.title, courseStatus: courses.status })
    .from(courseSections)
    .innerJoin(courses, eq(courseSections.courseId, courses.id))
    .where(eq(courseSections.id, sectionId));
  if (!row) throw new AppError(404, 'CHAPTER_NOT_FOUND', 'Chapter not found');
  return row;
}

// What the AI reads about a chapter: its description, lesson titles, and the text of reading lessons.
export async function chapterContent(db: Db, sectionId: string): Promise<ChapterContent> {
  const { section, courseTitle } = await findSection(db, sectionId);
  const rows = await db
    .select({ title: lessons.title, type: lessons.type, body: lessons.body })
    .from(lessons)
    .where(eq(lessons.sectionId, sectionId))
    .orderBy(asc(lessons.sortOrder));
  return { courseTitle, chapterTitle: section.title, description: section.description, lessons: rows };
}

// A chapter is done when every one of its lessons is completed.
export async function chapterDone(db: Db, userId: string, sectionId: string): Promise<boolean> {
  const [row] = await db
    .select({
      total: sql<number>`count(*)::int`,
      done: sql<number>`count(${lessonProgress.completedAt})::int`,
    })
    .from(lessons)
    .leftJoin(lessonProgress, and(eq(lessonProgress.lessonId, lessons.id), eq(lessonProgress.userId, userId)))
    .where(eq(lessons.sectionId, sectionId));
  return (row?.done ?? 0) >= (row?.total ?? 0);
}

export function counts(items: QuizItem[]) {
  return {
    correct: items.filter((i) => i.verdict === 'correct').length,
    partly: items.filter((i) => i.verdict === 'partly').length,
  };
}

// The quiz of each chapter for one student: questions available, attempts used, the latest one.
export async function quizStates(db: Db, userId: string, sectionIds: string[]) {
  const states = new Map<string, { questions: number; attempts: number; last: QuizAttempt | null }>();
  if (!sectionIds.length) return states;
  const banks = await db
    .select({ sectionId: quizQuestions.sectionId, n: sql<number>`count(*)::int` })
    .from(quizQuestions)
    .where(and(inArray(quizQuestions.sectionId, sectionIds), eq(quizQuestions.active, true)))
    .groupBy(quizQuestions.sectionId);
  const attempts = await db
    .select()
    .from(quizAttempts)
    .where(and(eq(quizAttempts.userId, userId), inArray(quizAttempts.sectionId, sectionIds)))
    .orderBy(asc(quizAttempts.createdAt));
  for (const id of sectionIds) {
    const own = attempts.filter((a) => a.sectionId === id);
    states.set(id, {
      questions: banks.find((b) => b.sectionId === id)?.n ?? 0,
      attempts: own.length,
      last: own.at(-1) ?? null,
    });
  }
  return states;
}

// The student's open attempt for the chapter, or a new one with random questions.
export async function startAttempt(db: Db, userId: string, sectionId: string): Promise<QuizAttempt> {
  const { section } = await findSection(db, sectionId);
  const own = await db
    .select()
    .from(quizAttempts)
    .where(and(eq(quizAttempts.userId, userId), eq(quizAttempts.sectionId, sectionId)))
    .orderBy(asc(quizAttempts.createdAt));
  const open = own.find((a) => a.status === 'open');
  // Reopening shows the same questions, so leaving and coming back can't reshuffle them.
  if (open) return open;
  if (own.some((a) => a.status === 'grading')) {
    throw new AppError(409, 'QUIZ_GRADING', 'Your last answers are still being checked');
  }
  if (own.length >= MAX_ATTEMPTS) {
    throw new AppError(409, 'NO_ATTEMPTS_LEFT', `You have used all ${MAX_ATTEMPTS} attempts for this chapter's quiz`);
  }
  const picked = await db
    .select()
    .from(quizQuestions)
    .where(and(eq(quizQuestions.sectionId, sectionId), eq(quizQuestions.active, true)))
    .orderBy(sql`random()`)
    .limit(QUIZ_SIZE);
  if (!picked.length) throw new AppError(409, 'NO_QUIZ', "This chapter doesn't have a quiz yet");
  const items: QuizItem[] = picked.map((q) => ({
    questionId: q.id,
    question: q.question,
    answerKey: q.answerKey,
    answer: null,
    verdict: null,
    feedback: null,
  }));
  const [created] = await db
    .insert(quizAttempts)
    .values({ userId, courseId: section.courseId, sectionId, items, total: items.length })
    .returning();
  return created!;
}

// Saves the answers. With the AI on, marking starts (see gradeAttempt); without it, the teacher marks.
export async function submitAnswers(
  db: Db,
  attempt: QuizAttempt,
  answers: Array<{ questionId: string; answer: string }>,
  aiEnabled: boolean,
): Promise<QuizAttempt> {
  if (attempt.status !== 'open') throw new AppError(409, 'ALREADY_SUBMITTED', 'These answers were already sent');
  const byId = new Map(answers.map((a) => [a.questionId, a.answer.trim()]));
  const items = attempt.items.map((item) => {
    const answer = byId.get(item.questionId);
    if (!answer) throw new AppError(400, 'VALIDATION_ERROR', 'Answer every question before you submit');
    return { ...item, answer };
  });
  const [saved] = await db
    .update(quizAttempts)
    .set({ items, status: aiEnabled ? 'grading' : 'needs_review', submittedAt: sql`now()` })
    .where(and(eq(quizAttempts.id, attempt.id), eq(quizAttempts.status, 'open')))
    .returning();
  if (!saved) throw new AppError(409, 'ALREADY_SUBMITTED', 'These answers were already sent');
  return saved;
}

// The AI marks a submitted attempt. A failed try is retried by the job; after MAX_GRADING_TRIES
// the attempt waits for the teacher. Never throws.
export async function gradeAttempt(db: Db, ai: QuizAi, attemptId: string, log: Log): Promise<void> {
  // Claim the try, so two runs never mark the same attempt at once.
  const [claimed] = await db
    .update(quizAttempts)
    .set({ gradingTries: sql`${quizAttempts.gradingTries} + 1`, gradingStartedAt: sql`now()` })
    .where(
      and(
        eq(quizAttempts.id, attemptId),
        eq(quizAttempts.status, 'grading'),
        sql`(${quizAttempts.gradingStartedAt} is null or ${quizAttempts.gradingStartedAt} < now() - interval '3 minutes')`,
      ),
    )
    .returning();
  if (!claimed) return;
  try {
    const marks = await ai.gradeAnswers(
      await chapterContent(db, claimed.sectionId),
      claimed.items.map((i) => ({ question: i.question, answerKey: i.answerKey, answer: i.answer ?? '' })),
    );
    const items = claimed.items.map((item, i) => ({ ...item, verdict: marks[i]!.verdict, feedback: marks[i]!.feedback }));
    await db
      .update(quizAttempts)
      .set({ items, ...counts(items), status: 'graded', gradedAt: sql`now()`, gradingError: null })
      .where(and(eq(quizAttempts.id, attemptId), eq(quizAttempts.status, 'grading')));
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    log.warn({ attemptId, reason, tries: claimed.gradingTries }, 'Quiz marking failed');
    const giveUp = claimed.gradingTries >= MAX_GRADING_TRIES;
    await db
      .update(quizAttempts)
      .set({ gradingError: reason.slice(0, 500), ...(giveUp ? { status: 'needs_review' as const } : { gradingStartedAt: null }) })
      .where(and(eq(quizAttempts.id, attemptId), eq(quizAttempts.status, 'grading')));
  }
}

// Background job: attempts still waiting for a mark (a failed try, or one cut off by a restart).
export async function gradePending(db: Db, ai: QuizAi, log: Log): Promise<number> {
  const waiting = await db
    .select({ id: quizAttempts.id })
    .from(quizAttempts)
    .where(
      and(
        eq(quizAttempts.status, 'grading'),
        lt(quizAttempts.submittedAt, sql`now() - interval '30 seconds'`),
        sql`(${quizAttempts.gradingStartedAt} is null or ${quizAttempts.gradingStartedAt} < now() - interval '3 minutes')`,
      ),
    )
    .limit(20);
  for (const a of waiting) await gradeAttempt(db, ai, a.id, log);
  return waiting.length;
}

// Teacher marks (overriding the AI's) and a note. The attempt then counts as graded and reviewed.
export async function reviewAttempt(
  db: Db,
  attempt: QuizAttempt,
  reviewerId: string,
  input: { marks?: Array<{ questionId: string; verdict: QuizVerdict }>; note?: string | null },
): Promise<QuizAttempt> {
  if (attempt.status === 'open') throw new AppError(409, 'NOT_SUBMITTED', "The student hasn't sent answers yet");
  const changes = new Map((input.marks ?? []).map((m) => [m.questionId, m.verdict]));
  for (const id of changes.keys()) {
    if (!attempt.items.some((i) => i.questionId === id)) throw new AppError(400, 'VALIDATION_ERROR', 'That question is not in this attempt');
  }
  const items = attempt.items.map((item) => {
    const verdict = changes.get(item.questionId);
    return verdict && verdict !== item.verdict ? { ...item, verdict, byTeacher: true } : item;
  });
  const fullyMarked = items.every((i) => i.verdict !== null);
  const [saved] = await db
    .update(quizAttempts)
    .set({
      items,
      ...counts(items),
      ...(input.note !== undefined ? { teacherNote: input.note?.trim() || null } : {}),
      ...(fullyMarked ? { status: 'graded' as const, gradedAt: attempt.gradedAt ?? sql`now()` } : {}),
      reviewedBy: reviewerId,
      reviewedAt: sql`now()`,
    })
    .where(and(eq(quizAttempts.id, attempt.id), ne(quizAttempts.status, 'open')))
    .returning();
  return saved!;
}

// Submitted attempts a teacher hasn't looked at yet: needing their marks, or new AI reports.
export async function reviewCounts(db: Db, courseFilter: ReturnType<typeof sql> | undefined) {
  const [row] = await db
    .select({
      needsReview: sql<number>`count(*) filter (where ${quizAttempts.status} = 'needs_review')::int`,
      unreviewed: sql<number>`count(*) filter (where ${quizAttempts.status} = 'graded' and ${quizAttempts.reviewedAt} is null)::int`,
    })
    .from(quizAttempts)
    .where(and(isNotNull(quizAttempts.submittedAt), courseFilter));
  return row ?? { needsReview: 0, unreviewed: 0 };
}

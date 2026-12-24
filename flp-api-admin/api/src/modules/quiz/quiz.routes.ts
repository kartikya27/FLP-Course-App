import { and, asc, desc, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Db } from '../../db/client.js';
import {
  courseSections,
  courses,
  profiles,
  quizAttempts,
  quizQuestions,
  type Profile,
  type QuizAttempt,
} from '../../db/schema/index.js';
import { AppError } from '../../lib/errors.js';
import { activeCourseEnrollment } from '../access/access.repo.js';
import { taughtCourseIds, teachesCourse } from '../access/teaching.js';
import { recordAudit } from '../admin/audit.js';
import { QuizAiError, type QuizAi } from './quiz-ai.js';
import {
  chapterContent,
  chapterDone,
  findSection,
  gradeAttempt,
  MAX_ATTEMPTS,
  reviewAttempt,
  reviewCounts,
  startAttempt,
  submitAnswers,
} from './quiz.service.js';

const id = z.object({ id: z.uuid() });
const verdict = z.enum(['correct', 'partly', 'wrong']);
const status = z.enum(['open', 'grading', 'graded', 'needs_review']);

const studentItem = z.object({
  questionId: z.uuid(),
  question: z.string(),
  answer: z.string().nullable(),
  // Shown once the attempt is marked.
  verdict: verdict.nullable(),
  feedback: z.string().nullable(),
  answerKey: z.string().nullable(),
  byTeacher: z.boolean(),
});

const studentAttempt = z.object({
  id: z.uuid(),
  sectionId: z.uuid(),
  chapterTitle: z.string(),
  status,
  correct: z.number().int().nullable(),
  partly: z.number().int().nullable(),
  total: z.number().int(),
  submittedAt: z.date().nullable(),
  gradedAt: z.date().nullable(),
  teacherNote: z.string().nullable(),
  attemptsLeft: z.number().int(),
  items: z.array(studentItem),
});

const staffItem = z.object({
  questionId: z.uuid(),
  question: z.string(),
  answerKey: z.string(),
  answer: z.string().nullable(),
  verdict: verdict.nullable(),
  feedback: z.string().nullable(),
  byTeacher: z.boolean(),
});

const staffAttemptSummary = z.object({
  id: z.uuid(),
  student: z.object({ id: z.uuid(), fullName: z.string().nullable() }),
  course: z.object({ id: z.uuid(), title: z.string() }),
  chapter: z.object({ id: z.uuid(), title: z.string() }),
  status,
  correct: z.number().int().nullable(),
  partly: z.number().int().nullable(),
  total: z.number().int(),
  submittedAt: z.date().nullable(),
  reviewed: z.boolean(),
});

const staffAttempt = staffAttemptSummary.extend({
  items: z.array(staffItem),
  teacherNote: z.string().nullable(),
  gradingError: z.string().nullable(),
  reviewedByName: z.string().nullable(),
  reviewedAt: z.date().nullable(),
  gradedAt: z.date().nullable(),
});

const questionSchema = z.object({
  id: z.uuid(),
  question: z.string(),
  answerKey: z.string(),
  source: z.enum(['ai', 'staff']),
  active: z.boolean(),
  createdAt: z.date(),
});

const questionText = z.string().trim().min(5, 'Write a question (at least 5 characters)').max(1000);
const answerText = z.string().trim().min(1, 'Write what a correct answer must say').max(2000);

export const quizRoutes: FastifyPluginAsyncZod<{ db: Db; ai?: QuizAi }> = async (app, { db, ai }) => {
  const staff = { onRequest: [app.authenticate, app.requireStaff] };
  const reviewer = alias(profiles, 'reviewer');

  function toStudent(a: QuizAttempt, chapterTitle: string, attemptsUsed: number) {
    const marked = a.status === 'graded';
    return {
      id: a.id,
      sectionId: a.sectionId,
      chapterTitle,
      status: a.status,
      correct: marked ? a.correct : null,
      partly: marked ? a.partly : null,
      total: a.total,
      submittedAt: a.submittedAt,
      gradedAt: a.gradedAt,
      teacherNote: a.teacherNote,
      attemptsLeft: Math.max(MAX_ATTEMPTS - attemptsUsed, 0),
      items: a.items.map((i) => ({
        questionId: i.questionId,
        question: i.question,
        answer: i.answer,
        verdict: marked ? i.verdict : null,
        feedback: marked ? i.feedback : null,
        answerKey: marked ? i.answerKey : null,
        byTeacher: Boolean(i.byTeacher),
      })),
    };
  }

  async function attemptsUsed(userId: string, sectionId: string) {
    const [row] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(quizAttempts)
      .where(and(eq(quizAttempts.userId, userId), eq(quizAttempts.sectionId, sectionId)));
    return row?.n ?? 0;
  }

  async function ownAttempt(profile: Profile, attemptId: string) {
    const [a] = await db.select().from(quizAttempts).where(and(eq(quizAttempts.id, attemptId), eq(quizAttempts.userId, profile.id)));
    if (!a) throw new AppError(404, 'QUIZ_NOT_FOUND', 'Quiz not found');
    return a;
  }

  // ---- Students ----

  // Starts the chapter's quiz (3 random questions), or reopens the unanswered one.
  app.post(
    '/v1/sections/:id/quiz',
    {
      onRequest: app.authenticate,
      config: { rateLimit: { max: 20, timeWindow: '1 minute', keyGenerator: (req) => req.profile?.id ?? req.ip } },
      schema: { params: id, response: { 200: studentAttempt } },
    },
    async (request) => {
      const { section } = await findSection(db, request.params.id);
      if (!(await activeCourseEnrollment(db, request.profile.id, section.courseId))) {
        throw new AppError(403, 'NO_ACCESS', 'Buy the course to take its quizzes');
      }
      if (!(await chapterDone(db, request.profile.id, section.id))) {
        throw new AppError(409, 'CHAPTER_NOT_DONE', "Finish this chapter's lessons to unlock its quiz");
      }
      const attempt = await startAttempt(db, request.profile.id, section.id);
      return toStudent(attempt, section.title, await attemptsUsed(request.profile.id, section.id));
    },
  );

  app.get(
    '/v1/quiz-attempts/:id',
    { onRequest: app.authenticate, schema: { params: id, response: { 200: studentAttempt } } },
    async (request) => {
      const a = await ownAttempt(request.profile, request.params.id);
      const { section } = await findSection(db, a.sectionId);
      return toStudent(a, section.title, await attemptsUsed(request.profile.id, a.sectionId));
    },
  );

  app.post(
    '/v1/quiz-attempts/:id/submit',
    {
      onRequest: app.authenticate,
      config: { rateLimit: { max: 10, timeWindow: '1 minute', keyGenerator: (req) => req.profile?.id ?? req.ip } },
      schema: {
        params: id,
        body: z.object({
          answers: z
            .array(z.object({ questionId: z.uuid(), answer: z.string().trim().min(1, 'Answer every question').max(2000, 'Keep each answer under 2000 characters') }))
            .min(1)
            .max(10),
        }),
        response: { 200: studentAttempt },
      },
    },
    async (request) => {
      const a = await ownAttempt(request.profile, request.params.id);
      const saved = await submitAnswers(db, a, request.body.answers, Boolean(ai));
      // Marking takes a few seconds; the app polls the attempt until it is marked.
      if (ai) void gradeAttempt(db, ai, saved.id, request.log);
      const { section } = await findSection(db, a.sectionId);
      return toStudent(saved, section.title, await attemptsUsed(request.profile.id, a.sectionId));
    },
  );

  // ---- Staff: question banks ----

  // Admins manage every course's quizzes; a teacher those of the courses they teach.
  async function assertTeaches(profile: Profile, courseId: string) {
    if (profile.role === 'admin') return;
    if (!(await teachesCourse(db, profile, courseId))) throw new AppError(403, 'FORBIDDEN', 'You do not teach this course');
  }

  async function ownSection(profile: Profile, sectionId: string) {
    const row = await findSection(db, sectionId);
    await assertTeaches(profile, row.section.courseId);
    return row;
  }

  async function bank(sectionId: string) {
    return db
      .select()
      .from(quizQuestions)
      .where(eq(quizQuestions.sectionId, sectionId))
      .orderBy(desc(quizQuestions.active), asc(quizQuestions.createdAt));
  }

  const toQuestion = (q: typeof quizQuestions.$inferSelect) => ({
    id: q.id,
    question: q.question,
    answerKey: q.answerKey,
    source: q.source,
    active: q.active,
    createdAt: q.createdAt,
  });

  const bankResponse = z.object({
    section: z.object({ id: z.uuid(), title: z.string(), description: z.string(), course: z.object({ id: z.uuid(), title: z.string() }) }),
    aiEnabled: z.boolean(),
    questionsPerQuiz: z.number().int(),
    questions: z.array(questionSchema),
  });

  async function bankOf(sectionId: string) {
    const { section, courseTitle } = await findSection(db, sectionId);
    return {
      section: { id: section.id, title: section.title, description: section.description, course: { id: section.courseId, title: courseTitle } },
      aiEnabled: Boolean(ai),
      questionsPerQuiz: 3,
      questions: (await bank(sectionId)).map(toQuestion),
    };
  }

  app.get(
    '/v1/staff/quiz/courses',
    {
      ...staff,
      schema: {
        response: {
          200: z.array(
            z.object({
              id: z.uuid(),
              title: z.string(),
              status: z.string(),
              chapters: z.array(z.object({ id: z.uuid(), title: z.string(), hasDescription: z.boolean(), questions: z.number().int() })),
            }),
          ),
        },
      },
    },
    async (request) => {
      const mine = request.teacher ? sql`${courses.id} in ${taughtCourseIds(request.profile.id)}` : undefined;
      const list = await db.select().from(courses).where(mine).orderBy(asc(courses.title));
      if (!list.length) return [];
      const chapters = await db
        .select({
          id: courseSections.id,
          courseId: courseSections.courseId,
          title: courseSections.title,
          description: courseSections.description,
          questions: sql<number>`(select count(*)::int from ${quizQuestions} q where q.section_id = ${courseSections.id} and q.active)`,
        })
        .from(courseSections)
        .where(inArray(courseSections.courseId, list.map((c) => c.id)))
        .orderBy(asc(courseSections.sortOrder));
      return list.map((c) => ({
        id: c.id,
        title: c.title,
        status: c.status,
        chapters: chapters
          .filter((s) => s.courseId === c.id)
          .map((s) => ({ id: s.id, title: s.title, hasDescription: s.description.trim().length > 0, questions: s.questions })),
      }));
    },
  );

  app.get('/v1/staff/sections/:id/quiz', { ...staff, schema: { params: id, response: { 200: bankResponse } } }, async (request) => {
    await ownSection(request.profile, request.params.id);
    return bankOf(request.params.id);
  });

  app.patch(
    '/v1/staff/sections/:id',
    {
      ...staff,
      schema: { params: id, body: z.object({ description: z.string().trim().max(5000, 'Keep it under 5000 characters') }), response: { 200: bankResponse } },
    },
    async (request) => {
      await ownSection(request.profile, request.params.id);
      await db.update(courseSections).set({ description: request.body.description }).where(eq(courseSections.id, request.params.id));
      return bankOf(request.params.id);
    },
  );

  // The AI writes `count` new questions from the chapter (description, lessons, reading text).
  app.post(
    '/v1/staff/sections/:id/quiz-questions/generate',
    {
      ...staff,
      config: { rateLimit: { max: 10, timeWindow: '1 minute', keyGenerator: (req) => req.profile?.id ?? req.ip } },
      schema: { params: id, body: z.object({ count: z.number().int().min(3).max(15).default(8) }), response: { 200: bankResponse } },
    },
    async (request) => {
      if (!ai) throw new AppError(503, 'AI_NOT_CONFIGURED', 'AI is not set up on the server (ANTHROPIC_API_KEY)');
      await ownSection(request.profile, request.params.id);
      const content = await chapterContent(db, request.params.id);
      if (!content.description.trim() && !content.lessons.length) {
        throw new AppError(409, 'CHAPTER_EMPTY', 'Add a chapter description or lessons first, so the AI knows what to ask');
      }
      const existing = (await bank(request.params.id)).map((q) => q.question);
      let generated;
      try {
        generated = await ai.generateQuestions(content, request.body.count, existing);
      } catch (err) {
        request.log.warn({ reason: err instanceof Error ? err.message : String(err) }, 'Quiz question writing failed');
        throw new AppError(502, 'AI_FAILED', err instanceof QuizAiError ? `${err.message}. Please try again.` : 'The AI could not write questions right now. Please try again.');
      }
      if (generated.length) {
        await db.insert(quizQuestions).values(
          generated.map((g) => ({
            sectionId: request.params.id,
            question: g.question.slice(0, 1000),
            answerKey: g.answerKey.slice(0, 2000),
            source: 'ai' as const,
            createdBy: request.profile.id,
          })),
        );
      }
      await recordAudit(db, {
        adminId: request.profile.id,
        action: 'quiz.generate',
        entityType: 'course_section',
        entityId: request.params.id,
        details: { added: generated.length },
      });
      return bankOf(request.params.id);
    },
  );

  app.post(
    '/v1/staff/sections/:id/quiz-questions',
    { ...staff, schema: { params: id, body: z.object({ question: questionText, answerKey: answerText }), response: { 201: questionSchema } } },
    async (request, reply) => {
      await ownSection(request.profile, request.params.id);
      const [q] = await db
        .insert(quizQuestions)
        .values({ sectionId: request.params.id, question: request.body.question, answerKey: request.body.answerKey, source: 'staff', createdBy: request.profile.id })
        .returning();
      return reply.status(201).send(toQuestion(q!));
    },
  );

  async function ownQuestion(profile: Profile, questionId: string) {
    const [q] = await db.select().from(quizQuestions).where(eq(quizQuestions.id, questionId));
    if (!q) throw new AppError(404, 'QUESTION_NOT_FOUND', 'Question not found');
    await ownSection(profile, q.sectionId);
    return q;
  }

  app.patch(
    '/v1/staff/quiz-questions/:id',
    {
      ...staff,
      schema: {
        params: id,
        body: z.object({ question: questionText.optional(), answerKey: answerText.optional(), active: z.boolean().optional() }),
        response: { 200: questionSchema },
      },
    },
    async (request) => {
      await ownQuestion(request.profile, request.params.id);
      const [q] = await db
        .update(quizQuestions)
        .set({ ...request.body, updatedAt: sql`now()` })
        .where(eq(quizQuestions.id, request.params.id))
        .returning();
      return toQuestion(q!);
    },
  );

  // Asked questions stay in old reports (each attempt keeps a copy).
  app.delete(
    '/v1/staff/quiz-questions/:id',
    { ...staff, schema: { params: id, response: { 200: z.object({ ok: z.literal(true) }) } } },
    async (request) => {
      await ownQuestion(request.profile, request.params.id);
      await db.delete(quizQuestions).where(eq(quizQuestions.id, request.params.id));
      return { ok: true as const };
    },
  );

  // ---- Staff: reports ----

  function attemptRows() {
    return db
      .select({
        attempt: quizAttempts,
        studentName: profiles.fullName,
        courseTitle: courses.title,
        chapterTitle: courseSections.title,
        reviewerName: reviewer.fullName,
      })
      .from(quizAttempts)
      .innerJoin(profiles, eq(quizAttempts.userId, profiles.id))
      .innerJoin(courses, eq(quizAttempts.courseId, courses.id))
      .innerJoin(courseSections, eq(quizAttempts.sectionId, courseSections.id))
      .leftJoin(reviewer, eq(quizAttempts.reviewedBy, reviewer.id))
      .$dynamic();
  }

  interface Row {
    attempt: QuizAttempt;
    studentName: string | null;
    courseTitle: string;
    chapterTitle: string;
    reviewerName: string | null;
  }

  const toSummary = (r: Row) => ({
    id: r.attempt.id,
    student: { id: r.attempt.userId, fullName: r.studentName },
    course: { id: r.attempt.courseId, title: r.courseTitle },
    chapter: { id: r.attempt.sectionId, title: r.chapterTitle },
    status: r.attempt.status,
    correct: r.attempt.correct,
    partly: r.attempt.partly,
    total: r.attempt.total,
    submittedAt: r.attempt.submittedAt,
    reviewed: r.attempt.reviewedAt !== null,
  });

  const toDetail = (r: Row) => ({
    ...toSummary(r),
    items: r.attempt.items.map((i) => ({
      questionId: i.questionId,
      question: i.question,
      answerKey: i.answerKey,
      answer: i.answer,
      verdict: i.verdict,
      feedback: i.feedback,
      byTeacher: Boolean(i.byTeacher),
    })),
    teacherNote: r.attempt.teacherNote,
    gradingError: r.attempt.gradingError,
    reviewedByName: r.reviewerName,
    reviewedAt: r.attempt.reviewedAt,
    gradedAt: r.attempt.gradedAt,
  });

  async function staffAttemptRow(profile: Profile, attemptId: string) {
    const [r] = await attemptRows().where(eq(quizAttempts.id, attemptId));
    if (!r) throw new AppError(404, 'QUIZ_NOT_FOUND', 'Quiz report not found');
    await assertTeaches(profile, r.attempt.courseId);
    return r;
  }

  app.get(
    '/v1/staff/quiz-attempts',
    {
      ...staff,
      schema: {
        querystring: z.object({
          // todo: needs the teacher (AI couldn't mark, or reports not looked at yet).
          filter: z.enum(['all', 'todo', 'needs_review']).default('all'),
          courseId: z.uuid().optional(),
          userId: z.uuid().optional(),
        }),
        response: {
          200: z.object({
            counts: z.object({ needsReview: z.number().int(), unreviewed: z.number().int() }),
            items: z.array(staffAttemptSummary),
          }),
        },
      },
    },
    async (request) => {
      const q = request.query;
      const mine = request.teacher ? sql`${quizAttempts.courseId} in ${taughtCourseIds(request.profile.id)}` : undefined;
      const rows = await attemptRows()
        .where(
          and(
            isNotNull(quizAttempts.submittedAt),
            mine,
            q.courseId ? eq(quizAttempts.courseId, q.courseId) : undefined,
            q.userId ? eq(quizAttempts.userId, q.userId) : undefined,
            q.filter === 'needs_review' ? eq(quizAttempts.status, 'needs_review') : undefined,
            q.filter === 'todo'
              ? sql`(${quizAttempts.status} = 'needs_review' or (${quizAttempts.status} = 'graded' and ${quizAttempts.reviewedAt} is null))`
              : undefined,
          ),
        )
        .orderBy(desc(quizAttempts.submittedAt))
        .limit(200);
      return { counts: await reviewCounts(db, mine), items: rows.map(toSummary) };
    },
  );

  app.get('/v1/staff/quiz-attempts/:id', { ...staff, schema: { params: id, response: { 200: staffAttempt } } }, async (request) =>
    toDetail(await staffAttemptRow(request.profile, request.params.id)),
  );

  // The teacher confirms or changes the marks and can leave a note for the student.
  app.patch(
    '/v1/staff/quiz-attempts/:id',
    {
      ...staff,
      schema: {
        params: id,
        body: z.object({
          marks: z.array(z.object({ questionId: z.uuid(), verdict })).max(10).optional(),
          note: z.string().trim().max(2000).nullable().optional(),
        }),
        response: { 200: staffAttempt },
      },
    },
    async (request) => {
      const r = await staffAttemptRow(request.profile, request.params.id);
      await reviewAttempt(db, r.attempt, request.profile.id, request.body);
      return toDetail(await staffAttemptRow(request.profile, request.params.id));
    },
  );
};

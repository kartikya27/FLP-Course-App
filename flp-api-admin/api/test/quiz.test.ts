import { asc, eq, sql } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { courseSections, quizAttempts, quizQuestions } from '../src/db/schema/index.js';
import type { Mark, QuizAi } from '../src/modules/quiz/quiz-ai.js';
import { gradeAttempt } from '../src/modules/quiz/quiz.service.js';
import { createTestContext, type TestContext } from './helpers/app.js';
import {
  completeLesson,
  createAdmin,
  createCourse,
  createStudent,
  createTeacher,
  enroll,
  type TestTeacher,
  type TestUser,
} from './helpers/factories.js';
import { resetDb } from './setup/db.js';

// A stand-in for Claude: numbered questions, and "correct" for answers containing "yes".
function fakeAi(): QuizAi & { generated: number; failGrading: boolean } {
  const ai = {
    generated: 0,
    failGrading: false,
    async generateQuestions(_chapter: unknown, count: number) {
      return Array.from({ length: count }, () => {
        ai.generated++;
        return { question: `Question number ${ai.generated}?`, answerKey: `Answer ${ai.generated}` };
      });
    },
    async gradeAnswers(_chapter: unknown, items: Array<{ answer: string }>): Promise<Mark[]> {
      if (ai.failGrading) throw new Error('AI down');
      return items.map((i) => (i.answer.includes('yes') ? { verdict: 'correct', feedback: 'Good.' } : { verdict: 'wrong', feedback: 'Not quite.' }));
    },
  };
  return ai;
}

const silent = { warn: () => {}, error: () => {} };

describe('chapter quizzes', () => {
  let ctx: TestContext;
  let ai: ReturnType<typeof fakeAi>;
  let teacher: TestTeacher;
  let student: TestUser;
  let courseId: string;
  let slug: string;
  let sectionId: string;
  let chapterLessons: string[];

  async function setup(withAi: boolean) {
    ai = fakeAi();
    ctx = await createTestContext(withAi ? { quizAi: ai } : {});
    await resetDb(ctx.db);
    teacher = await createTeacher(ctx);
    student = await createStudent(ctx);
    const { course, lessons } = await createCourse(ctx.db, { teacherId: teacher.teacherId });
    courseId = course.id;
    slug = course.slug;
    const [first] = await ctx.db.select().from(courseSections).where(eq(courseSections.courseId, course.id)).orderBy(asc(courseSections.sortOrder));
    sectionId = first!.id;
    chapterLessons = lessons.filter((l) => l.sectionId === sectionId).map((l) => l.id);
    await enroll(ctx.db, { userId: student.id, courseId: course.id });
  }

  afterEach(async () => {
    await ctx.close();
  });

  const as = (user: { headers: { authorization: string } }) => user.headers;
  const generate = (count = 6, user: { headers: { authorization: string } } = teacher) =>
    ctx.app.inject({ method: 'POST', url: `/v1/staff/sections/${sectionId}/quiz-questions/generate`, headers: as(user), payload: { count } });
  const start = () => ctx.app.inject({ method: 'POST', url: `/v1/sections/${sectionId}/quiz`, headers: as(student) });
  const submit = (attempt: { id: string; items: Array<{ questionId: string }> }, answers: string[]) =>
    ctx.app.inject({
      method: 'POST',
      url: `/v1/quiz-attempts/${attempt.id}/submit`,
      headers: as(student),
      payload: { answers: attempt.items.map((i, n) => ({ questionId: i.questionId, answer: answers[n] })) },
    });
  const getAttempt = (attemptId: string) => ctx.app.inject({ method: 'GET', url: `/v1/quiz-attempts/${attemptId}`, headers: as(student) });
  const finishChapter = async () => {
    for (const id of chapterLessons) await completeLesson(ctx.db, student.id, id);
  };

  describe('with the AI on', () => {
    beforeEach(() => setup(true));

    it('lets the teacher have the AI write questions from the chapter', async () => {
      await ctx.app.inject({ method: 'PATCH', url: `/v1/staff/sections/${sectionId}`, headers: as(teacher), payload: { description: 'Greetings in German.' } });

      const res = await generate(6);

      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ aiEnabled: true, questionsPerQuiz: 3, section: { description: 'Greetings in German.' } });
      expect(res.json().questions).toHaveLength(6);
      expect(res.json().questions[0]).toMatchObject({ source: 'ai', active: true });
    });

    it("keeps other teachers' and students' hands off the question bank", async () => {
      const other = await createTeacher(ctx, { fullName: 'Other Teacher' });

      expect((await generate(3, other)).statusCode).toBe(403);
      expect((await generate(3, student)).statusCode).toBe(403);
    });

    it('unlocks the quiz once the chapter is done, asks 3 random questions, and hides the answers', async () => {
      await generate(6);

      const early = await start();
      expect(early.statusCode).toBe(409);
      expect(early.json().error.code).toBe('CHAPTER_NOT_DONE');

      await finishChapter();
      const res = await start();
      expect(res.statusCode).toBe(200);
      const attempt = res.json();
      expect(attempt).toMatchObject({ status: 'open', total: 3, attemptsLeft: 2 });
      expect(attempt.items).toHaveLength(3);
      expect(attempt.items.every((i: { answerKey: string | null }) => i.answerKey === null)).toBe(true);

      // Coming back shows the same questions.
      expect((await start()).json().id).toBe(attempt.id);
    });

    it('marks the answers with the AI and shows the result, the feedback and the model answers', async () => {
      await generate(6);
      await finishChapter();
      const attempt = (await start()).json();

      const sent = await submit(attempt, ['yes, this one', 'no idea', 'yes indeed']);
      expect(sent.json().status).toBe('grading');

      await vi.waitFor(async () => expect((await getAttempt(attempt.id)).json().status).toBe('graded'));
      const marked = (await getAttempt(attempt.id)).json();
      expect(marked).toMatchObject({ correct: 2, partly: 0, total: 3 });
      expect(marked.items.map((i: { verdict: string }) => i.verdict)).toEqual(['correct', 'wrong', 'correct']);
      expect(marked.items[1]).toMatchObject({ feedback: 'Not quite.', answerKey: expect.stringMatching(/^Answer \d+$/) });
    });

    it('needs every question answered, and takes answers once', async () => {
      await generate(6);
      await finishChapter();
      const attempt = (await start()).json();

      const partial = await ctx.app.inject({
        method: 'POST',
        url: `/v1/quiz-attempts/${attempt.id}/submit`,
        headers: as(student),
        payload: { answers: [{ questionId: attempt.items[0].questionId, answer: 'yes' }] },
      });
      expect(partial.json().error.message).toBe('Answer every question before you submit');

      expect((await submit(attempt, ['yes', 'yes', 'yes'])).statusCode).toBe(200);
      expect((await submit(attempt, ['yes', 'yes', 'yes'])).json().error.code).toBe('ALREADY_SUBMITTED');
    });

    it('allows 3 attempts per chapter', async () => {
      await generate(6);
      await finishChapter();
      for (let n = 0; n < 3; n++) {
        const attempt = (await start()).json();
        await submit(attempt, ['yes', 'yes', 'yes']);
        await vi.waitFor(async () => expect((await getAttempt(attempt.id)).json().status).toBe('graded'));
      }

      const fourth = await start();
      expect(fourth.json().error.code).toBe('NO_ATTEMPTS_LEFT');
    });

    it('hands the attempt to the teacher after the AI fails three times', async () => {
      await generate(3);
      await finishChapter();
      ai.failGrading = true;
      const attempt = (await start()).json();
      await submit(attempt, ['yes', 'yes', 'yes']);

      for (let n = 0; n < 3; n++) {
        await vi.waitFor(async () => {
          const [row] = await ctx.db.select().from(quizAttempts).where(eq(quizAttempts.id, attempt.id));
          expect(row!.gradingStartedAt === null || row!.status === 'needs_review').toBe(true);
        });
        await gradeAttempt(ctx.db, ai, attempt.id, silent);
      }

      const [row] = await ctx.db.select().from(quizAttempts).where(eq(quizAttempts.id, attempt.id));
      expect(row).toMatchObject({ status: 'needs_review', gradingError: 'AI down' });
    });

    it('shows the teacher the report and lets them change a mark and leave a note', async () => {
      await generate(3);
      await finishChapter();
      const attempt = (await start()).json();
      await submit(attempt, ['yes', 'no', 'no']);
      await vi.waitFor(async () => expect((await getAttempt(attempt.id)).json().status).toBe('graded'));

      const list = (await ctx.app.inject({ method: 'GET', url: '/v1/staff/quiz-attempts?filter=todo', headers: as(teacher) })).json();
      expect(list.counts).toEqual({ needsReview: 0, unreviewed: 1 });
      expect(list.items[0]).toMatchObject({ id: attempt.id, correct: 1, total: 3, reviewed: false, student: { fullName: 'Asha Verma' } });

      const second = attempt.items[1].questionId;
      const reviewed = await ctx.app.inject({
        method: 'PATCH',
        url: `/v1/staff/quiz-attempts/${attempt.id}`,
        headers: as(teacher),
        payload: { marks: [{ questionId: second, verdict: 'partly' }], note: 'Good effort, revise lesson 2.' },
      });
      expect(reviewed.json()).toMatchObject({ correct: 1, partly: 1, reviewed: true, teacherNote: 'Good effort, revise lesson 2.', reviewedByName: 'Meera Kapoor' });

      const mine = (await getAttempt(attempt.id)).json();
      expect(mine.teacherNote).toBe('Good effort, revise lesson 2.');
      expect(mine.items[1]).toMatchObject({ verdict: 'partly', byTeacher: true });

      const other = await createTeacher(ctx, { fullName: 'Other Teacher' });
      expect((await ctx.app.inject({ method: 'GET', url: `/v1/staff/quiz-attempts/${attempt.id}`, headers: as(other) })).statusCode).toBe(403);
    });

    it("shows each chapter's quiz on the course page", async () => {
      await generate(6);

      const before = (await ctx.app.inject({ method: 'GET', url: `/v1/courses/${slug}`, headers: as(student) })).json();
      expect(before.sections[0].quiz).toEqual({ questions: 3, unlocked: false, attemptsUsed: 0, attemptsLeft: 3, last: null });
      expect(before.sections[1].quiz).toBeNull();

      await finishChapter();
      const attempt = (await start()).json();
      const after = (await ctx.app.inject({ method: 'GET', url: `/v1/courses/${slug}`, headers: as(student) })).json();
      expect(after.sections[0].quiz).toMatchObject({ unlocked: true, attemptsUsed: 1, attemptsLeft: 2, last: { id: attempt.id, status: 'open' } });
    });

    it('keeps students who did not buy the course out', async () => {
      await generate(3);
      const outsider = await createStudent(ctx, { fullName: 'Not Enrolled' });

      const res = await ctx.app.inject({ method: 'POST', url: `/v1/sections/${sectionId}/quiz`, headers: as(outsider) });

      expect(res.statusCode).toBe(403);
    });

    it('lets staff add, edit, hide and delete questions by hand', async () => {
      const admin = await createAdmin(ctx);
      const added = await ctx.app.inject({
        method: 'POST',
        url: `/v1/staff/sections/${sectionId}/quiz-questions`,
        headers: as(admin),
        payload: { question: 'What does Tschüss mean?', answerKey: 'Bye (informal).' },
      });
      expect(added.statusCode).toBe(201);
      const q = added.json();

      const hidden = await ctx.app.inject({ method: 'PATCH', url: `/v1/staff/quiz-questions/${q.id}`, headers: as(teacher), payload: { active: false } });
      expect(hidden.json()).toMatchObject({ active: false, source: 'staff' });

      await ctx.app.inject({ method: 'DELETE', url: `/v1/staff/quiz-questions/${q.id}`, headers: as(teacher) });
      expect(await ctx.db.select().from(quizQuestions)).toHaveLength(0);
    });
  });

  describe('with the AI off', () => {
    beforeEach(() => setup(false));

    it('says so when asked to write questions', async () => {
      const res = await generate(3);
      expect(res.statusCode).toBe(503);
      expect(res.json().error.code).toBe('AI_NOT_CONFIGURED');
    });

    it('sends answers to the teacher to mark', async () => {
      await ctx.db.insert(quizQuestions).values(
        [1, 2, 3].map((n) => ({ sectionId, question: `Hand-written question ${n}?`, answerKey: `Key ${n}`, source: 'staff' as const })),
      );
      await finishChapter();
      const attempt = (await start()).json();

      expect((await submit(attempt, ['a', 'b', 'c'])).json().status).toBe('needs_review');

      const list = (await ctx.app.inject({ method: 'GET', url: '/v1/staff/quiz-attempts?filter=needs_review', headers: as(teacher) })).json();
      expect(list.counts.needsReview).toBe(1);
      const reviewed = await ctx.app.inject({
        method: 'PATCH',
        url: `/v1/staff/quiz-attempts/${attempt.id}`,
        headers: as(teacher),
        payload: { marks: attempt.items.map((i: { questionId: string }) => ({ questionId: i.questionId, verdict: 'correct' })) },
      });
      expect(reviewed.json()).toMatchObject({ status: 'graded', correct: 3 });
      expect((await getAttempt(attempt.id)).json()).toMatchObject({ status: 'graded', correct: 3 });
    });
  });

  it('clears an old stuck mark so the job can try again', async () => {
    await setup(true);
    await generate(3);
    await finishChapter();
    const attempt = (await start()).json();
    ai.failGrading = true;
    await submit(attempt, ['yes', 'yes', 'yes']);
    await vi.waitFor(async () => {
      const [row] = await ctx.db.select().from(quizAttempts).where(eq(quizAttempts.id, attempt.id));
      expect(row!.gradingError).toBe('AI down');
    });

    ai.failGrading = false;
    await ctx.db.execute(sql`update quiz_attempts set submitted_at = now() - interval '1 minute' where id = ${attempt.id}`);
    const { gradePending } = await import('../src/modules/quiz/quiz.service.js');
    await gradePending(ctx.db, ai, silent);

    expect((await getAttempt(attempt.id)).json()).toMatchObject({ status: 'graded', correct: 3 });
  });
});

import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';
import type { CourseDetail, QuizAttempt } from '../src/api/types';
import { apiFetch } from '../src/lib/api';
import { ApiError } from '../src/lib/api-error';
import { CoursePlayerScreen } from '../src/screens/learning/CoursePlayerScreen';
import { QuizScreen } from '../src/screens/learning/QuizScreen';
import { navigationStub, renderWithQuery, routeApi, screenProps } from './helpers/api';
import { enrolledDetail } from './helpers/data';

jest.mock('../src/lib/api', () => ({
  apiFetch: jest.fn(),
  authHeaders: jest.fn(async () => new Headers()),
  onSessionReplaced: jest.fn(() => () => {}),
}));
const api = apiFetch as jest.Mock;

function attempt(overrides: Partial<QuizAttempt> = {}): QuizAttempt {
  return {
    id: 'a1',
    sectionId: 's1',
    chapterTitle: 'Foundations',
    status: 'open',
    correct: null,
    partly: null,
    total: 3,
    submittedAt: null,
    gradedAt: null,
    teacherNote: null,
    attemptsLeft: 2,
    items: [1, 2, 3].map(n => ({
      questionId: `q${n}`,
      question: `Question text ${n}?`,
      answer: null,
      verdict: null,
      feedback: null,
      answerKey: null,
      byTeacher: false,
    })),
    ...overrides,
  };
}

const graded = attempt({
  status: 'graded',
  correct: 2,
  partly: 0,
  teacherNote: 'Good work, revise lesson 2.',
  items: [
    { questionId: 'q1', question: 'Question text 1?', answer: 'my answer 1', verdict: 'correct', feedback: 'Well done.', answerKey: 'Key 1', byTeacher: false },
    { questionId: 'q2', question: 'Question text 2?', answer: 'my answer 2', verdict: 'wrong', feedback: 'You missed the price.', answerKey: 'Key 2', byTeacher: false },
    { questionId: 'q3', question: 'Question text 3?', answer: 'my answer 3', verdict: 'correct', feedback: 'Right.', answerKey: 'Key 3', byTeacher: true },
  ],
});

describe('QuizScreen', () => {
  beforeEach(() => api.mockReset());

  it('starts the quiz, needs every answer, and sends them after a confirm', async () => {
    routeApi(api, {
      'POST /v1/sections/s1/quiz': attempt(),
      '/v1/quiz-attempts/a1': attempt(),
      'POST /v1/quiz-attempts/a1/submit': attempt({ status: 'grading' }),
    });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await renderWithQuery(<QuizScreen {...screenProps({ sectionId: 's1', chapterTitle: 'Foundations' })} />);

    expect(await screen.findByText('Question text 1?')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Send answers' })).toBeDisabled();
    for (const n of [1, 2, 3]) await fireEvent.changeText(screen.getByLabelText(`Answer to question ${n}`), `my answer ${n}`);
    await fireEvent.press(screen.getByRole('button', { name: 'Send answers' }));
    const buttons = alert.mock.calls[0]![2]!;
    await act(async () => {
      buttons.find(b => b.text === 'Send')!.onPress!();
    });

    await waitFor(() =>
      expect(api).toHaveBeenCalledWith('/v1/quiz-attempts/a1/submit', {
        method: 'POST',
        body: JSON.stringify({
          answers: [
            { questionId: 'q1', answer: 'my answer 1' },
            { questionId: 'q2', answer: 'my answer 2' },
            { questionId: 'q3', answer: 'my answer 3' },
          ],
        }),
      }),
    );
    expect(await screen.findByText('Checking your answers…')).toBeOnTheScreen();
    alert.mockRestore();
  });

  it('shows the result: score, feedback, what was expected, and the teacher note', async () => {
    routeApi(api, { '/v1/quiz-attempts/a1': graded, 'POST /v1/sections/s1/quiz': attempt({ id: 'a2' }) });
    await renderWithQuery(<QuizScreen {...screenProps({ sectionId: 's1', chapterTitle: 'Foundations', attemptId: 'a1' })} />);

    expect(await screen.findByLabelText('2 of 3 correct')).toBeOnTheScreen();
    expect(screen.getByText('You missed the price.')).toBeOnTheScreen();
    expect(screen.getByText(/What we were looking for: Key 2/)).toBeOnTheScreen();
    expect(screen.getByText('Good work, revise lesson 2.')).toBeOnTheScreen();
    expect(screen.getByText(/marked by your teacher/)).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'Try again with new questions (2 left)' }));
    await waitFor(() => expect(api).toHaveBeenCalledWith('/v1/sections/s1/quiz', { method: 'POST' }));
  });

  it("explains why the quiz can't open yet", async () => {
    routeApi(api, {
      'POST /v1/sections/s1/quiz': new ApiError(409, 'CHAPTER_NOT_DONE', "Finish this chapter's lessons to unlock its quiz"),
    });
    await renderWithQuery(<QuizScreen {...screenProps({ sectionId: 's1', chapterTitle: 'Foundations' })} />);

    expect(await screen.findByText("Finish this chapter's lessons to unlock its quiz")).toBeOnTheScreen();
  });

  it('tells the student when the teacher will mark it', async () => {
    routeApi(api, { '/v1/quiz-attempts/a1': attempt({ status: 'needs_review', items: graded.items.map(i => ({ ...i, verdict: null, feedback: null, answerKey: null })) }) });
    await renderWithQuery(<QuizScreen {...screenProps({ sectionId: 's1', chapterTitle: 'Foundations', attemptId: 'a1' })} />);

    expect(await screen.findByText('Your teacher will mark your answers. Check back here later.')).toBeOnTheScreen();
  });
});

describe('chapter quiz in the course player', () => {
  beforeEach(() => api.mockReset());
  const SLUG = 'start-your-home-business';

  async function show(detail: CourseDetail) {
    const navigation = navigationStub();
    routeApi(api, { [`/v1/courses/${SLUG}`]: detail });
    await renderWithQuery(<CoursePlayerScreen {...screenProps({ slug: SLUG }, navigation)} />);
    return navigation;
  }

  it('is locked until the chapter is done', async () => {
    const detail = enrolledDetail();
    detail.sections[0]!.quiz = { questions: 3, unlocked: false, attemptsUsed: 0, attemptsLeft: 3, last: null };
    await show(detail);

    const row = await screen.findByRole('button', { name: /Chapter quiz · 3 questions\. Finish this chapter's lessons to unlock it/ });
    expect(row).toBeDisabled();
  });

  it('opens the quiz, and shows the score after it is marked', async () => {
    const detail = enrolledDetail();
    detail.sections[0]!.quiz = { questions: 3, unlocked: true, attemptsUsed: 1, attemptsLeft: 2, last: { id: 'a1', status: 'graded', correct: 2, partly: 0, total: 3 } };
    const navigation = await show(detail);

    await fireEvent.press(await screen.findByRole('button', { name: /Chapter quiz · 2\/3 correct\. 2 more tries left/ }));

    expect(navigation.navigate).toHaveBeenCalledWith('Quiz', { sectionId: 's1', chapterTitle: 'Foundations', attemptId: 'a1' });
  });
});

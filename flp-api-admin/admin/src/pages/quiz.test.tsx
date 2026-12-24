import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { auth: {} } }))
vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  apiFetch,
}))

import type { QuizBank, QuizReport } from '@/api/types'
import { ChapterQuizPage } from '@/pages/ChapterQuizPage'
import { QuizReportPage } from '@/pages/QuizReportPage'
import { QuizReportsPage } from '@/pages/QuizReportsPage'
import { bodyOf, renderPage, routeApi } from '@/test/render'

const sectionId = '55555555-5555-4555-8555-555555555555'
const reportId = '66666666-6666-4666-8666-666666666666'
const q1 = '11111111-1111-4111-8111-111111111111'
const q2 = '22222222-2222-4222-8222-222222222222'
const bankUrl = `/v1/staff/sections/${sectionId}/quiz`

function bank(overrides: Partial<QuizBank> = {}): QuizBank {
  return {
    section: { id: sectionId, title: 'Greetings', description: 'Saying hello.', course: { id: 'c1', title: 'German A1' } },
    aiEnabled: true,
    questionsPerQuiz: 3,
    questions: [
      { id: q1, question: 'When do you use Sie?', answerKey: 'With strangers.', source: 'ai', active: true, createdAt: '2026-11-28T05:00:00.000Z' },
      { id: q2, question: 'What does Tschüss mean?', answerKey: 'Bye.', source: 'staff', active: true, createdAt: '2026-11-28T05:00:00.000Z' },
    ],
    ...overrides,
  }
}

describe('chapter question bank', () => {
  beforeEach(() => {
    apiFetch.mockReset()
  })
  const show = () => renderPage(<ChapterQuizPage />, { path: '/quizzes/chapters/:id', at: `/quizzes/chapters/${sectionId}`, role: 'teacher' })

  it('asks the AI for more questions', async () => {
    routeApi(apiFetch, { [bankUrl]: bank(), [`POST /v1/staff/sections/${sectionId}/quiz-questions/generate`]: bank() })
    show()

    expect(await screen.findByText('When do you use Sie?')).toBeInTheDocument()
    expect(screen.getByText(/2 asked · each student gets 3 at random. Add at least 1 more/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Write with AI' }))

    await waitFor(() => expect(bodyOf(apiFetch, 'POST', `/v1/staff/sections/${sectionId}/quiz-questions/generate`)).toEqual({ count: 8 }))
  })

  it('saves the chapter description, and waits for it before the AI writes', async () => {
    routeApi(apiFetch, { [bankUrl]: bank(), [`PATCH /v1/staff/sections/${sectionId}`]: bank({ section: { ...bank().section, description: 'Hello and goodbye.' } }) })
    show()

    const field = await screen.findByLabelText('Chapter description')
    await userEvent.clear(field)
    await userEvent.type(field, 'Hello and goodbye.')
    expect(screen.getByRole('button', { name: 'Write with AI' })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Save description' }))

    await waitFor(() => expect(bodyOf(apiFetch, 'PATCH', `/v1/staff/sections/${sectionId}`)).toEqual({ description: 'Hello and goodbye.' }))
  })

  it('adds a question by hand and hides one', async () => {
    routeApi(apiFetch, {
      [bankUrl]: bank(),
      [`POST /v1/staff/sections/${sectionId}/quiz-questions`]: {},
      [`PATCH /v1/staff/quiz-questions/${q1}`]: {},
    })
    show()

    await userEvent.click(await screen.findByRole('button', { name: 'Add question' }))
    await userEvent.type(screen.getByLabelText('Question'), 'How do you say good morning?')
    await userEvent.type(screen.getByLabelText('Correct answer'), 'Guten Morgen.')
    const form = screen.getByLabelText('Question').closest('form')!
    await userEvent.click(within(form).getByRole('button', { name: 'Add question' }))
    await waitFor(() =>
      expect(bodyOf(apiFetch, 'POST', `/v1/staff/sections/${sectionId}/quiz-questions`)).toEqual({
        question: 'How do you say good morning?',
        answerKey: 'Guten Morgen.',
      }),
    )

    await userEvent.click(screen.getAllByRole('switch', { name: 'Asked in quizzes' })[0]!)
    await waitFor(() => expect(bodyOf(apiFetch, 'PATCH', `/v1/staff/quiz-questions/${q1}`)).toEqual({ active: false }))
  })

  it('says when the AI is off', async () => {
    routeApi(apiFetch, { [bankUrl]: bank({ aiEnabled: false }) })
    show()

    expect(await screen.findByText(/AI is off on the server/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Write with AI' })).toBeNull()
  })
})

const report = (overrides: Partial<QuizReport> = {}): QuizReport => ({
  id: reportId,
  student: { id: 's1', fullName: 'Asha Verma' },
  course: { id: 'c1', title: 'German A1' },
  chapter: { id: sectionId, title: 'Greetings' },
  status: 'graded',
  correct: 1,
  partly: 0,
  total: 2,
  submittedAt: '2026-11-28T06:00:00.000Z',
  reviewed: false,
  items: [
    { questionId: q1, question: 'When do you use Sie?', answerKey: 'With strangers.', answer: 'strangers', verdict: 'correct', feedback: 'Well done.', byTeacher: false },
    { questionId: q2, question: 'What does Tschüss mean?', answerKey: 'Bye.', answer: 'goodbye (informal)', verdict: 'wrong', feedback: 'Not quite.', byTeacher: false },
  ],
  teacherNote: null,
  gradingError: null,
  reviewedByName: null,
  reviewedAt: null,
  gradedAt: '2026-11-28T06:00:10.000Z',
  ...overrides,
})

describe('quiz reports', () => {
  beforeEach(() => {
    apiFetch.mockReset()
  })

  it('lists reports to check with their scores', async () => {
    const r = report()
    const summary = { id: r.id, student: r.student, course: r.course, chapter: r.chapter, status: r.status, correct: r.correct, partly: r.partly, total: r.total, submittedAt: r.submittedAt, reviewed: r.reviewed }
    routeApi(apiFetch, { '/v1/staff/quiz-attempts?filter=todo': { counts: { needsReview: 0, unreviewed: 1 }, items: [summary] } })
    renderPage(<QuizReportsPage />, { role: 'teacher' })

    expect(await screen.findByText('Asha Verma')).toBeInTheDocument()
    expect(screen.getByText('1/2')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Check' })).toHaveAttribute('href', `/quiz-reports/${reportId}`)
  })

  it("lets the teacher change the AI's mark and leave a note", async () => {
    routeApi(apiFetch, { [`/v1/staff/quiz-attempts/${reportId}`]: report(), [`PATCH /v1/staff/quiz-attempts/${reportId}`]: report({ reviewed: true }) })
    renderPage(<QuizReportPage />, { path: '/quiz-reports/:id', at: `/quiz-reports/${reportId}`, role: 'teacher' })

    expect(await screen.findByText('goodbye (informal)')).toBeInTheDocument()
    await userEvent.click(within(screen.getByRole('group', { name: 'Mark for question 2' })).getByRole('button', { name: 'Correct' }))
    await userEvent.type(screen.getByLabelText('Note for the student (optional)'), 'Tschüss is informal, well spotted.')
    await userEvent.click(screen.getByRole('button', { name: 'Save 1 change' }))

    await waitFor(() =>
      expect(bodyOf(apiFetch, 'PATCH', `/v1/staff/quiz-attempts/${reportId}`)).toEqual({
        marks: [{ questionId: q2, verdict: 'correct' }],
        note: 'Tschüss is informal, well spotted.',
      }),
    )
  })

  it('asks the teacher to mark every answer when the AI could not', async () => {
    routeApi(apiFetch, {
      [`/v1/staff/quiz-attempts/${reportId}`]: report({
        status: 'needs_review',
        correct: null,
        gradingError: 'AI down',
        items: report().items.map((i) => ({ ...i, verdict: null, feedback: null })),
      }),
    })
    renderPage(<QuizReportPage />, { path: '/quiz-reports/:id', at: `/quiz-reports/${reportId}`, role: 'teacher' })

    expect(await screen.findByRole('status')).toHaveTextContent("The AI couldn't mark these answers (AI down)")
    expect(screen.getByRole('button', { name: 'Mark as checked' })).toBeDisabled()
    await userEvent.click(within(screen.getByRole('group', { name: 'Mark for question 1' })).getByRole('button', { name: 'Correct' }))
    await userEvent.click(within(screen.getByRole('group', { name: 'Mark for question 2' })).getByRole('button', { name: 'Partly' }))
    expect(screen.getByRole('button', { name: 'Save 2 changes' })).toBeEnabled()
  })
})

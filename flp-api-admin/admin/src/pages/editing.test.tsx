import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { auth: {} } }))
vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  apiFetch,
}))

import { BatchDetailPage } from '@/pages/BatchDetailPage'
import { CourseEditorPage } from '@/pages/CourseEditorPage'
import { DoubtThreadPage } from '@/pages/DoubtThreadPage'
import { StudentDetailPage } from '@/pages/StudentDetailPage'
import { bodyOf, renderPage, routeApi } from '@/test/render'

const batchId = '88888888-8888-4888-8888-888888888888'
const teacherId = '77777777-7777-4777-8777-777777777777'
const classId = '99999999-9999-4999-8999-999999999991'
const studentId = '11111111-1111-4111-8111-111111111111'
const courseId = '22222222-2222-4222-8222-222222222222'

const batch = {
  id: batchId,
  name: 'Evening Batch',
  description: '',
  course: null,
  teacher: { id: teacherId, fullName: 'Meera Kapoor' },
  startsOn: '2026-11-20',
  endsOn: null,
  capacity: 5,
  status: 'active',
  memberCount: 1,
  nextClassAt: null,
}

// A class far enough ahead that its time can still change.
const session = {
  id: classId,
  title: 'Pricing your product',
  description: '',
  instructorName: 'Meera Kapoor',
  teacher: { id: teacherId, fullName: 'Meera Kapoor' },
  batch: { id: batchId, name: 'Evening Batch' },
  startsAt: '2030-01-15T14:00:00.000Z',
  endsAt: '2030-01-15T15:00:00.000Z',
  durationMinutes: 60,
  extendedMinutes: 0,
  status: 'scheduled',
  course: null,
  pricePaise: null,
  zoomMeetingId: null,
  zoomJoinUrl: null,
  hasZoomPasscode: false,
  bookedCount: 0,
  recordingCount: 0,
}

const batchRoutes = {
  [`/v1/staff/batches/${batchId}`]: { batch, members: [], sessions: [session] },
  [`/v1/staff/batches/${batchId}/messages`]: [],
  [`POST /v1/staff/batches/${batchId}/read`]: { ok: true },
  '/v1/staff/me': { role: 'admin', teacher: null, zoomConnected: false },
}

beforeEach(() => {
  apiFetch.mockReset()
})

async function openClassesTab() {
  await userEvent.click(await screen.findByRole('tab', { name: 'Classes' }))
}

describe('BatchDetailPage classes', () => {
  it('renames and moves a class', async () => {
    routeApi(apiFetch, { ...batchRoutes, [`PATCH /v1/staff/live-classes/${classId}`]: session })
    renderPage(<BatchDetailPage />, { path: '/batches/:id', at: `/batches/${batchId}` })

    await openClassesTab()
    await userEvent.click(await screen.findByRole('button', { name: 'Edit Pricing your product' }))
    const dialog = await screen.findByRole('dialog')
    const title = within(dialog).getByLabelText('Class title')
    await userEvent.clear(title)
    await userEvent.type(title, 'Pricing, part 2')
    const starts = within(dialog).getByLabelText('Starts at (IST)')
    await userEvent.clear(starts)
    await userEvent.type(starts, '2030-01-16T19:30')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save class' }))

    await waitFor(() =>
      expect(bodyOf(apiFetch, 'PATCH', `/v1/staff/live-classes/${classId}`)).toEqual({
        title: 'Pricing, part 2',
        startsAt: '2030-01-16T14:00:00.000Z',
      }),
    )
  })

  it('cancels a class after asking', async () => {
    routeApi(apiFetch, { ...batchRoutes, [`POST /v1/staff/live-classes/${classId}/cancel`]: { ...session, status: 'cancelled' } })
    renderPage(<BatchDetailPage />, { path: '/batches/:id', at: `/batches/${batchId}` })

    await openClassesTab()
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel Pricing your product' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel class' }))

    await waitFor(() => expect(apiFetch).toHaveBeenCalledWith(`/v1/staff/live-classes/${classId}/cancel`, { method: 'POST' }))
  })

  it('lets the admin delete a class, and not a teacher', async () => {
    routeApi(apiFetch, { ...batchRoutes, [`DELETE /v1/admin/live-classes/${classId}`]: { ok: true } })
    const { unmount } = renderPage(<BatchDetailPage />, { path: '/batches/:id', at: `/batches/${batchId}`, role: 'teacher' })
    await openClassesTab()
    expect(await screen.findByRole('button', { name: 'Edit Pricing your product' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Delete Pricing your product' })).toBeNull()
    unmount()

    renderPage(<BatchDetailPage />, { path: '/batches/:id', at: `/batches/${batchId}` })
    await openClassesTab()
    await userEvent.click(await screen.findByRole('button', { name: 'Delete Pricing your product' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Delete class' }))

    await waitFor(() => expect(apiFetch).toHaveBeenCalledWith(`/v1/admin/live-classes/${classId}`, { method: 'DELETE' }))
  })

  it('edits the batch: name, seats and status', async () => {
    routeApi(apiFetch, {
      ...batchRoutes,
      '/v1/admin/courses': [],
      '/v1/admin/teachers?status=active': [{ id: teacherId, fullName: 'Meera Kapoor', headline: '', status: 'active' }],
      [`PATCH /v1/admin/batches/${batchId}`]: batch,
    })
    renderPage(<BatchDetailPage />, { path: '/batches/:id', at: `/batches/${batchId}` })

    await userEvent.click(await screen.findByRole('button', { name: 'Edit batch' }))
    const dialog = await screen.findByRole('dialog')
    const name = within(dialog).getByLabelText('Batch name')
    await userEvent.clear(name)
    await userEvent.type(name, 'Evening Batch A')
    await userEvent.clear(within(dialog).getByLabelText('Seats'))
    await userEvent.type(within(dialog).getByLabelText('Seats'), '8')
    await userEvent.selectOptions(within(dialog).getByLabelText('Status'), 'completed')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save changes' }))

    await waitFor(() =>
      expect(bodyOf(apiFetch, 'PATCH', `/v1/admin/batches/${batchId}`)).toEqual({
        name: 'Evening Batch A',
        courseId: null,
        teacherId,
        startsOn: '2026-11-20',
        endsOn: null,
        capacity: 8,
        branchId: null,
        status: 'completed',
      }),
    )
  })
})

describe('StudentDetailPage batches and name', () => {
  const student = {
    id: studentId,
    fullName: 'Asha Verma',
    phone: '+919876543210',
    email: null,
    status: 'active',
    createdAt: '2026-11-01T05:00:00.000Z',
    enrollmentCount: 0,
  }
  const routes = {
    [`/v1/admin/students/${studentId}`]: {
      student,
      enrollments: [],
      batches: [{ id: batchId, name: 'Evening Batch', status: 'active', mode: 'online', addedAt: '2026-11-20T05:00:00.000Z' }],
      orders: [],
    },
    '/v1/admin/courses': [],
    '/v1/admin/live-classes': [],
  }

  it('removes the student from a batch', async () => {
    routeApi(apiFetch, { ...routes, [`DELETE /v1/admin/batches/${batchId}/members/${studentId}`]: { ok: true } })
    renderPage(<StudentDetailPage />, { path: '/students/:id', at: `/students/${studentId}` })

    expect(await screen.findByRole('link', { name: 'Evening Batch' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Remove from Evening Batch' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Remove from batch' }))

    await waitFor(() => expect(apiFetch).toHaveBeenCalledWith(`/v1/admin/batches/${batchId}/members/${studentId}`, { method: 'DELETE' }))
  })

  it("fixes the student's name", async () => {
    routeApi(apiFetch, { ...routes, [`PATCH /v1/admin/students/${studentId}`]: { ...student, fullName: 'Asha Sharma' } })
    renderPage(<StudentDetailPage />, { path: '/students/:id', at: `/students/${studentId}` })

    await userEvent.click(await screen.findByRole('button', { name: 'Edit details' }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.clear(within(dialog).getByLabelText('Full name'))
    await userEvent.type(within(dialog).getByLabelText('Full name'), 'Asha Sharma')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(bodyOf(apiFetch, 'PATCH', `/v1/admin/students/${studentId}`)).toEqual({ fullName: 'Asha Sharma', branchId: null }))
  })
})

describe('CourseEditorPage students', () => {
  const enrollmentId = '44444444-4444-4444-8444-444444444444'
  const detail = {
    id: courseId,
    slug: 'start-your-home-business',
    title: 'Start Your Home Business',
    status: 'published',
    pricePaise: 199900,
    instructorName: 'Meera Kapoor',
    category: null,
    lessonCount: 0,
    studentCount: 1,
    updatedAt: '2026-11-01T05:00:00.000Z',
    shortDescription: '',
    description: '',
    thumbnailUrl: null,
    validityDays: 365,
    publishedAt: null,
    categoryId: null,
    createdAt: '2026-11-01T05:00:00.000Z',
    sections: [],
  }

  it("lists the course's students and removes one", async () => {
    routeApi(apiFetch, {
      [`/v1/admin/courses/${courseId}`]: detail,
      '/v1/categories': [],
      [`/v1/admin/courses/${courseId}/students`]: [
        {
          enrollmentId,
          student: { id: studentId, fullName: 'Asha Verma', phone: '+919876543210' },
          source: 'purchase',
          startsAt: '2026-11-12T05:00:00.000Z',
          expiresAt: null,
          isActive: true,
        },
      ],
      [`DELETE /v1/admin/enrollments/${enrollmentId}`]: { ok: true },
    })
    renderPage(<CourseEditorPage />, { path: '/courses/:id', at: `/courses/${courseId}` })

    expect(await screen.findByText('Students (1)')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Asha Verma' })).toHaveAttribute('href', `/students/${studentId}`)
    await userEvent.click(screen.getByRole('button', { name: 'Remove Asha Verma from the course' }))
    expect(await screen.findByText(/does not refund them/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Remove student' }))

    await waitFor(() => expect(apiFetch).toHaveBeenCalledWith(`/v1/admin/enrollments/${enrollmentId}`, { method: 'DELETE' }))
  })
})

describe('DoubtThreadPage deleting', () => {
  const doubtId = '66666666-6666-4666-8666-666666666666'
  const replyId = '66666666-6666-4666-8666-666666666667'
  const routes = {
    [`/v1/doubts/${doubtId}`]: {
      id: doubtId,
      title: 'How do I price?',
      body: 'Stuck on pricing',
      bodyPreview: 'Stuck on pricing',
      status: 'open',
      replyCount: 1,
      lesson: null,
      author: { displayName: 'Asha V.', isStaff: false },
      isMine: false,
      createdAt: '2026-11-12T05:00:00.000Z',
      lastActivityAt: '2026-11-12T05:00:00.000Z',
      course: { id: courseId, title: 'Start Your Home Business' },
      replies: [{ id: replyId, body: 'Buy my course!', author: { displayName: 'Spam S.', isStaff: false }, isMine: false, createdAt: '2026-11-12T06:00:00.000Z' }],
    },
  }

  it('deletes a reply', async () => {
    routeApi(apiFetch, { ...routes, [`DELETE /v1/doubt-replies/${replyId}`]: { ok: true } })
    renderPage(<DoubtThreadPage />, { path: '/doubts/:id', at: `/doubts/${doubtId}` })

    await userEvent.click(await screen.findByRole('button', { name: 'Delete this reply' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Delete reply' }))

    await waitFor(() => expect(apiFetch).toHaveBeenCalledWith(`/v1/doubt-replies/${replyId}`, { method: 'DELETE' }))
  })

  it('deletes the doubt and goes back to the list', async () => {
    routeApi(apiFetch, { ...routes, [`DELETE /v1/doubts/${doubtId}`]: { ok: true } })
    renderPage(<DoubtThreadPage />, { path: '/doubts/:id', at: `/doubts/${doubtId}` })

    await userEvent.click(await screen.findByRole('button', { name: 'Delete doubt' }))
    const dialog = await screen.findByRole('alertdialog')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete doubt' }))

    await waitFor(() => expect(apiFetch).toHaveBeenCalledWith(`/v1/doubts/${doubtId}`, { method: 'DELETE' }))
    expect(await screen.findByText('navigated away')).toBeInTheDocument()
  })
})

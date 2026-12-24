import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { auth: {} } }))
vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  apiFetch,
}))

import { CourseEditorPage } from '@/pages/CourseEditorPage'
import { DashboardPage } from '@/pages/DashboardPage'
import { DoubtThreadPage } from '@/pages/DoubtThreadPage'
import { LiveClassesPage } from '@/pages/LiveClassesPage'
import { StudentDetailPage } from '@/pages/StudentDetailPage'
import { StudentsPage } from '@/pages/StudentsPage'
import { BatchDetailPage } from '@/pages/BatchDetailPage'
import { TeachersPage } from '@/pages/TeachersPage'
import { bodyOf, renderPage, routeApi } from '@/test/render'

const student = {
  id: '11111111-1111-4111-8111-111111111111',
  fullName: 'Asha Verma',
  phone: '+919876543210',
  email: null,
  status: 'active',
  createdAt: '2026-11-01T05:00:00.000Z',
  enrollmentCount: 0,
}
const course = {
  id: '22222222-2222-4222-8222-222222222222',
  slug: 'start-your-home-business',
  title: 'Start Your Home Business',
  status: 'published',
  pricePaise: 199900,
  instructorName: 'Meera Kapoor',
  category: null,
  lessonCount: 4,
  studentCount: 0,
  updatedAt: '2026-11-01T05:00:00.000Z',
}

beforeEach(() => {
  apiFetch.mockReset()
})

describe('DashboardPage', () => {
  it('shows revenue, students, access and open doubts', async () => {
    routeApi(apiFetch, {
      '/v1/admin/dashboard': {
        revenue: { todayPaise: 99900, weekPaise: 199900, monthPaise: 1234500 },
        paidOrders: { today: 1, week: 2, month: 9 },
        students: { total: 42, newThisWeek: 5 },
        activeEnrollments: 37,
        openDoubts: 3,
        upcomingLiveClasses: [],
        recentOrders: [],
      },
    })
    renderPage(<DashboardPage />)

    expect(await screen.findByText('₹999')).toBeInTheDocument()
    expect(screen.getByText('₹12,345')).toBeInTheDocument()
    expect(screen.getByText('42')).toBeInTheDocument()
    expect(screen.getByText('+5 this week')).toBeInTheDocument()
    expect(screen.getByText('37')).toBeInTheDocument()
    expect(screen.getByText('3')).toBeInTheDocument()
  })
})

describe('StudentsPage', () => {
  it('lists students and adds one', async () => {
    routeApi(apiFetch, {
      '/v1/admin/students?page=1': { items: [student], total: 1, page: 1, pageSize: 20 },
      'POST /v1/admin/students': { ...student, id: '33333333-3333-4333-8333-333333333333', fullName: 'Ravi Kumar' },
    })
    renderPage(<StudentsPage />)

    expect(await screen.findByText('Asha Verma')).toBeInTheDocument()
    expect(screen.getByText('+91 98765 43210')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Add student' }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.type(within(dialog).getByLabelText('Mobile number'), '9123456780')
    await userEvent.type(within(dialog).getByLabelText('Full name'), 'Ravi Kumar')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add student' }))

    await waitFor(() =>
      expect(bodyOf(apiFetch, 'POST', '/v1/admin/students')).toEqual({ phone: '9123456780', fullName: 'Ravi Kumar', email: null, branchId: null }),
    )
  })

  it('searches by name or phone', async () => {
    routeApi(apiFetch, {
      '/v1/admin/students?page=1': { items: [student], total: 1, page: 1, pageSize: 20 },
      '/v1/admin/students?page=1&search=98765': { items: [student], total: 1, page: 1, pageSize: 20 },
    })
    renderPage(<StudentsPage />)

    await userEvent.type(await screen.findByLabelText('Search students'), '98765')

    await waitFor(() => expect(apiFetch).toHaveBeenCalledWith('/v1/admin/students?page=1&search=98765'))
  })
})

describe('StudentDetailPage', () => {
  const detailUrl = `/v1/admin/students/${student.id}`
  const enrollment = {
    id: '44444444-4444-4444-8444-444444444444',
    item: { type: 'course', id: course.id, title: course.title },
    source: 'admin_assigned',
    status: 'active',
    startsAt: '2026-11-12T05:00:00.000Z',
    expiresAt: null,
    isActive: true,
  }

  it('gives a student a course', async () => {
    routeApi(apiFetch, {
      [detailUrl]: { student, enrollments: [], orders: [] },
      '/v1/admin/courses': [course],
      '/v1/admin/live-classes': [],
      [`POST ${detailUrl}/enrollments`]: enrollment,
    })
    renderPage(<StudentDetailPage />, { path: '/students/:id', at: `/students/${student.id}` })

    expect(await screen.findByRole('heading', { name: 'Asha Verma' })).toBeInTheDocument()
    await userEvent.selectOptions(await screen.findByLabelText('Course or class'), `course:${course.id}`)
    await userEvent.click(screen.getByRole('button', { name: 'Give access' }))

    await waitFor(() => expect(bodyOf(apiFetch, 'POST', `${detailUrl}/enrollments`)).toEqual({ courseId: course.id, expiresAt: null }))
  })

  it('revokes access', async () => {
    routeApi(apiFetch, {
      [detailUrl]: { student, enrollments: [enrollment], orders: [] },
      '/v1/admin/courses': [course],
      '/v1/admin/live-classes': [],
      [`DELETE /v1/admin/enrollments/${enrollment.id}`]: { ok: true },
    })
    renderPage(<StudentDetailPage />, { path: '/students/:id', at: `/students/${student.id}` })

    await userEvent.click(await screen.findByRole('button', { name: `Revoke ${course.title}` }))
    await userEvent.click(await screen.findByRole('button', { name: 'Revoke access' }))

    await waitFor(() => expect(apiFetch).toHaveBeenCalledWith(`/v1/admin/enrollments/${enrollment.id}`, { method: 'DELETE' }))
  })
})

describe('CourseEditorPage', () => {
  const sectionA = { id: '55555555-5555-4555-8555-555555555551', title: 'Basics', sortOrder: 0, lessons: [] }
  const sectionB = { id: '55555555-5555-4555-8555-555555555552', title: 'Advanced', sortOrder: 1, lessons: [] }
  const detail = {
    ...course,
    shortDescription: '',
    description: '',
    thumbnailUrl: null,
    validityDays: 365,
    publishedAt: null,
    categoryId: null,
    createdAt: course.updatedAt,
    sections: [sectionA, sectionB],
  }

  it('adds a section and moves sections', async () => {
    routeApi(apiFetch, {
      [`/v1/admin/courses/${course.id}`]: detail,
      '/v1/categories': [],
      [`/v1/admin/courses/${course.id}/students`]: [],
      [`POST /v1/admin/courses/${course.id}/sections`]: { id: 'new', title: 'Bonus', sortOrder: 2 },
      [`PUT /v1/admin/courses/${course.id}/sections/order`]: { ok: true },
    })
    renderPage(<CourseEditorPage />, { path: '/courses/:id', at: `/courses/${course.id}` })

    await userEvent.type(await screen.findByLabelText('New section'), 'Bonus')
    await userEvent.click(screen.getByRole('button', { name: 'Add section' }))
    await userEvent.click(screen.getByRole('button', { name: 'Move Basics down' }))

    await waitFor(() => expect(bodyOf(apiFetch, 'POST', `/v1/admin/courses/${course.id}/sections`)).toEqual({ title: 'Bonus' }))
    await waitFor(() =>
      expect(bodyOf(apiFetch, 'PUT', `/v1/admin/courses/${course.id}/sections/order`)).toEqual({ sectionIds: [sectionB.id, sectionA.id] }),
    )
  })
})

const teacherId = '77777777-7777-4777-8777-777777777777'

describe('LiveClassesPage', () => {
  it('schedules a standalone class at an IST time', async () => {
    routeApi(apiFetch, {
      '/v1/admin/live-classes?scope=upcoming': [],
      '/v1/admin/courses': [course],
      '/v1/admin/batches': [],
      '/v1/staff/me': { role: 'admin', teacher: null, zoomConnected: false },
      '/v1/admin/teachers?status=active': [{ id: teacherId, fullName: 'Meera Kapoor', headline: '', status: 'active' }],
      'POST /v1/admin/live-classes': { id: 'x' },
    })
    renderPage(<LiveClassesPage />)

    await userEvent.click(await screen.findByRole('button', { name: 'Schedule class' }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.type(within(dialog).getByLabelText('Title'), 'Goal-setting masterclass')
    await userEvent.selectOptions(within(dialog).getByLabelText('Teacher'), await within(dialog).findByRole('option', { name: 'Meera Kapoor' }))
    await userEvent.type(within(dialog).getByLabelText('Starts at (IST)'), '2030-01-15T19:30')
    await userEvent.clear(within(dialog).getByLabelText('Duration (minutes)'))
    await userEvent.type(within(dialog).getByLabelText('Duration (minutes)'), '90')
    await userEvent.type(within(dialog).getByLabelText('Price (₹)'), '499')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save class' }))

    await waitFor(() =>
      expect(bodyOf(apiFetch, 'POST', '/v1/admin/live-classes')).toMatchObject({
        title: 'Goal-setting masterclass',
        teacherId,
        autoZoom: false,
        startsAt: '2030-01-15T14:00:00.000Z',
        durationMinutes: 90,
        courseId: null,
        pricePaise: 49900,
      }),
    )
  })
})

describe('DoubtThreadPage', () => {
  it('replies as the FLP team', async () => {
    const doubtId = '66666666-6666-4666-8666-666666666666'
    routeApi(apiFetch, {
      [`/v1/doubts/${doubtId}`]: {
        id: doubtId,
        title: 'How do I price?',
        body: 'Stuck on pricing',
        bodyPreview: 'Stuck on pricing',
        status: 'open',
        replyCount: 0,
        lesson: null,
        author: { displayName: 'Asha V.', isStaff: false },
        isMine: false,
        createdAt: '2026-11-12T05:00:00.000Z',
        lastActivityAt: '2026-11-12T05:00:00.000Z',
        course: { id: course.id, title: course.title },
        replies: [],
      },
      [`POST /v1/doubts/${doubtId}/replies`]: { id: 'r', body: 'Start with costs', author: { displayName: 'FLP Admin', isStaff: true }, isMine: true, createdAt: '2026-11-12T06:00:00.000Z' },
    })
    renderPage(<DoubtThreadPage />, { path: '/doubts/:id', at: `/doubts/${doubtId}` })

    await userEvent.type(await screen.findByLabelText('Your answer'), 'Start with costs')
    await userEvent.click(screen.getByRole('button', { name: 'Post answer' }))

    await waitFor(() => expect(bodyOf(apiFetch, 'POST', `/v1/doubts/${doubtId}/replies`)).toEqual({ body: 'Start with costs' }))
  })
})

describe('TeachersPage', () => {
  it('adds a teacher who can log in with their email', async () => {
    routeApi(apiFetch, {
      '/v1/admin/teachers': [],
      'POST /v1/admin/teachers': { id: teacherId, fullName: 'Arjun Mehta' },
    })
    renderPage(<TeachersPage />)

    await userEvent.click(await screen.findByRole('button', { name: 'Add teacher' }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.type(within(dialog).getByLabelText('Full name'), 'Arjun Mehta')
    await userEvent.type(within(dialog).getByLabelText('Email (for login)'), 'arjun@flp.com')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add teacher' }))

    await waitFor(() =>
      expect(bodyOf(apiFetch, 'POST', '/v1/admin/teachers')).toMatchObject({ fullName: 'Arjun Mehta', email: 'arjun@flp.com', phone: null }),
    )
  })
})

describe('BatchDetailPage chat', () => {
  const batchId = '88888888-8888-4888-8888-888888888888'
  const asha = { id: student.id, fullName: 'Asha Verma', phone: '+919876543210', addedAt: '2026-11-20T05:00:00.000Z', mode: 'online', attendance: { held: 4, present: 3, percent: 75 } }
  const question = {
    id: '99999999-9999-4999-8999-999999999999',
    kind: 'to_teacher',
    body: 'How do I price?',
    createdAt: '2026-11-25T05:00:00.000Z',
    mine: false,
    sender: { id: student.id, name: 'Asha Verma', isTeacher: false },
    recipient: null,
    replyTo: null,
  }
  const routes = {
    [`/v1/staff/batches/${batchId}`]: {
      batch: {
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
      },
      members: [asha],
      sessions: [],
    },
    [`/v1/staff/batches/${batchId}/messages`]: [question],
    [`POST /v1/staff/batches/${batchId}/read`]: { ok: true },
    [`POST /v1/staff/batches/${batchId}/messages`]: { ...question, id: 'new', kind: 'announcement' },
  }

  it("doesn't show a teacher the students' mobile numbers", async () => {
    routeApi(apiFetch, routes)
    renderPage(<BatchDetailPage />, { path: '/batches/:id', at: `/batches/${batchId}`, role: 'teacher' })

    await userEvent.click(await screen.findByRole('tab', { name: /Students/ }))

    expect(await screen.findByRole('columnheader', { name: 'Student' })).toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: 'Mobile' })).toBeNull()
  })

  it('posts an announcement to everyone', async () => {
    routeApi(apiFetch, routes)
    renderPage(<BatchDetailPage />, { path: '/batches/:id', at: `/batches/${batchId}`, role: 'teacher' })

    await userEvent.type(await screen.findByLabelText('Message'), 'Notes: https://flp.example/notes')
    await userEvent.click(screen.getByRole('button', { name: 'Send' }))

    await waitFor(() =>
      expect(bodyOf(apiFetch, 'POST', `/v1/staff/batches/${batchId}/messages`)).toEqual({
        body: 'Notes: https://flp.example/notes',
        kind: 'announcement',
      }),
    )
  })

  it('replies privately to a student, quoting their message', async () => {
    routeApi(apiFetch, routes)
    renderPage(<BatchDetailPage />, { path: '/batches/:id', at: `/batches/${batchId}`, role: 'teacher' })

    await userEvent.click(await screen.findByRole('button', { name: 'Reply to Asha Verma' }))
    expect(screen.getByText(/Replying privately to/)).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('Message'), 'Start from your costs')
    await userEvent.click(screen.getByRole('button', { name: 'Send' }))

    await waitFor(() =>
      expect(bodyOf(apiFetch, 'POST', `/v1/staff/batches/${batchId}/messages`)).toEqual({ body: 'Start from your costs', replyToId: question.id }),
    )
  })

  it('sends a private message to one student', async () => {
    routeApi(apiFetch, routes)
    renderPage(<BatchDetailPage />, { path: '/batches/:id', at: `/batches/${batchId}`, role: 'teacher' })

    await userEvent.selectOptions(await screen.findByLabelText('Send to'), student.id)
    await userEvent.type(screen.getByLabelText('Message'), 'Please send your homework')
    await userEvent.click(screen.getByRole('button', { name: 'Send' }))

    await waitFor(() =>
      expect(bodyOf(apiFetch, 'POST', `/v1/staff/batches/${batchId}/messages`)).toEqual({
        body: 'Please send your homework',
        kind: 'to_student',
        recipientId: student.id,
      }),
    )
  })
})

describe('Deleting', () => {
  it('deletes a teacher after confirming', async () => {
    routeApi(apiFetch, {
      '/v1/admin/teachers': [
        { id: teacherId, fullName: 'Meera Kapoor', email: 'teacher@flp.com', phone: null, headline: '', bio: '', photoUrl: null, zoomUser: null, status: 'active', hasLogin: true, createdAt: '2026-11-26T05:00:00.000Z', courseCount: 0, batchCount: 0 },
      ],
      [`DELETE /v1/admin/teachers/${teacherId}`]: { ok: true },
    })
    renderPage(<TeachersPage />)

    await userEvent.click(await screen.findByRole('button', { name: 'Delete Meera Kapoor' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Delete teacher' }))

    await waitFor(() => expect(apiFetch).toHaveBeenCalledWith(`/v1/admin/teachers/${teacherId}`, { method: 'DELETE' }))
  })
})

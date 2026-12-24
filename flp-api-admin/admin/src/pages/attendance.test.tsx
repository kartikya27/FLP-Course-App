import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { apiFetch, apiDownload } = vi.hoisted(() => ({ apiFetch: vi.fn(), apiDownload: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { auth: {} } }))
vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  apiFetch,
  apiDownload,
}))

import type { AttendanceSheet } from '@/api/types'
import { AttendancePage } from '@/pages/AttendancePage'
import { BatchDetailPage } from '@/pages/BatchDetailPage'
import { ClassAttendancePage } from '@/pages/ClassAttendancePage'
import { bodyOf, renderPage, routeApi } from '@/test/render'

const classId = '77777777-7777-4777-8777-777777777777'
const batchId = '88888888-8888-4888-8888-888888888888'
const asha = '11111111-1111-4111-8111-111111111111'
const ravi = '22222222-2222-4222-8222-222222222222'
const sheetUrl = `/v1/staff/live-classes/${classId}/attendance`

function sheet(overrides: Partial<AttendanceSheet> = {}): AttendanceSheet {
  return {
    liveClass: {
      id: classId,
      title: 'Intro Class German A1',
      startsAt: '2026-11-28T11:00:00.000Z',
      endsAt: '2026-11-28T12:00:00.000Z',
      status: 'live',
      batch: { id: batchId, name: 'A1 Jhotwara Batch' },
      teacherName: 'Kuldeep Kumar',
    },
    canMark: true,
    counts: { total: 2, present: 1, absent: 0, unmarked: 1, offline: 1 },
    students: [
      {
        userId: asha,
        fullName: 'Asha Verma',
        memberMode: 'online',
        mode: 'online',
        modeChosen: false,
        status: 'present',
        auto: true,
        markedByName: null,
        markedAt: '2026-11-28T11:02:00.000Z',
        joinedAt: '2026-11-28T11:02:00.000Z',
      },
      {
        userId: ravi,
        fullName: 'Ravi Kumar',
        memberMode: 'online',
        mode: 'offline',
        modeChosen: true,
        status: null,
        auto: false,
        markedByName: null,
        markedAt: null,
        joinedAt: null,
      },
    ],
    ...overrides,
  }
}

describe('class attendance sheet', () => {
  beforeEach(() => {
    apiFetch.mockReset()
  })

  const show = () => renderPage(<ClassAttendancePage />, { path: '/attendance/:id', at: `/attendance/${classId}`, role: 'teacher' })

  it('shows who joined from the app and who chose offline', async () => {
    routeApi(apiFetch, { [sheetUrl]: sheet() })
    show()

    expect(await screen.findByText('Joined from the app at 4:32 PM')).toBeInTheDocument()
    expect(screen.getByText('Chose offline in the app')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mark Asha Verma present' })).toHaveAttribute('aria-pressed', 'true')
    const counts = screen.getByLabelText('Attendance so far')
    expect(within(counts).getByText('Not marked').nextSibling).toHaveTextContent('1')
  })

  it('marks an offline student present', async () => {
    routeApi(apiFetch, { [sheetUrl]: sheet(), [`PUT ${sheetUrl}`]: sheet() })
    show()

    await userEvent.click(await screen.findByRole('button', { name: 'Mark Ravi Kumar present' }))

    await waitFor(() => expect(bodyOf(apiFetch, 'PUT', sheetUrl)).toEqual({ marks: [{ userId: ravi, status: 'present' }] }))
  })

  it('clears a mark when the chosen status is pressed again', async () => {
    routeApi(apiFetch, { [sheetUrl]: sheet(), [`PUT ${sheetUrl}`]: sheet() })
    show()

    await userEvent.click(await screen.findByRole('button', { name: 'Mark Asha Verma present' }))

    await waitFor(() => expect(bodyOf(apiFetch, 'PUT', sheetUrl)).toEqual({ marks: [{ userId: asha, status: null }] }))
  })

  it('marks everyone not marked yet absent in one go', async () => {
    routeApi(apiFetch, { [sheetUrl]: sheet(), [`PUT ${sheetUrl}`]: sheet() })
    show()

    await userEvent.click(await screen.findByRole('button', { name: 'Mark the rest absent' }))

    await waitFor(() => expect(bodyOf(apiFetch, 'PUT', sheetUrl)).toEqual({ marks: [{ userId: ravi, status: 'absent' }] }))
  })

  it('switches a student to offline for this class', async () => {
    routeApi(apiFetch, { [sheetUrl]: sheet(), [`PUT ${sheetUrl}`]: sheet() })
    show()

    const group = await screen.findByRole('group', { name: 'How Asha Verma attends' })
    await userEvent.click(within(group).getByRole('button', { name: 'Offline' }))

    await waitFor(() =>
      expect(bodyOf(apiFetch, 'PUT', sheetUrl)).toEqual({ marks: [{ userId: asha, status: 'present', mode: 'offline' }] }),
    )
  })

  it('waits until 15 minutes before the class to take attendance', async () => {
    routeApi(apiFetch, { [sheetUrl]: sheet({ canMark: false, liveClass: { ...sheet().liveClass, status: 'scheduled' } }) })
    show()

    expect(await screen.findByRole('status')).toHaveTextContent('Attendance opens 15 minutes before the class starts')
    expect(screen.getByRole('button', { name: 'Mark Ravi Kumar present' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Mark the rest absent' })).toBeNull()
  })
})

describe('attendance list', () => {
  beforeEach(() => {
    apiFetch.mockReset()
  })

  it('lists classes with their counts and opens the sheet', async () => {
    routeApi(apiFetch, {
      '/v1/staff/attendance/classes': [
        {
          id: classId,
          title: 'Intro Class German A1',
          startsAt: '2026-11-28T11:00:00.000Z',
          endsAt: '2026-11-28T12:00:00.000Z',
          status: 'live',
          batch: { id: batchId, name: 'A1 Jhotwara Batch' },
          teacherName: 'Kuldeep Kumar',
          students: 5,
          present: 3,
          absent: 1,
        },
      ],
    })
    renderPage(<AttendancePage />, { role: 'teacher' })

    expect(await screen.findByText('3 present')).toBeInTheDocument()
    expect(screen.getByText(/1 not marked/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Take attendance' })).toHaveAttribute('href', `/attendance/${classId}`)
  })
})

describe('batch students and register', () => {
  beforeEach(() => {
    apiFetch.mockReset()
  })

  const batch = {
    id: batchId,
    name: 'A1 Jhotwara Batch',
    description: '',
    course: null,
    teacher: { id: '33333333-3333-4333-8333-333333333333', fullName: 'Kuldeep Kumar' },
    startsOn: '2026-11-20',
    endsOn: null,
    capacity: null,
    status: 'active',
    memberCount: 2,
    nextClassAt: null,
  }
  const members = [
    { id: asha, fullName: 'Asha Verma', phone: '+919876543210', addedAt: '2026-11-20T05:00:00.000Z', mode: 'online', attendance: { held: 2, present: 2, percent: 100 } },
    { id: ravi, fullName: 'Ravi Kumar', phone: '+919876543211', addedAt: '2026-11-20T05:00:00.000Z', mode: 'offline', attendance: { held: 2, present: 1, percent: 50 } },
  ]
  const routes = {
    [`/v1/staff/batches/${batchId}`]: { batch, members, sessions: [] },
    [`/v1/staff/batches/${batchId}/messages`]: [],
    [`POST /v1/staff/batches/${batchId}/read`]: { ok: true },
    [`PATCH /v1/staff/batches/${batchId}/members/${asha}`]: { userId: asha, mode: 'offline' },
    [`/v1/staff/batches/${batchId}/attendance`]: {
      classes: [
        { id: classId, title: 'Intro Class German A1', startsAt: '2026-11-27T11:00:00.000Z', held: true },
        { id: 'c2', title: 'Second class', startsAt: '2026-11-28T11:00:00.000Z', held: true },
      ],
      students: [
        { userId: asha, fullName: 'Asha Verma', mode: 'online', held: 2, present: 2, absent: 0, percent: 100, marks: { [classId]: { status: 'present', mode: 'online' }, c2: { status: 'present', mode: 'online' } } },
        { userId: ravi, fullName: 'Ravi Kumar', mode: 'offline', held: 2, present: 1, absent: 1, percent: 50, marks: { [classId]: { status: 'present', mode: 'offline' }, c2: { status: 'absent', mode: 'offline' } } },
      ],
    },
  }

  it('shows each student’s usual mode and attendance, and changes the mode', async () => {
    routeApi(apiFetch, routes)
    renderPage(<BatchDetailPage />, { path: '/batches/:id', at: `/batches/${batchId}`, role: 'teacher' })

    await userEvent.click(await screen.findByRole('tab', { name: /Students/ }))
    expect(await screen.findByText('50%')).toBeInTheDocument()
    const group = screen.getByRole('group', { name: 'How Asha Verma usually attends' })
    await userEvent.click(within(group).getByRole('button', { name: 'Offline' }))

    await waitFor(() =>
      expect(bodyOf(apiFetch, 'PATCH', `/v1/staff/batches/${batchId}/members/${asha}`)).toEqual({ mode: 'offline' }),
    )
  })

  it('shows the register with present and absent marks', async () => {
    routeApi(apiFetch, routes)
    renderPage(<BatchDetailPage />, { path: '/batches/:id', at: `/batches/${batchId}`, role: 'teacher' })

    await userEvent.click(await screen.findByRole('tab', { name: /Attendance/ }))

    expect(await screen.findByLabelText('Ravi Kumar on 28 Nov 2026: absent, offline')).toHaveTextContent('A')
    expect(screen.getByLabelText('Asha Verma on 27 Nov 2026: present')).toHaveTextContent('P')
    expect(screen.getByText('50% (1/2)')).toBeInTheDocument()
  })

  it('lets the admin add a student as offline', async () => {
    routeApi(apiFetch, {
      ...routes,
      [`/v1/staff/batches/${batchId}`]: { batch, members: [], sessions: [] },
      '/v1/admin/students?page=1&search=Neha': { items: [{ id: ravi, fullName: 'Neha Offline', phone: '+919800000000' }], total: 1 },
      [`POST /v1/admin/batches/${batchId}/members`]: { ok: true },
    })
    renderPage(<BatchDetailPage />, { path: '/batches/:id', at: `/batches/${batchId}`, role: 'admin' })

    await userEvent.click(await screen.findByRole('tab', { name: /Students/ }))
    await userEvent.click(within(screen.getByRole('group', { name: 'How the new student attends' })).getByRole('button', { name: 'Offline' }))
    await userEvent.type(screen.getByLabelText('Add a student'), 'Neha')
    await userEvent.click(await screen.findByRole('button', { name: 'Add' }))

    await waitFor(() =>
      expect(bodyOf(apiFetch, 'POST', `/v1/admin/batches/${batchId}/members`)).toEqual({ userId: ravi, mode: 'offline' }),
    )
  })
})

describe('attendance export', () => {
  beforeEach(() => {
    apiFetch.mockReset()
    apiDownload.mockReset().mockResolvedValue(undefined)
  })

  const batches = [{ id: batchId, name: 'A1 Jhotwara Batch' }]

  it('downloads a detailed report for a batch and date range', async () => {
    routeApi(apiFetch, { '/v1/staff/attendance/classes': [], '/v1/staff/batches': batches })
    renderPage(<AttendancePage />, { role: 'teacher' })

    await userEvent.click(await screen.findByRole('button', { name: 'Export report' }))
    const dialog = await screen.findByRole('dialog')
    await waitFor(() => expect(within(dialog).getByRole('option', { name: 'A1 Jhotwara Batch' })).toBeInTheDocument())
    await userEvent.selectOptions(within(dialog).getByLabelText('Batch'), batchId)
    const from = within(dialog).getByLabelText('From')
    await userEvent.clear(from)
    await userEvent.type(from, '2026-11-01')
    const to = within(dialog).getByLabelText('To')
    await userEvent.clear(to)
    await userEvent.type(to, '2026-11-28')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Download CSV' }))

    await waitFor(() =>
      expect(apiDownload).toHaveBeenCalledWith(
        `/v1/staff/attendance/report?format=detailed&from=2026-11-01&to=2026-11-28&batchId=${batchId}`,
        'flp-attendance-detailed.csv',
      ),
    )
  })

  it('asks for a batch before a register', async () => {
    routeApi(apiFetch, { '/v1/staff/attendance/classes': [], '/v1/staff/batches': batches })
    renderPage(<AttendancePage />, { role: 'teacher' })

    await userEvent.click(await screen.findByRole('button', { name: 'Export report' }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('radio', { name: /Register/ }))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Download CSV' }))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Choose a batch for the register')
    expect(apiDownload).not.toHaveBeenCalled()
  })
})

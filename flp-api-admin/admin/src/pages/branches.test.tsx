import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }))
vi.mock('@/lib/supabase', () => ({ supabase: { auth: {} } }))
vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  apiFetch,
}))

import { BatchesPage } from '@/pages/BatchesPage'
import { BranchesPage } from '@/pages/BranchesPage'
import { StudentsPage } from '@/pages/StudentsPage'
import { TeachersPage } from '@/pages/TeachersPage'
import { bodyOf, renderPage, routeApi } from '@/test/render'

const delhi = { id: 'b1111111-1111-4111-8111-111111111111', name: 'Delhi', address: 'Rajouri Garden', studentCount: 1, teacherCount: 1, batchCount: 1, createdAt: '2026-12-01T00:00:00.000Z' }
const mumbai = { id: 'b2222222-2222-4222-8222-222222222222', name: 'Mumbai', address: '', studentCount: 0, teacherCount: 0, batchCount: 1, createdAt: '2026-12-01T00:00:00.000Z' }
const branches = { '/v1/admin/branches': [delhi, mumbai] }

const student = {
  id: '11111111-1111-4111-8111-111111111111',
  fullName: 'Asha Verma',
  phone: '+919876543210',
  email: null,
  status: 'active',
  branchId: delhi.id,
  createdAt: '2026-11-01T00:00:00.000Z',
  enrollmentCount: 1,
}

const batch = (id: string, name: string, branchId: string | null) => ({
  id,
  name,
  description: '',
  course: null,
  teacher: { id: '77777777-7777-4777-8777-777777777777', fullName: 'Meera Kapoor' },
  startsOn: '2026-11-20',
  endsOn: null,
  capacity: 5,
  status: 'active',
  branchId,
  memberCount: 0,
  nextClassAt: null,
  unreadCount: 0,
})

beforeEach(() => {
  apiFetch.mockReset()
  localStorage.clear()
})

describe('BranchesPage', () => {
  it('lists branches with their counts and adds one', async () => {
    routeApi(apiFetch, { ...branches, 'POST /v1/admin/branches': { ...mumbai, id: 'b3333333-3333-4333-8333-333333333333', name: 'Pune' } })
    renderPage(<BranchesPage />)

    expect(await screen.findByText('Rajouri Garden')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Add branch' }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.type(within(dialog).getByLabelText('Branch name'), 'Pune')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add branch' }))

    await waitFor(() => expect(bodyOf(apiFetch, 'POST', '/v1/admin/branches')).toEqual({ name: 'Pune', address: '' }))
  })
})

describe('branch filters', () => {
  it('shows a student’s branch and asks the API for one branch’s students', async () => {
    routeApi(apiFetch, {
      ...branches,
      '/v1/admin/students?page=1': { items: [student], total: 1, page: 1, pageSize: 20 },
      [`/v1/admin/students?page=1&branchId=${mumbai.id}`]: { items: [], total: 0, page: 1, pageSize: 20 },
    })
    renderPage(<StudentsPage />)

    const row = (await screen.findByText('Asha Verma')).closest('tr')!
    expect(await within(row).findByText('Delhi')).toBeInTheDocument()
    await userEvent.selectOptions(screen.getByLabelText('Branch'), mumbai.id)
    expect(await screen.findByText('No students match')).toBeInTheDocument()
  })

  it('filters batches by branch and creates new ones in the chosen branch', async () => {
    routeApi(apiFetch, {
      ...branches,
      '/v1/staff/batches': [batch('a1', 'Delhi Evening', delhi.id), batch('a2', 'Mumbai Morning', mumbai.id)],
      '/v1/admin/courses': [],
      '/v1/admin/teachers?status=active': [],
      'POST /v1/admin/batches': batch('a3', 'Mumbai Weekend', mumbai.id),
    })
    renderPage(<BatchesPage />)

    expect(await screen.findByText('Delhi Evening')).toBeInTheDocument()
    await userEvent.selectOptions(await screen.findByLabelText('Branch'), mumbai.id)
    expect(screen.queryByText('Delhi Evening')).not.toBeInTheDocument()
    expect(screen.getByText('Mumbai Morning')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'New batch' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByLabelText('Branch')).toHaveValue(mumbai.id)
  })

  it('filters teachers by branch', async () => {
    const teacher = (id: string, fullName: string, branchId: string | null) => ({
      id,
      fullName,
      email: null,
      phone: null,
      headline: '',
      bio: '',
      photoUrl: null,
      zoomUser: null,
      status: 'active',
      branchId,
      hasLogin: false,
      createdAt: '2026-11-01T00:00:00.000Z',
      courseCount: 0,
      batchCount: 0,
    })
    routeApi(apiFetch, {
      ...branches,
      '/v1/admin/teachers': [teacher('t1', 'Meera Kapoor', delhi.id), teacher('t2', 'Rohan Shah', null)],
    })
    renderPage(<TeachersPage />)

    expect(await screen.findByText('Rohan Shah')).toBeInTheDocument()
    await userEvent.selectOptions(await screen.findByLabelText('Branch'), 'none')
    expect(screen.queryByText('Meera Kapoor')).not.toBeInTheDocument()
    expect(screen.getByText('Rohan Shah')).toBeInTheDocument()
  })
})

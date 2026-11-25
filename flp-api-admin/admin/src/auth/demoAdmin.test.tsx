import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createAuthMock, primeAuthMock, profile } from '@/test/auth-mock'

const { auth, apiFetch } = vi.hoisted(() => ({
  auth: {} as ReturnType<typeof createAuthMock>,
  apiFetch: vi.fn(),
}))
vi.mock('@/lib/supabase', () => ({ supabase: { auth } }))
vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  apiFetch,
}))

import { AuthProvider } from '@/auth/AuthProvider'
import { ApiError } from '@/lib/api'
import { getDemoToken, setDemoToken } from '@/lib/auth-token'
import { appRoutes } from '@/routes'

const admin = profile({ role: 'admin', email: 'admin@flp.com', fullName: 'FLP Admin' })

function renderApp(path = '/login') {
  const router = createMemoryRouter(appRoutes, { initialEntries: [path] })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </QueryClientProvider>,
  )
}

async function logIn(email: string, password: string) {
  await userEvent.type(await screen.findByLabelText('Email'), email)
  await userEvent.type(screen.getByLabelText('Password'), password)
  await userEvent.click(screen.getByRole('button', { name: 'Log in' }))
}

// The API answers by path; the dashboard's own data is irrelevant here.
function routeApi(routes: Record<string, unknown>) {
  apiFetch.mockImplementation(async (path: string) => {
    const value = routes[path] ?? (path.startsWith('/v1/admin/') ? new Promise(() => {}) : undefined)
    if (value instanceof Error) throw value
    return value
  })
}

describe('demo admin login (through the API)', () => {
  beforeEach(() => {
    Object.assign(auth, createAuthMock())
    primeAuthMock(auth, null)
    auth.signInWithPassword.mockResolvedValue({
      data: { user: null, session: null },
      error: { name: 'AuthApiError', status: 400, message: 'Invalid login credentials' },
    })
    apiFetch.mockReset()
    localStorage.clear()
  })

  it('logs in, keeps the API token, and skips Supabase', async () => {
    routeApi({
      '/v1/auth/options': { demoOtp: false, demoStaff: true },
      '/v1/auth/demo-staff': { accessToken: 'demo-admin-token', profile: admin },
    })
    renderApp()

    await logIn('admin@flp.com', 'admin1234')

    expect(await screen.findByRole('link', { name: /Courses/ })).toBeInTheDocument()
    expect(getDemoToken()).toBe('demo-admin-token')
    expect(auth.signInWithPassword).not.toHaveBeenCalled()
  })

  it('falls back to Supabase when the demo credentials do not match', async () => {
    routeApi({
      '/v1/auth/options': { demoOtp: false, demoStaff: true },
      '/v1/auth/demo-staff': new ApiError(401, 'INVALID_CREDENTIALS', 'Wrong email or password'),
    })
    renderApp()

    await logIn('someone@flp.com', 'secret-pass')

    expect(await screen.findByText('Wrong email or password')).toBeInTheDocument()
    expect(auth.signInWithPassword).toHaveBeenCalledTimes(1)
    expect(getDemoToken()).toBeNull()
  })

  it('logs a teacher in to their teaching page', async () => {
    const teacher = profile({ role: 'teacher', email: 'teacher@flp.com', fullName: 'Meera Kapoor' })
    routeApi({
      '/v1/auth/options': { demoOtp: false, demoStaff: true },
      '/v1/auth/demo-staff': { accessToken: 'demo-teacher-token', profile: teacher },
    })
    renderApp()

    await logIn('teacher@flp.com', 'teacher1234')

    expect(await screen.findByRole('link', { name: /My batches/ })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Orders/ })).not.toBeInTheDocument()
  })

  it('stays logged in after a reload, until logging out', async () => {
    setDemoToken('demo-admin-token')
    routeApi({ '/v1/auth/options': { demoOtp: false, demoStaff: true }, '/v1/me': admin })
    renderApp('/students')

    await userEvent.click(await screen.findByRole('button', { name: 'Log out' }))

    await waitFor(() => expect(screen.getByRole('button', { name: 'Log in' })).toBeInTheDocument())
    expect(getDemoToken()).toBeNull()
  })
})

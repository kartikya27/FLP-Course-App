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
import { clearDemoToken, getDemoToken } from '@/lib/auth-token'
import { appRoutes } from '@/routes'

const teacher = profile({ role: 'teacher', email: 'meera@flp.test', fullName: 'Meera Kapoor' })

function renderApp() {
  const router = createMemoryRouter(appRoutes, { initialEntries: ['/login'] })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </QueryClientProvider>,
  )
}

function routeApi(routes: Record<string, unknown>) {
  apiFetch.mockImplementation(async (path: string) => {
    const value = routes[path] ?? (path.startsWith('/v1/') ? new Promise(() => {}) : undefined)
    if (value instanceof Error) throw value
    return value
  })
}

describe('login with an emailed code', () => {
  beforeEach(() => {
    Object.assign(auth, createAuthMock())
    primeAuthMock(auth, null)
    apiFetch.mockReset()
    clearDemoToken()
  })

  it('starts with the code form when the API emails codes, and logs a teacher in', async () => {
    routeApi({
      '/v1/auth/options': { demoOtp: false, demoStaff: false, otpLogin: false, otpChannels: [], emailLogin: true },
      '/v1/auth/email-code/send': { channel: 'email', expiresInSeconds: 600, resendInSeconds: 30 },
      '/v1/auth/email-code/verify': { accessToken: 'staff-token', profile: teacher },
      '/v1/staff/me': { ok: true },
    })
    renderApp()

    await userEvent.type(await screen.findByLabelText('Email'), ' Meera@FLP.test ')
    await userEvent.click(screen.getByRole('button', { name: 'Email me a login code' }))

    expect(await screen.findByText(/a 6-digit code is on its way/)).toBeInTheDocument()
    expect(apiFetch).toHaveBeenCalledWith('/v1/auth/email-code/send', {
      method: 'POST',
      body: JSON.stringify({ email: 'meera@flp.test' }),
    })
    expect(screen.getByRole('button', { name: /Resend code in/ })).toBeDisabled()

    await userEvent.type(screen.getByLabelText('Login code'), 'Code: 482 913')
    expect(screen.getByLabelText('Login code')).toHaveValue('482913')
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }))

    await waitFor(() => expect(getDemoToken()).toBe('staff-token'))
    expect(apiFetch).toHaveBeenCalledWith('/v1/auth/email-code/verify', {
      method: 'POST',
      body: JSON.stringify({ email: 'meera@flp.test', code: '482913' }),
    })
  })

  it('shows the API message for a wrong code', async () => {
    routeApi({
      '/v1/auth/options': { emailLogin: true },
      '/v1/auth/email-code/send': { channel: 'email', expiresInSeconds: 600, resendInSeconds: 30 },
      '/v1/auth/email-code/verify': new ApiError(401, 'INVALID_OTP', 'Wrong code. Please try again.'),
    })
    renderApp()

    await userEvent.type(await screen.findByLabelText('Email'), 'meera@flp.test')
    await userEvent.click(screen.getByRole('button', { name: 'Email me a login code' }))
    await userEvent.type(await screen.findByLabelText('Login code'), '000000')
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Wrong code. Please try again.')
    expect(getDemoToken()).toBeNull()
  })

  it('checks the email before sending', async () => {
    routeApi({ '/v1/auth/options': { emailLogin: true } })
    renderApp()

    await userEvent.type(await screen.findByLabelText('Email'), 'not-an-email')
    await userEvent.click(screen.getByRole('button', { name: 'Email me a login code' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Enter a valid email')
    expect(apiFetch).not.toHaveBeenCalledWith('/v1/auth/email-code/send', expect.anything())
  })

  it('can switch to the password form and back', async () => {
    routeApi({ '/v1/auth/options': { emailLogin: true } })
    renderApp()

    await userEvent.click(await screen.findByRole('button', { name: 'Log in with a password instead' }))
    expect(screen.getByLabelText('Password')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Email me a login code instead' }))
    expect(screen.getByRole('button', { name: 'Email me a login code' })).toBeInTheDocument()
  })

  it('shows only the password form when the API does not email codes', async () => {
    routeApi({ '/v1/auth/options': { emailLogin: false, demoStaff: true } })
    renderApp()

    expect(await screen.findByLabelText('Password')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Email me a login code instead' })).toBeNull()
  })
})

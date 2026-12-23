import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createAuthMock, fakeSession, primeAuthMock, profile } from '@/test/auth-mock'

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
import { LoginPage } from '@/pages/LoginPage'

function renderLogin() {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={['/login']}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/" element={<p>dashboard home</p>} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  )
}

describe('LoginPage', () => {
  beforeEach(() => {
    Object.assign(auth, createAuthMock())
    apiFetch.mockReset()
  })

  it('shows and hides the password', async () => {
    primeAuthMock(auth, null)
    renderLogin()

    const field = await screen.findByLabelText('Password')
    await userEvent.type(field, 'correct-horse-battery')
    expect(field).toHaveAttribute('type', 'password')

    await userEvent.click(screen.getByRole('button', { name: 'Show password' }))
    expect(field).toHaveAttribute('type', 'text')
    expect(field).toHaveValue('correct-horse-battery')

    await userEvent.click(screen.getByRole('button', { name: 'Hide password' }))
    expect(field).toHaveAttribute('type', 'password')
  })

  it('shows required-field messages when submitted empty', async () => {
    primeAuthMock(auth, null)
    renderLogin()

    await userEvent.click(await screen.findByRole('button', { name: 'Log in' }))

    expect(await screen.findByText('Email is required')).toBeInTheDocument()
    expect(screen.getByText('Password is required')).toBeInTheDocument()
    expect(auth.signInWithPassword).not.toHaveBeenCalled()
  })

  it('rejects an invalid email', async () => {
    primeAuthMock(auth, null)
    renderLogin()

    await userEvent.type(await screen.findByLabelText('Email'), 'not-an-email')
    await userEvent.type(screen.getByLabelText('Password'), 'secret')
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }))

    expect(await screen.findByText('Enter a valid email')).toBeInTheDocument()
  })

  it('shows a friendly message for wrong credentials', async () => {
    primeAuthMock(auth, null)
    auth.signInWithPassword.mockResolvedValue({
      data: { user: null, session: null },
      error: { name: 'AuthApiError', status: 400, message: 'Invalid login credentials' },
    })
    renderLogin()

    await userEvent.type(await screen.findByLabelText('Email'), 'asha@example.com')
    await userEvent.type(screen.getByLabelText('Password'), 'wrong')
    await userEvent.click(screen.getByRole('button', { name: 'Log in' }))

    expect(await screen.findByText('Wrong email or password')).toBeInTheDocument()
    expect(auth.signInWithPassword).toHaveBeenCalledWith({
      email: 'asha@example.com',
      password: 'wrong',
    })
  })

  it('tells a non-admin they are not authorized', async () => {
    primeAuthMock(auth, fakeSession)
    apiFetch.mockResolvedValue(profile({ role: 'student' }))

    renderLogin()

    expect(await screen.findByText(/Not authorized/)).toBeInTheDocument()
  })

  it('sends an admin to the dashboard', async () => {
    primeAuthMock(auth, fakeSession)
    apiFetch.mockResolvedValue(profile({ role: 'admin' }))

    renderLogin()

    expect(await screen.findByText('dashboard home')).toBeInTheDocument()
  })

  it('offers a retry when the server cannot be reached, and recovers', async () => {
    primeAuthMock(auth, fakeSession)
    let meCalls = 0
    apiFetch.mockImplementation(async (path: string) => {
      if (path !== '/v1/me') return {}
      meCalls += 1
      if (meCalls === 1) throw new TypeError('Failed to fetch')
      return profile({ role: 'admin' })
    })
    renderLogin()

    expect(await screen.findByText(/Could not reach the FLP server/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))

    expect(await screen.findByText('dashboard home')).toBeInTheDocument()
  })

  describe('forgot password', () => {
    const codeSent = { channel: 'email', expiresInSeconds: 600, resendInSeconds: 30 }

    function routes(over: Record<string, () => unknown> = {}, options: object = { passwordReset: true }) {
      apiFetch.mockImplementation(async (path: string) => {
        if (over[path]) return over[path]()
        if (path === '/v1/auth/options') return options
        if (path === '/v1/auth/password/forgot') return codeSent
        return {}
      })
    }

    async function openAndSend() {
      await userEvent.click(await screen.findByRole('button', { name: 'Forgot password?' }))
      await userEvent.type(await screen.findByLabelText('Email'), 'Asha@Example.com')
      await userEvent.click(screen.getByRole('button', { name: 'Send reset code' }))
      await userEvent.type(await screen.findByLabelText('Reset code'), '123 456')
    }

    async function choose(password: string, again = password) {
      await userEvent.type(screen.getByLabelText('New password'), password)
      await userEvent.type(screen.getByLabelText('New password again'), again)
      await userEvent.click(screen.getByRole('button', { name: 'Change password and log in' }))
    }

    it('emails a code, sets the new password and logs in with it', async () => {
      primeAuthMock(auth, null)
      routes()
      renderLogin()
      await openAndSend()
      await choose('new-password-1')

      await vi.waitFor(() =>
        expect(auth.signInWithPassword).toHaveBeenCalledWith({ email: 'asha@example.com', password: 'new-password-1' }),
      )
      const reset = apiFetch.mock.calls.find(([path]) => path === '/v1/auth/password/reset')!
      expect(JSON.parse((reset[1] as RequestInit).body as string)).toEqual({
        email: 'asha@example.com',
        code: '123456',
        password: 'new-password-1',
      })
    })

    it('checks the new password before sending it', async () => {
      primeAuthMock(auth, null)
      routes()
      renderLogin()
      await openAndSend()
      await choose('new-password-1', 'different-1')

      expect(screen.getByText('The two passwords are different')).toBeInTheDocument()
      expect(apiFetch.mock.calls.some(([path]) => path === '/v1/auth/password/reset')).toBe(false)
    })

    it("shows the server's message for a wrong code and does not log in", async () => {
      primeAuthMock(auth, null)
      routes({
        '/v1/auth/password/reset': () => {
          throw new ApiError(401, 'INVALID_OTP', 'Wrong code. Please try again.')
        },
      })
      renderLogin()
      await openAndSend()
      await choose('new-password-1')

      expect(await screen.findByText('Wrong code. Please try again.')).toBeInTheDocument()
      expect(auth.signInWithPassword).not.toHaveBeenCalled()
    })

    it('says so when the server cannot email reset codes', async () => {
      primeAuthMock(auth, null)
      routes({}, {})
      renderLogin()
      await userEvent.click(await screen.findByRole('button', { name: 'Forgot password?' }))

      expect(await screen.findByText(/isn’t available right now/)).toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: 'Back to login' }))
      expect(screen.getByRole('button', { name: 'Log in' })).toBeInTheDocument()
    })

    it('is offered next to the email code login too', async () => {
      primeAuthMock(auth, null)
      routes({}, { emailLogin: true, passwordReset: true })
      renderLogin()

      expect(await screen.findByRole('button', { name: 'Email me a login code' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Forgot password?' })).toBeInTheDocument()
    })
  })
})

import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createMemoryRouter, RouterProvider } from 'react-router'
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
import { appRoutes } from '@/routes'

function renderAt(path: string) {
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

describe('app routes', () => {
  beforeEach(() => {
    Object.assign(auth, createAuthMock())
    apiFetch.mockReset()
  })

  it('sends a signed-out visitor to the login page', async () => {
    primeAuthMock(auth, null)

    renderAt('/students')

    expect(await screen.findByRole('button', { name: 'Log in' })).toBeInTheDocument()
  })

  it('shows the layout with every section link to an admin', async () => {
    primeAuthMock(auth, fakeSession)
    apiFetch.mockImplementation(async (path: string) => (path === '/v1/me' ? profile({ role: 'admin' }) : new Promise(() => {})))

    renderAt('/')

    for (const name of ['Dashboard', 'Courses', 'Live classes', 'Students', 'Orders', 'Doubts']) {
      expect(await screen.findByRole('link', { name: new RegExp(name) })).toBeInTheDocument()
    }
    expect(screen.getByRole('img', { name: 'FLP Worldwides' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Log out' })).toBeInTheDocument()
  })
})

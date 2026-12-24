import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import type { ReactElement } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router'
import type { Mock } from 'vitest'
import { AuthContext, type AuthStatus } from '@/auth/AuthProvider'

// Renders a page at a route (so useParams works) with a fresh query cache, logged in as `role`.
export function renderPage(
  ui: ReactElement,
  { path = '/', at = '/', role = 'admin' }: { path?: string; at?: string; role?: Extract<AuthStatus, 'admin' | 'teacher'> } = {},
) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } })
  const auth = {
    status: role,
    profile: { id: 'staff-1', role, fullName: role === 'admin' ? 'FLP Admin' : 'Meera Kapoor', phone: null, email: null, status: 'active' as const },
    signIn: async () => {},
    emailLogin: false,
    sendEmailCode: async () => {},
    passwordReset: false,
    sendResetCode: async () => {},
    resetPassword: async () => {},
    signInWithCode: async () => {},
    signOut: async () => {},
    retry: async () => {},
    profileChanged: () => {},
  }
  return render(
    <QueryClientProvider client={client}>
      <AuthContext.Provider value={auth}>
        <MemoryRouter initialEntries={[at]}>
          <Routes>
            <Route path={path} element={ui} />
            <Route path="*" element={<p>navigated away</p>} />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>,
  )
}

type Handler = unknown | ((init?: RequestInit) => unknown)

// Answers mocked apiFetch calls by "METHOD /path" (or "/path" for GET).
export function routeApi(mock: Mock, routes: Record<string, Handler>) {
  mock.mockImplementation(async (path: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    const handler = routes[`${method} ${path}`] ?? (method === 'GET' ? routes[path] : undefined)
    if (handler === undefined) throw new Error(`Unexpected API call: ${method} ${path}`)
    const value = typeof handler === 'function' ? await (handler as (i?: RequestInit) => unknown)(init) : handler
    if (value instanceof Error) throw value
    return value
  })
}

export function bodyOf(mock: Mock, method: string, path: string): unknown {
  const call = mock.mock.calls.find(([p, init]) => p === path && (init?.method ?? 'GET') === method)
  return call ? JSON.parse((call[1] as RequestInit).body as string) : undefined
}

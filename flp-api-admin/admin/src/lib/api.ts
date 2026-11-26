import { getAccessToken } from '@/lib/auth-token'

export interface ProfileDto {
  id: string
  role: 'student' | 'admin' | 'teacher'
  fullName: string | null
  phone: string | null
  email: string | null
  status: 'active' | 'blocked'
}

export class ApiError extends Error {
  readonly status: number
  readonly code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await getAccessToken()
  const headers = new Headers(init.headers)
  if (token) headers.set('Authorization', `Bearer ${token}`)
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }

  // A trailing "/" on the setting would make "//v1/…", which the API doesn't know.
  const base = import.meta.env.VITE_API_URL.replace(/\/+$/, '')
  const res = await fetch(`${base}${path}`, { ...init, headers })

  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as {
      error?: { code?: string; message?: string }
    } | null
    throw new ApiError(
      res.status,
      body?.error?.code ?? 'HTTP_ERROR',
      body?.error?.message ?? (res.statusText || `Request failed (${res.status})`),
    )
  }
  if (res.status === 204) return undefined as T
  return (await res.json()) as T
}

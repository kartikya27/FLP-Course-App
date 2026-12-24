import { env } from '../config/env';
import { ApiError } from './api-error';
import { getAccessToken } from './auth-token';
import { currentDeviceSession } from './device-session';

export { ApiError };

// React Native's fetch has no timeout of its own; a request that never answers would hang the UI.
const REQUEST_TIMEOUT_MS = 15_000;

export interface ProfileDto {
  id: string;
  role: 'student' | 'admin';
  fullName: string | null;
  phone: string | null;
  email: string | null;
  status: 'active' | 'blocked';
}

// Called when the API says this phone was signed out because the account signed in elsewhere.
let sessionReplaced: ((message: string) => void) | null = null;
export function onSessionReplaced(handler: (message: string) => void): () => void {
  sessionReplaced = handler;
  return () => {
    if (sessionReplaced === handler) sessionReplaced = null;
  };
}

// The headers every API request carries: the login, and which phone this is.
export async function authHeaders(init?: RequestInit['headers']): Promise<Headers> {
  const token = await getAccessToken();
  const headers = new Headers(init);
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const session = currentDeviceSession();
  if (session) headers.set('X-Device-Session', session);
  return headers;
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = await authHeaders(init.headers);
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(`${env.apiUrl}${path}`, { ...init, headers, signal: controller.signal });
  } catch (err) {
    if (controller.signal.aborted) {
      throw new ApiError(0, 'TIMEOUT', 'The server took too long to respond');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as {
      error?: { code?: string; message?: string };
    } | null;
    if (res.status === 401 && body?.error?.code === 'SESSION_REPLACED') {
      sessionReplaced?.(body.error.message ?? 'You were signed in on another phone.');
    }
    throw new ApiError(
      res.status,
      body?.error?.code ?? 'HTTP_ERROR',
      body?.error?.message ?? `Request failed (${res.status})`,
    );
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

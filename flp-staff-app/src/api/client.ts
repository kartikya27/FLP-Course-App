import { API_URL } from '../config';
import { useSession } from '../state/session';

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';

export interface Answer<T> {
  message?: string;
  data: T;
}

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
  }
}

const TIMEOUT = 30_000;

/** Calls the API as the logged-in person. A token that has run out is renewed first. */
export async function api<T>(method: Method, path: string, body?: object): Promise<Answer<T>> {
  const { token } = useSession.getState();

  try {
    return await send<T>(method, path, body, token);
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401 || !token) throw error;
  }

  return send<T>(method, path, body, await renew(token));
}

export async function logIn(email: string, password: string) {
  const { data } = await send<{ access_token: string }>('POST', '/login', { email, password }, null);
  useSession.getState().setToken(data.access_token);
}

/** @returns the number the code was sent to, as the server writes it */
export async function sendCode(phone: string): Promise<string> {
  const { data } = await send<{ phone: string }>('POST', '/login/code', { phone }, null);
  return data.phone;
}

export async function logInWithCode(phone: string, code: string) {
  const { data } = await send<{ access_token: string }>('POST', '/login/code/check', { phone, code }, null);
  useSession.getState().setToken(data.access_token);
}

export function logOut() {
  const { token, end } = useSession.getState();
  // Also blocks the token, if the server can be reached.
  if (token) send('POST', '/logout', undefined, token).catch(() => {});
  end();
}

export const errorText = (error: unknown) =>
  error instanceof Error && error.message ? error.message : 'Something went wrong. Please try again.';

// Several requests can find out at once that the token has run out; they share one renewal.
let renewal: Promise<string> | null = null;

async function renew(old: string): Promise<string> {
  const { token, setToken, end } = useSession.getState();
  if (!token) throw new ApiError('Please log in again.', 401); // logged out in the meantime
  if (token !== old) return token; // another request already did it

  renewal ??= send<{ access_token: string }>('POST', '/refresh', undefined, old)
    .then(({ data }) => {
      setToken(data.access_token);
      return data.access_token;
    })
    .catch(error => {
      // Only when the server says no; a lost connection must not log anybody out.
      if (error instanceof ApiError && [401, 404].includes(error.status)) end('Please log in again.');
      throw error;
    })
    .finally(() => {
      renewal = null;
    });

  return renewal;
}

async function send<T>(
  method: Method,
  path: string,
  body: object | undefined,
  token: string | null,
): Promise<Answer<T>> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), TIMEOUT);

  try {
    const response = await fetch(API_URL + path, {
      method,
      signal: abort.signal,
      headers: {
        Accept: 'application/json',
        ...(body ? { 'Content-Type': 'application/json' } : null),
        ...(token ? { Authorization: `Bearer ${token}` } : null),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const answer = await response.json().catch(() => null);

    if (!response.ok) throw new ApiError(problem(answer, response.status), response.status, answer?.code);
    if (!answer) throw new ApiError('The server gave no valid answer. Please try again.', response.status);

    return answer;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError('No connection to the server. Check your internet and try again.', 0);
  } finally {
    clearTimeout(timer);
  }
}

function problem(answer: any, status: number): string {
  const first = answer?.errors && Object.values<string[]>(answer.errors)[0]?.[0];

  if (first) return first;
  // With a code the server says itself how long to wait.
  if (status === 429 && !answer?.code) return 'Too many tries. Please wait a minute.';
  if (status >= 500) return 'The server has a problem. Please try again later.';
  return answer?.message || 'Something went wrong. Please try again.';
}

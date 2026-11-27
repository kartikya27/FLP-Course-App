import { createSign } from 'node:crypto';

// One push message to one phone. `title`/`body` show as a notification; `data` reaches the app.
export interface PushMessage {
  token: string;
  title?: string;
  body?: string;
  data: Record<string, string>;
}

// Sends pushes; answers the tokens the push service says are no longer valid (app removed).
export type PushSender = (messages: PushMessage[]) => Promise<{ invalidTokens: string[] }>;

// Firebase Cloud Messaging (HTTP v1) with a service account, without the Firebase Admin SDK.
export function createFcmSender(opts: {
  projectId: string;
  clientEmail: string;
  privateKey: string;
  fetch?: typeof globalThis.fetch;
}): PushSender {
  const doFetch = opts.fetch ?? globalThis.fetch;
  let cached: { token: string; expiresAt: number } | null = null;

  async function accessToken(): Promise<string> {
    if (cached && cached.expiresAt > Date.now() + 60_000) return cached.token;
    const now = Math.floor(Date.now() / 1000);
    const b64 = (v: object) => Buffer.from(JSON.stringify(v)).toString('base64url');
    const unsigned = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({
      iss: opts.clientEmail,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    })}`;
    const signature = createSign('RSA-SHA256').update(unsigned).sign(opts.privateKey).toString('base64url');
    const res = await doFetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: `${unsigned}.${signature}`,
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`Google sign-in for push failed: ${res.status}`);
    const body = (await res.json()) as { access_token: string; expires_in: number };
    cached = { token: body.access_token, expiresAt: Date.now() + body.expires_in * 1000 };
    return cached.token;
  }

  return async (messages) => {
    if (messages.length === 0) return { invalidTokens: [] };
    const token = await accessToken();
    const invalidTokens: string[] = [];
    await Promise.all(
      messages.map(async (m) => {
        const res = await doFetch(`https://fcm.googleapis.com/v1/projects/${opts.projectId}/messages:send`, {
          method: 'POST',
          headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
          body: JSON.stringify({
            message: {
              token: m.token,
              data: m.data,
              ...(m.title ? { notification: { title: m.title, body: m.body ?? '' } } : {}),
              android: { priority: 'high', ...(m.title ? { notification: { channel_id: 'flp-updates' } } : {}) },
            },
          }),
          signal: AbortSignal.timeout(15_000),
        });
        if (res.status === 404 || res.status === 400) {
          const text = await res.text();
          if (/UNREGISTERED|INVALID_ARGUMENT.*registration/i.test(text) || res.status === 404) invalidTokens.push(m.token);
        }
      }),
    );
    return { invalidTokens };
  };
}

// Shared pieces of the messaging providers (Zoho CPaaS, Gmail and Meta's WhatsApp Cloud API).

export type OtpChannelName = 'whatsapp' | 'sms';

// Sends a one-time login code to an Indian mobile number in E.164 (+91XXXXXXXXXX).
export interface OtpChannel {
  name: OtpChannelName;
  // Shown in the server log, e.g. "zoho-sms" or "meta-whatsapp".
  provider: string;
  send(phone: string, code: string): Promise<void>;
  // For the admin's test: after a failed send, what the provider account holds that may explain
  // it (e.g. the WhatsApp templates that exist). Null when there is nothing to add.
  diagnose?(err: unknown): Promise<string | null>;
}

export interface MailMessage {
  to: { address: string; name?: string | null };
  subject: string;
  html: string;
  text: string;
  // Echoed in the provider's logs, e.g. "order-<id>".
  reference?: string;
}

export interface Mailer {
  // e.g. "zoho-email", or "zoho-email → gmail-smtp" for one that falls back.
  provider: string;
  send(message: MailMessage): Promise<void>;
  // The mailers behind a fallback one, in the order tried.
  providers?: Mailer[];
}

// A provider answered with an error. `detail` is the provider's own message, for the server log
// only: it never reaches the app.
export class MessagingError extends Error {
  constructor(
    readonly provider: string,
    readonly status: number,
    readonly detail: string,
  ) {
    super(`${provider} failed (${status}): ${detail}`);
    this.name = 'MessagingError';
  }
}

export type FetchLike = typeof fetch;

const TIMEOUT_MS = 10_000;

// POSTs JSON and returns the parsed answer; throws MessagingError for a non-2xx answer or a
// network failure. `errorDetail` pulls the provider's message out of an error body.
export async function postJson(opts: {
  provider: string;
  url: string;
  headers: Record<string, string>;
  body: unknown;
  fetch?: FetchLike;
  errorDetail(json: unknown): string | undefined;
}): Promise<unknown> {
  const doFetch = opts.fetch ?? fetch;
  let response: Response;
  try {
    response = await doFetch(opts.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json', ...opts.headers },
      body: JSON.stringify(opts.body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    throw new MessagingError(opts.provider, 0, err instanceof Error ? err.message : 'network error');
  }
  const text = await response.text().catch(() => '');
  let json: unknown = undefined;
  try {
    json = text ? JSON.parse(text) : undefined;
  } catch {
    // Not JSON: the raw text goes in the error detail.
  }
  if (!response.ok) {
    throw new MessagingError(opts.provider, response.status, opts.errorDetail(json) ?? (text.slice(0, 300) || response.statusText));
  }
  return json;
}

export const escapeHtml = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

// Emails that are nice to have (receipts, welcome emails): a failure is logged, never thrown.
export async function emailQuietly(
  mailer: Mailer | null | undefined,
  log: { warn(obj: object, msg: string): void },
  message: MailMessage | (() => Promise<MailMessage | null>),
): Promise<void> {
  if (!mailer) return;
  try {
    const mail = typeof message === 'function' ? await message() : message;
    if (mail) await mailer.send(mail);
  } catch (err) {
    log.warn({ provider: mailer.provider, reason: err instanceof Error ? err.message : String(err) }, 'Email not sent');
  }
}

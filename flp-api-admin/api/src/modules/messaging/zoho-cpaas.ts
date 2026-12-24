import { MessagingError, postJson, type FetchLike, type Mailer, type OtpChannel } from './messaging.js';

// Zoho CPaaS (https://www.zoho.com/cpaas/help/api/api-home.html): transactional email, SMS and
// WhatsApp from one Zoho account. Each channel of an Agent has its own API key
// (Agents → <agent> → SMTP/API → API Setup), sent as "Authorization: Zoho-enczapikey <key>".
// SMS works for accounts in Zoho's India data centre and sends to Indian numbers only, through a
// DLT-approved template.

// A Zoho account lives in one region (data centre), and its keys only work there. FLP is in India
// (and SMS needs an India account), so India is tried first. Without ZOHO_CPAAS_BASE_URL, a key the
// India region turns away is tried once on the global region, which is then used from then on.
export const ZOHO_CPAAS_REGION_URLS = ['https://cpaas.zoho.in/v1.1', 'https://cpaas.zoho.com/v1.1'] as const;
export const ZOHO_CPAAS_DEFAULT_URL = ZOHO_CPAAS_REGION_URLS[0];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// A template is addressed by its key (a UUID) or by its alias.
function templateRef(template: string) {
  return UUID.test(template) ? { template_key: template } : { template_alias: template };
}

// Zoho errors look like { error: { code, message, details } } or { data: { error_code, message } }.
function zohoErrorDetail(json: unknown): string | undefined {
  const body = json as {
    error?: { code?: string; message?: string; details?: unknown };
    data?: { error_code?: string; message?: string };
    message?: string;
  } | null;
  if (body?.error) {
    const details = body.error.details ? ` ${JSON.stringify(body.error.details).slice(0, 300)}` : '';
    return `${body.error.code ?? ''} ${body.error.message ?? ''}${details}`.trim();
  }
  if (body?.data && !Array.isArray(body.data) && (body.data.error_code || body.data.message)) {
    return `${body.data.error_code ?? ''} ${body.data.message ?? ''}`.trim();
  }
  return body?.message;
}

interface ZohoBase {
  apiKey: string;
  // Set: always this region. Blank: India, then global (see ZOHO_CPAAS_REGION_URLS).
  baseUrl?: string;
  fetch?: FetchLike;
}

// The key belongs to another region: an "invalid API token" answer, or a server error without a
// Zoho error code (what Zoho gives a key from another region). Nothing was sent in either case.
function wrongRegion(err: unknown): boolean {
  if (!(err instanceof MessagingError)) return false;
  if (err.status === 401) return true;
  return err.status >= 500 && !/\b[A-Z]+_\d+\b/.test(err.detail);
}

// Zoho shows the key as "Zoho-enczapikey <key>"; pasted whole, the prefix would be sent twice.
export const bareZohoKey = (key: string) => key.trim().replace(/^Zoho-enczapikey\s+/i, '').trim();

// One sender per key: remembers the region that took the key.
function zohoSender(opts: ZohoBase, provider: string) {
  const apiKey = bareZohoKey(opts.apiKey);
  const regions = opts.baseUrl ? [opts.baseUrl] : [...ZOHO_CPAAS_REGION_URLS];
  let working: string | null = opts.baseUrl ?? null;
  const post = (base: string, path: string, body: unknown) =>
    postJson({
      provider,
      url: `${base.replace(/\/+$/, '')}${path}`,
      headers: { authorization: `Zoho-enczapikey ${apiKey}` },
      body,
      fetch: opts.fetch,
      errorDetail: zohoErrorDetail,
    });

  return async (path: string, body: unknown) => {
    if (working) return post(working, path, body);
    const failures: MessagingError[] = [];
    for (const base of regions) {
      try {
        const answer = await post(base, path, body);
        working = base;
        return answer;
      } catch (err) {
        if (!wrongRegion(err)) throw err;
        failures.push(err as MessagingError);
      }
    }
    // Every region turned the key away: say what each one answered, and what key was sent
    // (its length and first characters only), so a wrongly pasted key is easy to spot.
    const answers = failures.map((f, i) => `${new URL(regions[i]!).host} → HTTP ${f.status} ${f.detail.trim() || '(no message)'}`);
    const key = `key sent: ${apiKey.length} characters starting "${apiKey.slice(0, 4)}"`;
    throw new MessagingError(provider, failures[0]!.status, `${answers.join('; ')} (${key})`);
  };
}

// SMS login codes: POST /sms with the approved OTP template; `variable` is the template's
// merge tag for the code (e.g. {{otp}} → "otp").
export function createZohoSmsOtp(
  opts: ZohoBase & { senderKey: string; template: string; variable?: string },
): OtpChannel {
  const send = zohoSender(opts, 'zoho-sms');
  return {
    name: 'sms',
    provider: 'zoho-sms',
    async send(phone, code) {
      await send('/sms', {
        sender_key: opts.senderKey,
        ...templateRef(opts.template),
        to: [{ mobile_no: phone }],
        merge_info: { [opts.variable ?? 'otp']: code },
        client_reference: 'flp-login',
      });
    },
  };
}

// WhatsApp login codes through Zoho: POST /whatsapp from the WhatsApp number configured in Zoho.
export function createZohoWhatsappOtp(
  opts: ZohoBase & { from: string; template: string; variable?: string },
): OtpChannel {
  const send = zohoSender(opts, 'zoho-whatsapp');
  return {
    name: 'whatsapp',
    provider: 'zoho-whatsapp',
    async send(phone, code) {
      await send('/whatsapp', {
        from: opts.from,
        to: phone,
        ...templateRef(opts.template),
        merge_info: { [opts.variable ?? 'code']: code },
        client_reference: 'flp-login',
      });
    },
  };
}

// Transactional email: POST /email from a verified sender domain.
export function createZohoMailer(opts: ZohoBase & { fromAddress: string; fromName: string }): Mailer {
  const send = zohoSender(opts, 'zoho-email');
  return {
    provider: 'zoho-email',
    async send(message) {
      await send('/email', {
        from: { address: opts.fromAddress, name: opts.fromName },
        to: [{ email_address: { address: message.to.address, ...(message.to.name ? { name: message.to.name } : {}) } }],
        subject: message.subject,
        htmlbody: message.html,
        textbody: message.text,
        track_opens: false,
        track_clicks: false,
        ...(message.reference ? { client_reference: message.reference.slice(0, 100) } : {}),
      });
    },
  };
}

import { postJson, type FetchLike, type Mailer, type OtpChannel } from './messaging.js';

// Zoho CPaaS (https://www.zoho.com/cpaas/help/api/api-home.html): transactional email, SMS and
// WhatsApp from one Zoho account. Each channel of an Agent has its own API key
// (Agents → <agent> → SMTP/API → API Setup), sent as "Authorization: Zoho-enczapikey <key>".
// SMS works for accounts in Zoho's India data centre and sends to Indian numbers only, through a
// DLT-approved template.

export const ZOHO_CPAAS_DEFAULT_URL = 'https://cpaas.zoho.com/v1.1';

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
  baseUrl?: string;
  fetch?: FetchLike;
}

function send(opts: ZohoBase, provider: string, path: string, body: unknown) {
  return postJson({
    provider,
    url: `${(opts.baseUrl ?? ZOHO_CPAAS_DEFAULT_URL).replace(/\/+$/, '')}${path}`,
    headers: { authorization: `Zoho-enczapikey ${opts.apiKey}` },
    body,
    fetch: opts.fetch,
    errorDetail: zohoErrorDetail,
  });
}

// SMS login codes: POST /sms with the approved OTP template; `variable` is the template's
// merge tag for the code (e.g. {{otp}} → "otp").
export function createZohoSmsOtp(
  opts: ZohoBase & { senderKey: string; template: string; variable?: string },
): OtpChannel {
  return {
    name: 'sms',
    provider: 'zoho-sms',
    async send(phone, code) {
      await send(opts, 'zoho-sms', '/sms', {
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
  return {
    name: 'whatsapp',
    provider: 'zoho-whatsapp',
    async send(phone, code) {
      await send(opts, 'zoho-whatsapp', '/whatsapp', {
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
  return {
    provider: 'zoho-email',
    async send(message) {
      await send(opts, 'zoho-email', '/email', {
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

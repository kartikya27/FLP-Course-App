import { MessagingError, postJson, type FetchLike, type OtpChannel } from './messaging.js';

// Meta's WhatsApp Cloud API, called directly (no BSP in between).
// Needs, from Meta Business → WhatsApp Manager / the app in developers.facebook.com:
// - a permanent System User access token with whatsapp_business_messaging,
// - the Phone number ID of FLP's registered business number,
// - an approved AUTHENTICATION template with a "Copy code" button. Its body is fixed by Meta:
//   "{{1}} is your verification code." and the button carries the same code.
export const WHATSAPP_GRAPH_DEFAULT_VERSION = 'v23.0';

function metaErrorDetail(json: unknown): string | undefined {
  const error = (json as { error?: { message?: string; code?: number; error_subcode?: number; error_data?: { details?: string } } } | null)
    ?.error;
  if (!error) return undefined;
  const code = [error.code, error.error_subcode].filter((c) => c !== undefined).join('/');
  return `${code ? `#${code} ` : ''}${error.message ?? ''}${error.error_data?.details ? ` — ${error.error_data.details}` : ''}`.trim();
}

export interface WhatsappTemplate {
  name: string;
  language: string;
  status: string;
  category: string;
}

export const describeTemplate = (t: WhatsappTemplate) => `${t.name} (${t.language}, ${t.category.toLowerCase()}, ${t.status.toLowerCase()})`;

async function graphGet(opts: { accessToken: string; graphVersion?: string; fetch?: FetchLike }, path: string) {
  const token = opts.accessToken.trim().replace(/^Bearer\s+/i, '').trim();
  const res = await (opts.fetch ?? fetch)(`https://graph.facebook.com/${opts.graphVersion ?? WHATSAPP_GRAPH_DEFAULT_VERSION}/${path}`, {
    headers: { authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(10_000),
  });
  const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!res.ok) throw new MessagingError('meta-whatsapp', res.status, metaErrorDetail(json) ?? res.statusText);
  return json;
}

// The message templates of the WhatsApp Business Account(s) the token can use. Null when the token
// shows no WhatsApp Business Account.
export async function listWhatsappTemplates(opts: { accessToken: string; graphVersion?: string; fetch?: FetchLike }): Promise<WhatsappTemplate[] | null> {
  const token = opts.accessToken.trim().replace(/^Bearer\s+/i, '').trim();
  const debug = await graphGet(opts, `debug_token?input_token=${encodeURIComponent(token)}`);
  const scopes = (debug?.data as { granular_scopes?: { scope: string; target_ids?: string[] }[] } | undefined)?.granular_scopes ?? [];
  const accounts = [...new Set(scopes.filter((s) => s.scope.startsWith('whatsapp_business')).flatMap((s) => s.target_ids ?? []))];
  if (accounts.length === 0) return null;
  const templates: WhatsappTemplate[] = [];
  for (const account of accounts) {
    const list = await graphGet(opts, `${encodeURIComponent(account)}/message_templates?fields=name,language,status,category&limit=100`);
    templates.push(...((list?.data as WhatsappTemplate[] | undefined) ?? []));
  }
  return templates;
}

// The business number behind a Phone number ID, as Meta shows it.
export async function whatsappNumberInfo(opts: { accessToken: string; phoneNumberId: string; graphVersion?: string; fetch?: FetchLike }) {
  return graphGet(
    opts,
    `${encodeURIComponent(opts.phoneNumberId.trim())}?fields=display_phone_number,verified_name,quality_rating,code_verification_status,name_status,status,platform_type`,
  );
}

export function createMetaWhatsappOtp(opts: {
  accessToken: string;
  phoneNumberId: string;
  template: string;
  // The template's language code as approved, e.g. "en" or "en_US".
  language?: string;
  // The template has the copy-code (or one-tap) button, which needs the code as a parameter.
  copyCodeButton?: boolean;
  graphVersion?: string;
  fetch?: FetchLike;
}): OtpChannel {
  const url = `https://graph.facebook.com/${opts.graphVersion ?? WHATSAPP_GRAPH_DEFAULT_VERSION}/${encodeURIComponent(opts.phoneNumberId.trim())}/messages`;
  // A token pasted as "Bearer <token>" would be sent with the word twice.
  const token = opts.accessToken.trim().replace(/^Bearer\s+/i, '').trim();
  return {
    name: 'whatsapp',
    provider: 'meta-whatsapp',
    // When Meta can't find the template (#132001), list the templates the WhatsApp Business
    // Account does have, so the right name and language can be put in the settings.
    async diagnose(err) {
      if (!(err instanceof MessagingError) || !err.detail.includes('132001')) return null;
      const templates = await listWhatsappTemplates({ accessToken: token, graphVersion: opts.graphVersion, fetch: opts.fetch }).catch(() => null);
      if (templates === null) return 'Could not find the WhatsApp Business Account this token belongs to.';
      return templates.length
        ? `Templates on your WhatsApp account: ${templates.map(describeTemplate).join('; ')}. Put the right name in WHATSAPP_OTP_TEMPLATE and its language in WHATSAPP_OTP_LANGUAGE.`
        : 'Your WhatsApp account has no message templates yet. Create an Authentication template with a "Copy code" button in WhatsApp Manager.';
    },
    async send(phone, code) {
      const components: unknown[] = [{ type: 'body', parameters: [{ type: 'text', text: code }] }];
      if (opts.copyCodeButton ?? true) {
        components.push({ type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: code }] });
      }
      await postJson({
        provider: 'meta-whatsapp',
        url,
        headers: { authorization: `Bearer ${token}` },
        body: {
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          // Meta wants the number with its country code and no "+".
          to: phone.replace(/^\+/, ''),
          type: 'template',
          template: { name: opts.template, language: { code: opts.language ?? 'en' }, components },
        },
        fetch: opts.fetch,
        errorDetail: metaErrorDetail,
      });
    },
  };
}

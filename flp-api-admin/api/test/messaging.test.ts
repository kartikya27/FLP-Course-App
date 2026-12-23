import { describe, expect, it } from 'vitest';
import { loadEnv } from '../src/config/env.js';
import { loginCodeEmail, receiptEmail } from '../src/modules/messaging/emails.js';
import { createFallbackMailer } from '../src/modules/messaging/fallback-mailer.js';
import { createGmailMailer } from '../src/modules/messaging/gmail-smtp.js';
import { MessagingError } from '../src/modules/messaging/messaging.js';
import { mailerFromEnv, otpChannelsFromEnv } from '../src/modules/messaging/setup.js';
import { createMetaWhatsappOtp } from '../src/modules/messaging/whatsapp-cloud.js';
import { createZohoMailer, createZohoSmsOtp, createZohoWhatsappOtp } from '../src/modules/messaging/zoho-cpaas.js';

interface Call {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

function fakeFetch(answer: { status: number; body: unknown } = { status: 200, body: { status: 'success' } }) {
  const calls: Call[] = [];
  const fetch = (async (url: string, init: RequestInit) => {
    calls.push({ url, headers: init.headers as Record<string, string>, body: JSON.parse(init.body as string) });
    return new Response(JSON.stringify(answer.body), { status: answer.status, headers: { 'content-type': 'application/json' } });
  }) as unknown as typeof globalThis.fetch;
  return { fetch, calls };
}

describe('Zoho CPaaS', () => {
  it('sends an SMS code through the approved template', async () => {
    const { fetch, calls } = fakeFetch();
    const sms = createZohoSmsOtp({ apiKey: 'sms-key', senderKey: 'sender-1', template: '6200ca60-921a-11f1-92c4-2a30dd3b833c', fetch });

    await sms.send('+919876543210', '482913');

    expect(calls[0]!.url).toBe('https://cpaas.zoho.in/v1.1/sms');
    expect(calls[0]!.headers.authorization).toBe('Zoho-enczapikey sms-key');
    expect(calls[0]!.body).toEqual({
      sender_key: 'sender-1',
      template_key: '6200ca60-921a-11f1-92c4-2a30dd3b833c',
      to: [{ mobile_no: '+919876543210' }],
      merge_info: { otp: '482913' },
      client_reference: 'flp-login',
    });
  });

  it('addresses a template by alias when it is not a key', async () => {
    const { fetch, calls } = fakeFetch();
    const whatsapp = createZohoWhatsappOtp({
      apiKey: 'wa-key',
      from: '+918000000000',
      template: 'flp_login_code',
      variable: 'otp',
      baseUrl: 'https://cpaas.zoho.in/v1.1/',
      fetch,
    });

    await whatsapp.send('+919876543210', '111222');

    expect(calls[0]!.url).toBe('https://cpaas.zoho.in/v1.1/whatsapp');
    expect(calls[0]!.body).toMatchObject({
      from: '+918000000000',
      to: '+919876543210',
      template_alias: 'flp_login_code',
      merge_info: { otp: '111222' },
    });
  });

  it('sends an email with HTML and text', async () => {
    const { fetch, calls } = fakeFetch({ status: 200, body: { data: [{ code: 'EM_104', message: 'OK' }], message: 'OK' } });
    const mailer = createZohoMailer({ apiKey: 'mail-key', fromAddress: 'noreply@flp.test', fromName: 'FLP Worldwide', fetch });

    await mailer.send(loginCodeEmail({ to: 'meera@flp.test', name: 'Meera', code: '123456', minutes: 10 }));

    expect(calls[0]!.url).toBe('https://cpaas.zoho.in/v1.1/email');
    expect(calls[0]!.headers.authorization).toBe('Zoho-enczapikey mail-key');
    expect(calls[0]!.body).toMatchObject({
      from: { address: 'noreply@flp.test', name: 'FLP Worldwide' },
      to: [{ email_address: { address: 'meera@flp.test', name: 'Meera' } }],
      subject: '123456 is your FLP login code',
    });
    expect(calls[0]!.body.htmlbody).toContain('123456');
    expect(calls[0]!.body.textbody).toContain('123456');
  });

  it('uses the global region when India turns the key away, and keeps using it', async () => {
    const calls: string[] = [];
    const fetch = (async (url: string) => {
      calls.push(url);
      // A key from the other region: a server error with no message.
      if (url.includes('zoho.in')) return new Response('', { status: 500 });
      return new Response(JSON.stringify({ data: [{ code: 'EM_104', message: 'OK' }] }), { status: 200 });
    }) as unknown as typeof globalThis.fetch;
    const mailer = createZohoMailer({ apiKey: 'com-key', fromAddress: 'noreply@flp.test', fromName: 'FLP', fetch });

    await mailer.send(loginCodeEmail({ to: 'a@flp.test', name: null, code: '123456', minutes: 10 }));
    await mailer.send(loginCodeEmail({ to: 'b@flp.test', name: null, code: '654321', minutes: 10 }));

    expect(calls).toEqual(['https://cpaas.zoho.in/v1.1/email', 'https://cpaas.zoho.com/v1.1/email', 'https://cpaas.zoho.com/v1.1/email']);
  });

  it('says what each region answered when both turn the key away', async () => {
    const fetch = (async (url: string) =>
      url.includes('zoho.in')
        ? new Response('', { status: 500 })
        : new Response(JSON.stringify({ error: { code: 'TM_4001', message: 'Access Denied' } }), { status: 401 })) as unknown as typeof globalThis.fetch;
    const mailer = createZohoMailer({ apiKey: 'Zoho-enczapikey PHtE6r0L==', fromAddress: 'no-reply@flp.test', fromName: 'FLP', fetch });

    const err = (await mailer.send(loginCodeEmail({ to: 'a@flp.test', name: null, code: '1', minutes: 10 })).catch((e: unknown) => e)) as MessagingError;

    expect(err.status).toBe(500);
    expect(err.detail).toBe('cpaas.zoho.in → HTTP 500 (no message); cpaas.zoho.com → HTTP 401 TM_4001 Access Denied (key sent: 10 characters starting "PHtE")');
  });

  it("doesn't try another region for a real Zoho error, or when the region is set", async () => {
    const real = fakeFetch({ status: 400, body: { data: { error_code: 'TM_3004', message: 'Invalid request' } } });
    const mailer = createZohoMailer({ apiKey: 'k', fromAddress: 'noreply@flp.test', fromName: 'FLP', fetch: real.fetch });
    await expect(mailer.send(loginCodeEmail({ to: 'a@flp.test', name: null, code: '1', minutes: 10 }))).rejects.toThrow(/TM_3004/);
    expect(real.calls).toHaveLength(1);

    const pinned = fakeFetch({ status: 500, body: '' });
    const sms = createZohoSmsOtp({ apiKey: 'k', senderKey: 's', template: 't', baseUrl: 'https://cpaas.zoho.com/v1.1', fetch: pinned.fetch });
    await expect(sms.send('+919876543210', '1')).rejects.toBeInstanceOf(MessagingError);
    expect(pinned.calls.map((c) => c.url)).toEqual(['https://cpaas.zoho.com/v1.1/sms']);
  });

  it('sends the key once when it was pasted with its "Zoho-enczapikey" prefix', async () => {
    const { fetch, calls } = fakeFetch();
    const mailer = createZohoMailer({ apiKey: ' Zoho-enczapikey PHtE6r0L== ', fromAddress: 'no-reply@flp.test', fromName: 'FLP', fetch });

    await mailer.send(loginCodeEmail({ to: 'a@flp.test', name: null, code: '123456', minutes: 10 }));

    expect(calls[0]!.headers.authorization).toBe('Zoho-enczapikey PHtE6r0L==');
  });

  it("reports Zoho's error message", async () => {
    const { fetch } = fakeFetch({ status: 401, body: { error: { code: 'TM_4001', message: 'Access Denied' } } });
    const sms = createZohoSmsOtp({ apiKey: 'bad', senderKey: 's', template: 't', fetch });

    const err = await sms.send('+919876543210', '1').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(MessagingError);
    expect((err as MessagingError).status).toBe(401);
    expect((err as MessagingError).detail).toContain('TM_4001 Access Denied');
  });
});

describe('Meta WhatsApp Cloud API', () => {
  it("lists the account's templates when Meta can't find ours", async () => {
    const urls: string[] = [];
    const fetch = (async (url: string) => {
      urls.push(url);
      if (url.includes('/messages')) {
        return new Response(JSON.stringify({ error: { code: 132001, message: '(#132001) Template name does not exist in the translation' } }), { status: 404 });
      }
      if (url.includes('debug_token')) {
        return new Response(JSON.stringify({ data: { granular_scopes: [{ scope: 'whatsapp_business_management', target_ids: ['waba-1'] }] } }), { status: 200 });
      }
      return new Response(JSON.stringify({ data: [{ name: 'flp_otp', language: 'en_US', status: 'APPROVED', category: 'AUTHENTICATION' }] }), { status: 200 });
    }) as unknown as typeof globalThis.fetch;
    const whatsapp = createMetaWhatsappOtp({ accessToken: 'meta-token', phoneNumberId: '123', template: 'flp_login_code', fetch });

    const err = await whatsapp.send('+919876543210', '111111').catch((e: unknown) => e);
    const hint = await whatsapp.diagnose!(err);

    expect(hint).toBe(
      'Templates on your WhatsApp account: flp_otp (en_US, authentication, approved). Put the right name in WHATSAPP_OTP_TEMPLATE and its language in WHATSAPP_OTP_LANGUAGE.',
    );
    expect(urls[2]).toBe('https://graph.facebook.com/v23.0/waba-1/message_templates?fields=name,language,status,category&limit=100');
  });

  it('sends the token once when it was pasted with "Bearer"', async () => {
    const { fetch, calls } = fakeFetch({ status: 200, body: { messages: [{ id: 'wamid.1' }] } });
    const whatsapp = createMetaWhatsappOtp({ accessToken: 'Bearer meta-token ', phoneNumberId: ' 1234567890 ', template: 'flp_login', fetch });

    await whatsapp.send('+919876543210', '654321');

    expect(calls[0]!.headers.authorization).toBe('Bearer meta-token');
    expect(calls[0]!.url).toBe('https://graph.facebook.com/v23.0/1234567890/messages');
  });

  it('sends the authentication template with the code in the body and the copy-code button', async () => {
    const { fetch, calls } = fakeFetch({ status: 200, body: { messages: [{ id: 'wamid.1' }] } });
    const whatsapp = createMetaWhatsappOtp({ accessToken: 'meta-token', phoneNumberId: '1234567890', template: 'flp_login', fetch });

    await whatsapp.send('+919876543210', '654321');

    expect(calls[0]!.url).toBe('https://graph.facebook.com/v23.0/1234567890/messages');
    expect(calls[0]!.headers.authorization).toBe('Bearer meta-token');
    expect(calls[0]!.body).toEqual({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: '919876543210',
      type: 'template',
      template: {
        name: 'flp_login',
        language: { code: 'en' },
        components: [
          { type: 'body', parameters: [{ type: 'text', text: '654321' }] },
          { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: '654321' }] },
        ],
      },
    });
  });

  it('leaves the button out when the template has none', async () => {
    const { fetch, calls } = fakeFetch();
    const whatsapp = createMetaWhatsappOtp({
      accessToken: 't',
      phoneNumberId: '1',
      template: 'x',
      copyCodeButton: false,
      language: 'en_US',
      graphVersion: 'v24.0',
      fetch,
    });

    await whatsapp.send('+919876543210', '1');

    expect(calls[0]!.url).toContain('/v24.0/');
    const template = calls[0]!.body.template as { components: unknown[]; language: unknown };
    expect(template.components).toHaveLength(1);
    expect(template.language).toEqual({ code: 'en_US' });
  });

  it("reports Meta's error message", async () => {
    const { fetch } = fakeFetch({ status: 400, body: { error: { message: 'Template name does not exist', code: 132001 } } });
    const whatsapp = createMetaWhatsappOtp({ accessToken: 't', phoneNumberId: '1', template: 'x', fetch });

    await expect(whatsapp.send('+919876543210', '1')).rejects.toThrow(/#132001 Template name does not exist/);
  });
});

describe('messaging from the environment', () => {
  const required = { DATABASE_URL: 'postgresql://localhost:5432/flp', SUPABASE_URL: 'https://abc.supabase.co' };
  const secret = { AUTH_TOKEN_SECRET: 'x'.repeat(32) };
  const meta = { WHATSAPP_ACCESS_TOKEN: 't', WHATSAPP_PHONE_NUMBER_ID: '1', WHATSAPP_OTP_TEMPLATE: 'flp_login' };
  const zohoSms = { ZOHO_SMS_API_KEY: 'k', ZOHO_SMS_SENDER_KEY: 's', ZOHO_SMS_OTP_TEMPLATE: 'otp' };
  const zohoWa = { ZOHO_WHATSAPP_API_KEY: 'k', ZOHO_WHATSAPP_FROM: '+91', ZOHO_WHATSAPP_OTP_TEMPLATE: 't' };

  it('has nothing on by default', () => {
    const env = loadEnv(required);

    expect(otpChannelsFromEnv(env)).toEqual([]);
    expect(mailerFromEnv(env)).toBeUndefined();
  });

  it('tries Meta WhatsApp, then Zoho WhatsApp, then Zoho SMS', () => {
    const env = loadEnv({ ...required, ...secret, ...meta, ...zohoWa, ...zohoSms });

    expect(otpChannelsFromEnv(env).map((c) => c.provider)).toEqual(['meta-whatsapp', 'zoho-whatsapp', 'zoho-sms']);
  });

  it('follows OTP_CHANNELS', () => {
    const env = loadEnv({ ...required, ...secret, ...meta, ...zohoSms, OTP_CHANNELS: 'sms' });

    expect(otpChannelsFromEnv(env).map((c) => c.provider)).toEqual(['zoho-sms']);
    expect(() => loadEnv({ ...required, OTP_CHANNELS: 'whatsapp,telegram' })).toThrow(/OTP_CHANNELS/);
  });

  it('needs AUTH_TOKEN_SECRET for login codes', () => {
    expect(() => loadEnv({ ...required, ...meta })).toThrow(/AUTH_TOKEN_SECRET/);
    expect(() => loadEnv({ ...required, ZOHO_EMAIL_API_KEY: 'k', MAIL_FROM_ADDRESS: 'a@b.co' })).toThrow(/AUTH_TOKEN_SECRET/);
  });

  it('needs every key of a provider', () => {
    expect(() => loadEnv({ ...required, ...secret, WHATSAPP_ACCESS_TOKEN: 't' })).toThrow(/WHATSAPP_PHONE_NUMBER_ID/);
    expect(() => loadEnv({ ...required, ...secret, ZOHO_SMS_API_KEY: 'k' })).toThrow(/ZOHO_SMS_SENDER_KEY/);
    expect(() => loadEnv({ ...required, ...secret, ZOHO_EMAIL_API_KEY: 'k' })).toThrow(/MAIL_FROM_ADDRESS/);
  });

  it('builds the mailer', () => {
    const env = loadEnv({ ...required, ...secret, ZOHO_EMAIL_API_KEY: 'k', MAIL_FROM_ADDRESS: 'noreply@flp.test' });

    expect(mailerFromEnv(env)?.provider).toBe('zoho-email');
  });

  const zohoMail = { ZOHO_EMAIL_API_KEY: 'k', MAIL_FROM_ADDRESS: 'noreply@flp.test' };
  const gmail = { GMAIL_SMTP_USER: 'flp@gmail.com', GMAIL_SMTP_APP_PASSWORD: 'abcd efgh ijkl mnop' };

  it('tries Zoho then Gmail, or as MAIL_PROVIDERS says', () => {
    const provider = (extra: object) => mailerFromEnv(loadEnv({ ...required, ...secret, ...extra }))?.provider;

    expect(provider(gmail)).toBe('gmail-smtp');
    expect(provider({ ...zohoMail, ...gmail })).toBe('zoho-email → gmail-smtp');
    expect(provider({ ...zohoMail, ...gmail, MAIL_PROVIDERS: 'gmail, zoho' })).toBe('gmail-smtp → zoho-email');
    expect(provider({ ...zohoMail, ...gmail, MAIL_PROVIDERS: 'gmail' })).toBe('gmail-smtp');
  });

  it('refuses half-set or wrong Gmail settings', () => {
    expect(() => loadEnv({ ...required, ...secret, GMAIL_SMTP_USER: 'flp@gmail.com' })).toThrow(/GMAIL_SMTP_APP_PASSWORD/);
    expect(() => loadEnv({ ...required, ...gmail })).toThrow(/AUTH_TOKEN_SECRET/);
    expect(() => loadEnv({ ...required, ...secret, ...gmail, GMAIL_SMTP_PORT: '25' })).toThrow(/GMAIL_SMTP_PORT/);
    expect(() => loadEnv({ ...required, MAIL_PROVIDERS: 'outlook' })).toThrow(/MAIL_PROVIDERS/);
  });
});

describe('Gmail SMTP', () => {
  const mail = loginCodeEmail({ to: 'meera@flp.test', name: 'Meera', code: '123456', minutes: 10 });

  it('sends as the mailbox itself, with HTML and text', async () => {
    const calls: unknown[] = [];
    const mailer = createGmailMailer({
      user: 'flp@gmail.com',
      appPassword: 'x',
      fromName: 'FLP Worldwide',
      transport: { sendMail: async (m) => calls.push(m) },
    });

    await mailer.send(mail);

    expect(calls).toEqual([
      {
        from: { name: 'FLP Worldwide', address: 'flp@gmail.com' },
        to: { name: 'Meera', address: 'meera@flp.test' },
        subject: '123456 is your FLP login code',
        html: mail.html,
        text: mail.text,
      },
    ]);
  });

  it('says what to check when Google refuses the login', async () => {
    const refusal = Object.assign(new Error('Invalid login: 535-5.7.8 Username and Password not accepted'), { code: 'EAUTH', responseCode: 535 });
    const mailer = createGmailMailer({
      user: 'flp@gmail.com',
      appPassword: 'x',
      fromName: 'FLP',
      transport: { sendMail: async () => Promise.reject(refusal) },
    });

    const err = (await mailer.send(mail).catch((e: unknown) => e)) as MessagingError;
    expect(err).toBeInstanceOf(MessagingError);
    expect(err.status).toBe(535);
    expect(err.detail).toMatch(/535.*App password/);
  });
});

describe('email fallback', () => {
  const mail = loginCodeEmail({ to: 'meera@flp.test', name: null, code: '123456', minutes: 10 });
  const one = (provider: string, works: boolean, log: string[]) => ({
    provider,
    async send() {
      log.push(provider);
      if (!works) throw new Error(`${provider} is down`);
    },
  });

  it('stops at the first provider that sends', async () => {
    const tried: string[] = [];
    await createFallbackMailer([one('a', true, tried), one('b', true, tried)]).send(mail);
    expect(tried).toEqual(['a']);
  });

  it('sends through the next one when the first fails, and reports the failure', async () => {
    const tried: string[] = [];
    const failures: unknown[] = [];
    await createFallbackMailer([one('a', false, tried), one('b', true, tried)], (f) => failures.push(f)).send(mail);
    expect(tried).toEqual(['a', 'b']);
    expect(failures).toEqual([{ provider: 'a', reason: 'a is down' }]);
  });

  it('fails with every reason when none could send', async () => {
    await expect(createFallbackMailer([one('a', false, []), one('b', false, [])]).send(mail)).rejects.toThrow(/a is down; b is down/);
  });
});

describe('emails', () => {
  it('writes a receipt in rupees and IST', () => {
    const mail = receiptEmail({
      to: 'asha@flp.test',
      name: 'Asha <b>',
      orderId: 'abcdef12-0000-0000-0000-000000000000',
      item: 'Home Business',
      amountPaise: 149900,
      paidAt: new Date('2026-11-28T06:30:00Z'),
    });

    expect(mail.subject).toBe('Payment received: Home Business');
    expect(mail.text).toContain('₹1,499');
    expect(mail.text).toContain('IST');
    expect(mail.text).toContain('ABCDEF12');
    expect(mail.html).toContain('Asha &lt;b&gt;');
    expect(mail.html).not.toContain('Asha <b>');
  });
});

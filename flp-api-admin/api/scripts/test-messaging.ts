// Checks the WhatsApp, SMS and email settings from this Mac before they go on the live server.
// It uses the same senders as the API and prints each provider's own answer.
//
// 1. Put the messaging lines (WHATSAPP_*, ZOHO_*, MAIL_FROM_*) in api/.env.messaging (git-ignored).
// 2. From flp-api-admin/api:
//      npm run test:messaging -- --phone 98XXXXXXXX --email you@example.com
//    --phone and --email are both optional; without them it only checks the WhatsApp account
//    (business number and templates), which sends nothing.
import { parseArgs } from 'node:util';
import { newLoginCode } from '../src/modules/auth/login-codes.js';
import { loginCodeEmail } from '../src/modules/messaging/emails.js';
import { MessagingError, type Mailer, type OtpChannel } from '../src/modules/messaging/messaging.js';
import {
  createMetaWhatsappOtp,
  describeTemplate,
  listWhatsappTemplates,
  whatsappNumberInfo,
} from '../src/modules/messaging/whatsapp-cloud.js';
import { createZohoMailer, createZohoSmsOtp, createZohoWhatsappOtp } from '../src/modules/messaging/zoho-cpaas.js';
import { normalizeIndianPhone } from '../src/lib/phone.js';

const { values } = parseArgs({ options: { phone: { type: 'string' }, email: { type: 'string' } } });
const env = (name: string) => process.env[name]?.trim() || undefined;

const ok = (label: string, text: string) => console.log(`  ✓ ${label}: ${text}`);
const bad = (label: string, text: string) => console.log(`  ✗ ${label}: ${text}`);
const why = (err: unknown) =>
  err instanceof MessagingError ? `HTTP ${err.status}: ${err.detail.trim() || 'no message from the provider'}` : err instanceof Error ? err.message : String(err);

// The same channels the API builds from these settings.
const channels: OtpChannel[] = [];
const metaToken = env('WHATSAPP_ACCESS_TOKEN');
const metaNumber = env('WHATSAPP_PHONE_NUMBER_ID');
if (metaToken && metaNumber && env('WHATSAPP_OTP_TEMPLATE')) {
  channels.push(
    createMetaWhatsappOtp({
      accessToken: metaToken,
      phoneNumberId: metaNumber,
      template: env('WHATSAPP_OTP_TEMPLATE')!,
      language: env('WHATSAPP_OTP_LANGUAGE') ?? 'en',
      copyCodeButton: (env('WHATSAPP_OTP_BUTTON') ?? 'true') === 'true',
      graphVersion: env('WHATSAPP_GRAPH_VERSION'),
    }),
  );
}
if (env('ZOHO_WHATSAPP_API_KEY') && env('ZOHO_WHATSAPP_FROM') && env('ZOHO_WHATSAPP_OTP_TEMPLATE')) {
  channels.push(
    createZohoWhatsappOtp({
      apiKey: env('ZOHO_WHATSAPP_API_KEY')!,
      baseUrl: env('ZOHO_CPAAS_BASE_URL'),
      from: env('ZOHO_WHATSAPP_FROM')!,
      template: env('ZOHO_WHATSAPP_OTP_TEMPLATE')!,
      variable: env('ZOHO_WHATSAPP_OTP_VARIABLE') ?? 'code',
    }),
  );
}
if (env('ZOHO_SMS_API_KEY') && env('ZOHO_SMS_SENDER_KEY') && env('ZOHO_SMS_OTP_TEMPLATE')) {
  channels.push(
    createZohoSmsOtp({
      apiKey: env('ZOHO_SMS_API_KEY')!,
      baseUrl: env('ZOHO_CPAAS_BASE_URL'),
      senderKey: env('ZOHO_SMS_SENDER_KEY')!,
      template: env('ZOHO_SMS_OTP_TEMPLATE')!,
      variable: env('ZOHO_SMS_OTP_VARIABLE') ?? 'otp',
    }),
  );
}
const mailer: Mailer | null =
  env('ZOHO_EMAIL_API_KEY') && env('MAIL_FROM_ADDRESS')
    ? createZohoMailer({
        apiKey: env('ZOHO_EMAIL_API_KEY')!,
        baseUrl: env('ZOHO_CPAAS_BASE_URL'),
        fromAddress: env('MAIL_FROM_ADDRESS')!,
        fromName: env('MAIL_FROM_NAME') ?? 'FLP Worldwide',
      })
    : null;

console.log('Settings found:');
console.log(`  login codes: ${channels.map((c) => c.provider).join(' → ') || 'none'}`);
console.log(`  email: ${mailer ? `${mailer.provider} from ${env('MAIL_FROM_ADDRESS')}` : 'none'}`);

// The WhatsApp account, checked without sending anything.
if (metaToken && metaNumber) {
  console.log('\nWhatsApp account (Meta):');
  try {
    const info = (await whatsappNumberInfo({ accessToken: metaToken, phoneNumberId: metaNumber, graphVersion: env('WHATSAPP_GRAPH_VERSION') })) as Record<string, string>;
    ok('business number', `${info.display_phone_number} "${info.verified_name}", status ${info.status ?? '?'}, name ${info.name_status ?? '?'}, quality ${info.quality_rating ?? '?'}, ${info.platform_type ?? ''}`.trim());
  } catch (err) {
    bad('business number', why(err));
  }
  try {
    const templates = await listWhatsappTemplates({ accessToken: metaToken, graphVersion: env('WHATSAPP_GRAPH_VERSION') });
    if (templates === null) console.log("  - templates: this token can't list them (optional check; sending below is the real test)");
    else if (templates.length === 0) bad('templates', 'none yet');
    else {
      const wanted = env('WHATSAPP_OTP_TEMPLATE');
      const language = env('WHATSAPP_OTP_LANGUAGE') ?? 'en';
      const match = templates.find((t) => t.name === wanted && t.language === language);
      for (const t of templates) console.log(`    - ${describeTemplate(t)}`);
      if (match?.status === 'APPROVED') ok('login template', `${wanted} (${language}) is approved`);
      else if (match) bad('login template', `${wanted} (${language}) is ${match.status.toLowerCase()}, not approved yet`);
      else bad('login template', `no template named ${wanted} in language ${language}. Settings say WHATSAPP_OTP_TEMPLATE=${wanted}, WHATSAPP_OTP_LANGUAGE=${language}`);
    }
  } catch (err) {
    bad('templates', why(err));
  }
}

if (values.phone) {
  const phone = normalizeIndianPhone(values.phone);
  if (!phone) throw new Error('--phone must be a 10-digit Indian mobile number');
  console.log(`\nSending a test code to ${phone}:`);
  if (channels.length === 0) bad('login codes', 'no WhatsApp or SMS settings');
  for (const channel of channels) {
    try {
      await channel.send(phone, newLoginCode());
      ok(channel.provider, 'sent. Check the phone.');
    } catch (err) {
      bad(channel.provider, why(err));
    }
  }
}

if (values.email) {
  console.log(`\nSending a test email to ${values.email}:`);
  if (!mailer) bad('email', 'no Zoho email settings');
  else {
    try {
      await mailer.send(loginCodeEmail({ to: values.email, name: null, code: newLoginCode(), minutes: 10 }));
      ok(mailer.provider, 'sent. Check the inbox (and spam).');
    } catch (err) {
      bad(mailer.provider, why(err));
    }
  }
}

import type { Env } from '../../config/env.js';
import { createFallbackMailer } from './fallback-mailer.js';
import { createGmailMailer } from './gmail-smtp.js';
import type { Mailer, OtpChannel } from './messaging.js';
import { createMetaWhatsappOtp } from './whatsapp-cloud.js';
import { createZohoMailer, createZohoSmsOtp, createZohoWhatsappOtp } from './zoho-cpaas.js';

// Student login code channels from the environment, in OTP_CHANNELS order. WhatsApp goes through
// Meta's Cloud API directly when its keys are set, with Zoho's WhatsApp as a fallback.
export function otpChannelsFromEnv(env: Env): OtpChannel[] {
  const whatsapp: OtpChannel[] = [];
  if (env.WHATSAPP_ACCESS_TOKEN && env.WHATSAPP_PHONE_NUMBER_ID && env.WHATSAPP_OTP_TEMPLATE) {
    whatsapp.push(
      createMetaWhatsappOtp({
        accessToken: env.WHATSAPP_ACCESS_TOKEN,
        phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID,
        template: env.WHATSAPP_OTP_TEMPLATE,
        language: env.WHATSAPP_OTP_LANGUAGE,
        copyCodeButton: env.WHATSAPP_OTP_BUTTON === 'true',
        graphVersion: env.WHATSAPP_GRAPH_VERSION,
      }),
    );
  }
  if (env.ZOHO_WHATSAPP_API_KEY && env.ZOHO_WHATSAPP_FROM && env.ZOHO_WHATSAPP_OTP_TEMPLATE) {
    whatsapp.push(
      createZohoWhatsappOtp({
        apiKey: env.ZOHO_WHATSAPP_API_KEY,
        baseUrl: env.ZOHO_CPAAS_BASE_URL,
        from: env.ZOHO_WHATSAPP_FROM,
        template: env.ZOHO_WHATSAPP_OTP_TEMPLATE,
        variable: env.ZOHO_WHATSAPP_OTP_VARIABLE,
      }),
    );
  }
  const sms: OtpChannel[] = [];
  if (env.ZOHO_SMS_API_KEY && env.ZOHO_SMS_SENDER_KEY && env.ZOHO_SMS_OTP_TEMPLATE) {
    sms.push(
      createZohoSmsOtp({
        apiKey: env.ZOHO_SMS_API_KEY,
        baseUrl: env.ZOHO_CPAAS_BASE_URL,
        senderKey: env.ZOHO_SMS_SENDER_KEY,
        template: env.ZOHO_SMS_OTP_TEMPLATE,
        variable: env.ZOHO_SMS_OTP_VARIABLE,
      }),
    );
  }
  const byName = { whatsapp, sms };
  return [...new Set(env.OTP_CHANNELS)].flatMap((name) => byName[name]);
}

// Email providers from the environment, in MAIL_PROVIDERS order: when one fails, the next sends.
export function mailerFromEnv(
  env: Env,
  onFailure?: (failure: { provider: string; reason: string }) => void,
): Mailer | undefined {
  const zoho =
    env.ZOHO_EMAIL_API_KEY && env.MAIL_FROM_ADDRESS
      ? createZohoMailer({
          apiKey: env.ZOHO_EMAIL_API_KEY,
          baseUrl: env.ZOHO_CPAAS_BASE_URL,
          fromAddress: env.MAIL_FROM_ADDRESS,
          fromName: env.MAIL_FROM_NAME,
        })
      : undefined;
  const gmail =
    env.GMAIL_SMTP_USER && env.GMAIL_SMTP_APP_PASSWORD
      ? createGmailMailer({
          user: env.GMAIL_SMTP_USER,
          appPassword: env.GMAIL_SMTP_APP_PASSWORD,
          fromName: env.MAIL_FROM_NAME,
          port: env.GMAIL_SMTP_PORT === '587' ? 587 : 465,
        })
      : undefined;
  const byName = { zoho, gmail };
  const mailers = [...new Set(env.MAIL_PROVIDERS)].flatMap((name) => byName[name] ?? []);
  return mailers.length > 1 ? createFallbackMailer(mailers, onFailure) : mailers[0];
}

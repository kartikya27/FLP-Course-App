import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { AppError } from '../../lib/errors.js';
import { normalizeIndianPhone } from '../../lib/phone.js';
import { newLoginCode } from '../auth/login-codes.js';
import { escapeHtml, MessagingError, type Mailer, type OtpChannel } from './messaging.js';

const resultSchema = z.object({
  // e.g. "meta-whatsapp", "zoho-sms", "zoho-email", "gmail-smtp"
  provider: z.string(),
  channel: z.enum(['whatsapp', 'sms', 'email']),
  ok: z.boolean(),
  // The provider's own answer when it failed, e.g. "#132001 Template name does not exist".
  error: z.string().nullable(),
});

// The provider's reason, without the "<provider> failed (status):" prefix the log uses.
function reason(err: unknown): string {
  if (err instanceof MessagingError) {
    const detail = err.detail.trim() || 'no message from the provider';
    return `${err.status ? `HTTP ${err.status}: ` : ''}${detail}`;
  }
  return err instanceof Error ? err.message : String(err);
}

// Lets the admin check the WhatsApp, SMS and email settings from the panel: each provider is
// tried on its own (no fall-through), and its own error comes back, so a wrong key, phone number
// ID or template name shows up without reading the server log.
export const messagingTestRoutes: FastifyPluginAsyncZod<{ otpChannels: OtpChannel[]; mailer?: Mailer | null }> = async (
  app,
  { otpChannels, mailer },
) => {
  const mailers = mailer ? (mailer.providers ?? [mailer]) : [];

  app.get(
    '/v1/admin/messaging',
    {
      onRequest: [app.authenticate, app.requireAdmin],
      schema: {
        response: {
          200: z.object({
            otpChannels: z.array(z.object({ provider: z.string(), channel: z.enum(['whatsapp', 'sms']) })),
            // Every email provider together, e.g. "zoho-email → gmail-smtp".
            email: z.string().nullable(),
            // The same ones apart, in the order tried.
            emailProviders: z.array(z.string()),
          }),
        },
      },
    },
    async () => ({
      otpChannels: otpChannels.map((c) => ({ provider: c.provider, channel: c.name })),
      email: mailer?.provider ?? null,
      emailProviders: mailers.map((m) => m.provider),
    }),
  );

  app.post(
    '/v1/admin/messaging/test',
    {
      onRequest: [app.authenticate, app.requireAdmin],
      config: { rateLimit: { max: 10, timeWindow: '10 minutes', keyGenerator: (req) => `msg-test:${req.profile?.id ?? req.ip}` } },
      schema: {
        body: z
          .object({
            phone: z.string().max(20).optional(),
            email: z.string().trim().toLowerCase().max(200).pipe(z.email('Enter a valid email')).optional(),
          })
          .refine((b) => b.phone || b.email, 'Enter a mobile number or an email'),
        response: { 200: z.object({ results: z.array(resultSchema) }) },
      },
    },
    async (request) => {
      const results: z.infer<typeof resultSchema>[] = [];
      const { phone: rawPhone, email } = request.body;

      if (rawPhone) {
        const phone = normalizeIndianPhone(rawPhone);
        if (!phone) throw new AppError(400, 'VALIDATION_ERROR', 'Enter a valid 10-digit mobile number');
        if (otpChannels.length === 0) {
          throw new AppError(409, 'NOT_CONFIGURED', 'No WhatsApp or SMS settings are on the server yet.');
        }
        for (const channel of otpChannels) {
          try {
            // A random code that logs nobody in: this only checks that the message goes out.
            await channel.send(phone, newLoginCode());
            results.push({ provider: channel.provider, channel: channel.name, ok: true, error: null });
          } catch (err) {
            const hint = await channel.diagnose?.(err).catch(() => null);
            results.push({ provider: channel.provider, channel: channel.name, ok: false, error: hint ? `${reason(err)}. ${hint}` : reason(err) });
          }
        }
      }

      if (email) {
        if (mailers.length === 0) throw new AppError(409, 'NOT_CONFIGURED', 'No email settings are on the server yet.');
        const text = 'This is a test email from FLP Worldwide. Email from the API works.';
        for (const one of mailers) {
          try {
            await one.send({
              to: { address: email },
              subject: `FLP Worldwide test email (${one.provider})`,
              text,
              html: `<p>${escapeHtml(text)}</p>`,
              reference: 'settings-test',
            });
            results.push({ provider: one.provider, channel: 'email', ok: true, error: null });
          } catch (err) {
            results.push({ provider: one.provider, channel: 'email', ok: false, error: reason(err) });
          }
        }
      }

      request.log.info({ results: results.map(({ provider, ok }) => ({ provider, ok })) }, 'Admin tested the login messages');
      return { results };
    },
  );
};

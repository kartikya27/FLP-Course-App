import nodemailer from 'nodemailer';
import { MessagingError, type Mailer } from './messaging.js';

// Email through a Gmail or Google Workspace mailbox (smtp.gmail.com). Google refuses the normal
// password here: it needs an App password (Google Account → Security → 2-Step Verification →
// App passwords). Google sends at most about 500 emails a day from Gmail, 2,000 from Workspace.

const TIMEOUT_MS = 10_000;

export interface MailTransport {
  sendMail(mail: {
    from: { name: string; address: string };
    to: { name: string; address: string };
    subject: string;
    html: string;
    text: string;
  }): Promise<unknown>;
}

// Google shows the App password as "abcd efgh ijkl mnop"; the spaces are not part of it.
export const bareAppPassword = (password: string) => password.replace(/\s+/g, '');

export function createGmailMailer(opts: {
  user: string;
  appPassword: string;
  fromName: string;
  // 465 (TLS from the start), or 587 (STARTTLS) for hosts that block 465.
  port?: 465 | 587;
  transport?: MailTransport;
}): Mailer {
  const port = opts.port ?? 465;
  const transport: MailTransport =
    opts.transport ??
    nodemailer.createTransport({
      host: 'smtp.gmail.com',
      port,
      secure: port === 465,
      requireTLS: true,
      auth: { user: opts.user, pass: bareAppPassword(opts.appPassword) },
      connectionTimeout: TIMEOUT_MS,
      greetingTimeout: TIMEOUT_MS,
      socketTimeout: TIMEOUT_MS,
    });
  return {
    provider: 'gmail-smtp',
    async send(message) {
      try {
        await transport.sendMail({
          // Google replaces any other From address with the mailbox's own, so send as the mailbox.
          from: { name: opts.fromName, address: opts.user },
          to: { name: message.to.name ?? '', address: message.to.address },
          subject: message.subject,
          html: message.html,
          text: message.text,
        });
      } catch (err) {
        const { responseCode, code } = err as { responseCode?: number; code?: string };
        const text = err instanceof Error ? err.message : String(err);
        const hint = code === 'EAUTH' ? ' (check GMAIL_SMTP_USER, and that GMAIL_SMTP_APP_PASSWORD is a Google App password)' : '';
        throw new MessagingError('gmail-smtp', responseCode ?? 0, `${text}${hint}`);
      }
    },
  };
}

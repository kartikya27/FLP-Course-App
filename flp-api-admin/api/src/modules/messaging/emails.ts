import { escapeHtml, type MailMessage } from './messaging.js';

// The emails FLP sends. Plain, table-free HTML that reads well in Gmail on a phone, with a text
// version for clients that don't show HTML.

const BLUE = '#3667AC';

function layout(opts: { preheader: string; heading: string; paragraphs: string[]; code?: string; button?: { label: string; url: string } }) {
  const p = (html: string) => `<p style="margin:0 0 14px;font-size:15px;line-height:22px;color:#334155">${html}</p>`;
  const code = opts.code
    ? `<p style="margin:6px 0 18px;font-size:30px;letter-spacing:8px;font-weight:700;color:#0f172a;font-family:Menlo,Consolas,monospace">${escapeHtml(opts.code)}</p>`
    : '';
  const button = opts.button
    ? `<p style="margin:8px 0 20px"><a href="${escapeHtml(opts.button.url)}" style="display:inline-block;background:${BLUE};color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:11px 20px;border-radius:8px">${escapeHtml(opts.button.label)}</a></p>`
    : '';
  return `<!doctype html><html><body style="margin:0;padding:0;background:#f1f5f9">
<span style="display:none;max-height:0;overflow:hidden">${escapeHtml(opts.preheader)}</span>
<div style="max-width:520px;margin:0 auto;padding:24px 16px;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">
<div style="background:#ffffff;border-radius:12px;padding:28px 24px;border-top:4px solid ${BLUE}">
<p style="margin:0 0 18px;font-size:13px;font-weight:700;letter-spacing:1px;color:${BLUE}">FLP WORLDWIDE</p>
<h1 style="margin:0 0 14px;font-size:20px;line-height:28px;color:#0f172a">${escapeHtml(opts.heading)}</h1>
${opts.paragraphs.slice(0, 1).map(p).join('')}${code}${button}${opts.paragraphs.slice(1).map(p).join('')}
</div>
<p style="margin:16px 0 0;font-size:12px;line-height:18px;color:#64748b;text-align:center">FLP Worldwide · This is an automatic email, please don't reply.</p>
</div></body></html>`;
}

export function loginCodeEmail(opts: { to: string; name?: string | null; code: string; minutes: number }): MailMessage {
  const hello = opts.name ? `Hi ${opts.name},` : 'Hi,';
  return {
    to: { address: opts.to, name: opts.name },
    subject: `${opts.code} is your FLP login code`,
    html: layout({
      preheader: `Your FLP login code. It expires in ${opts.minutes} minutes.`,
      heading: 'Your login code',
      paragraphs: [
        `${escapeHtml(hello)} use this code to log in to the FLP admin panel:`,
        `It expires in ${opts.minutes} minutes. If you didn't try to log in, you can ignore this email; nobody can log in without the code.`,
      ],
      code: opts.code,
    }),
    text: `${hello}\n\nYour FLP login code is ${opts.code}. It expires in ${opts.minutes} minutes.\n\nIf you didn't try to log in, ignore this email.\n\nFLP Worldwide`,
    reference: 'staff-login',
  };
}

export function passwordResetEmail(opts: { to: string; name?: string | null; code: string; minutes: number }): MailMessage {
  const hello = opts.name ? `Hi ${opts.name},` : 'Hi,';
  return {
    to: { address: opts.to, name: opts.name },
    subject: `${opts.code} is your FLP password reset code`,
    html: layout({
      preheader: `Your FLP password reset code. It expires in ${opts.minutes} minutes.`,
      heading: 'Reset your password',
      paragraphs: [
        `${escapeHtml(hello)} use this code to choose a new password for the FLP admin panel:`,
        `It expires in ${opts.minutes} minutes. If you didn't ask for this, you can ignore this email; your password stays the same. Never share this code.`,
      ],
      code: opts.code,
    }),
    text: `${hello}\n\nYour FLP password reset code is ${opts.code}. It expires in ${opts.minutes} minutes.\n\nIf you didn't ask for this, ignore this email; your password stays the same. Never share this code.\n\nFLP Worldwide`,
    reference: 'staff-password-reset',
  };
}

export function teacherWelcomeEmail(opts: { to: string; name: string; loginUrl?: string }): MailMessage {
  const where = opts.loginUrl ? `at ${opts.loginUrl}` : 'in the FLP admin panel';
  return {
    to: { address: opts.to, name: opts.name },
    subject: 'You can now teach on FLP',
    html: layout({
      preheader: 'Log in to see your batches and start live classes.',
      heading: `Welcome, ${opts.name}`,
      paragraphs: [
        `You've been added as a teacher on FLP Worldwide. Log in ${escapeHtml(where)} with this email address. We'll email you a one-time code; there's no password to remember.`,
        "There you'll see your batches and classes, start live classes, and answer your students' doubts.",
      ],
      button: opts.loginUrl ? { label: 'Open the FLP panel', url: opts.loginUrl } : undefined,
    }),
    text: `Welcome, ${opts.name}\n\nYou've been added as a teacher on FLP Worldwide. Log in ${where} with this email address. We'll email you a one-time code.\n\nFLP Worldwide`,
    reference: 'teacher-welcome',
  };
}

export function receiptEmail(opts: {
  to: string;
  name?: string | null;
  orderId: string;
  item: string;
  amountPaise: number;
  paidAt: Date;
}): MailMessage {
  const amount = `₹${(opts.amountPaise / 100).toLocaleString('en-IN', { minimumFractionDigits: opts.amountPaise % 100 ? 2 : 0 })}`;
  const date = opts.paidAt.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
  const hello = opts.name ? `Hi ${opts.name},` : 'Hi,';
  const ref = opts.orderId.slice(0, 8).toUpperCase();
  return {
    to: { address: opts.to, name: opts.name },
    subject: `Payment received: ${opts.item}`,
    html: layout({
      preheader: `${amount} paid for ${opts.item}.`,
      heading: 'Payment received',
      paragraphs: [
        `${escapeHtml(hello)} thank you! You have access to <b>${escapeHtml(opts.item)}</b> in the FLP app now.`,
        `<b>Amount:</b> ${escapeHtml(amount)}<br><b>Paid on:</b> ${escapeHtml(date)} IST<br><b>Order:</b> ${escapeHtml(ref)}`,
        'Keep this email as your receipt. Your purchases are also listed in the app under Account → Purchase history.',
      ],
    }),
    text: `${hello}\n\nThank you! You have access to ${opts.item} in the FLP app now.\n\nAmount: ${amount}\nPaid on: ${date} IST\nOrder: ${ref}\n\nFLP Worldwide`,
    reference: `order-${opts.orderId}`,
  };
}

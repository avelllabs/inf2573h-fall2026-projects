/**
 * Sends one email. Server only. Gmail (GMAIL_USER + GMAIL_APP_PASSWORD, an app password from the
 * Google account's security settings) or Resend (RESEND_API_KEY + DEMO_FROM_EMAIL on a verified
 * domain). With neither set it sends nothing and says so.
 */
import nodemailer from 'nodemailer';

type Mail = { to: string; subject: string; html: string; text: string; replyTo?: string };
export type MailResult = 'sent' | 'off' | 'failed';

export async function sendMail(m: Mail): Promise<MailResult> {
  const gmailUser = process.env.GMAIL_USER;
  const gmailPass = process.env.GMAIL_APP_PASSWORD;
  if (gmailUser && gmailPass) {
    try {
      const transport = nodemailer.createTransport({
        service: 'gmail',
        auth: { user: gmailUser, pass: gmailPass.replace(/\s+/g, '') },
      });
      await transport.sendMail({
        from: `Grid <${gmailUser}>`,
        to: m.to,
        subject: m.subject,
        html: m.html,
        text: m.text,
        replyTo: m.replyTo,
      });
      return 'sent';
    } catch (e) {
      const err = e as { code?: string; response?: string };
      console.error('[mail] Gmail refused the message:', err.code || 'error', err.response || '');
      return 'failed';
    }
  }
  const key = process.env.RESEND_API_KEY;
  const from = process.env.DEMO_FROM_EMAIL;
  if (key && from) {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from,
        to: [m.to],
        subject: m.subject,
        html: m.html,
        text: m.text,
        ...(m.replyTo ? { reply_to: m.replyTo } : {}),
      }),
    }).catch(() => null);
    if (res?.ok) return 'sent';
    const why = res ? ((await res.json().catch(() => ({}))) as { message?: string }).message : '';
    console.error('[mail] Resend refused the message:', res?.status ?? 'network', why || '');
    return 'failed';
  }
  console.warn('[mail] Not sent: set GMAIL_USER and GMAIL_APP_PASSWORD (or Resend) on the server.');
  return 'off';
}

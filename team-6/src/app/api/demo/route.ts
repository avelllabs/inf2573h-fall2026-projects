import { NextResponse } from 'next/server';
import { z } from 'zod';
import { sampleAllowed, siteEmail } from '@/lib/env';
import { sendMail } from '@/lib/mailer';
import { demoEmail } from '@/lib/demo-email';
import { rateLimit, safeRequest } from '@/lib/security';

/**
 * "Try a demo": emails the visitor a link to the demo workspace and a way to talk to the team.
 * Sends from the site's Gmail (or Resend), see mailer.ts. Without either it says so, and the
 * visitor can still open the demo straight away.
 */
export async function POST(req: Request) {
  try {
    safeRequest(req);
    if (!sampleAllowed)
      return NextResponse.json({ error: 'The demo is off on this server.' }, { status: 403 });
    const { email } = z
      .object({ email: z.email().max(200) })
      .strict()
      .parse(await req.json());
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
    if (
      !rateLimit(`demo:${ip}`, Date.now(), 8) ||
      !rateLimit(`demo-to:${email.toLowerCase()}`, Date.now(), 3)
    )
      return NextResponse.json(
        { error: 'We’ve sent a few demo emails already. Open the demo below instead.' },
        { status: 429 },
      );
    const mail = demoEmail();
    const result = await sendMail({
      to: email,
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
      replyTo: siteEmail,
    });
    return NextResponse.json({ sent: result === 'sent', url: '/demo' });
  } catch {
    return NextResponse.json({ error: 'Enter a valid email address.' }, { status: 400 });
  }
}

/** Development only: preview the email in a browser. */
export async function GET() {
  if (process.env.NODE_ENV === 'production' && process.env.DEMO_EMAIL_PREVIEW !== '1')
    return NextResponse.json({ error: 'Not available' }, { status: 404 });
  return new Response(demoEmail().html, {
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}

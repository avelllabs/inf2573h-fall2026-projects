/**
 * The "Try a demo" email: a link into the demo workspace and a way to reach the team.
 * Server only. Nothing the visitor typed is placed in the email body.
 */
import { siteEmail, siteUrl } from './env';

/** Where "Talk to our team" goes: a booking link if one is set, otherwise an email to support. */
export function teamUrl() {
  if (process.env.DEMO_TEAM_URL) return process.env.DEMO_TEAM_URL;
  return `mailto:${siteEmail}?subject=${encodeURIComponent('Talk to the Grid team')}`;
}

export const demoLink = () => `${siteUrl.replace(/\/$/, '')}/demo`;

const BLUE = '#1552d0';
const INK = '#0f172a';
const MUTED = '#475569';

export function demoEmail(link = demoLink(), team = teamUrl()) {
  const subject = 'Your Grid demo is ready';
  const tries = [
    ['Home', 'who needs a reply this week, and the follow-ups Grid drafted.'],
    ['Learn', 'open a past practice to see its score and next steps, or start a new one.'],
    ['People → Map', 'how Alex’s circles connect, and the introductions that worked out.'],
  ];
  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${subject}</title></head>
<body style="margin:0;padding:0;background:#f4f6fb;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">Open Alex’s workspace: two months of people, chats and practice.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6fb;padding:32px 12px;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;border:1px solid #e2e8f0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
<tr><td style="padding:32px 36px 0;">
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td style="width:28px;height:28px;background:${BLUE};border-radius:8px;"></td>
<td style="padding-left:10px;font-size:20px;font-weight:700;color:${INK};letter-spacing:-0.02em;">grid</td>
</tr></table>
</td></tr>
<tr><td style="padding:28px 36px 0;">
<h1 style="margin:0;font-size:26px;line-height:1.25;color:${INK};letter-spacing:-0.02em;">Your Grid demo is ready</h1>
<p style="margin:14px 0 0;font-size:16px;line-height:1.6;color:${MUTED};">You’ll be looking around Alex’s workspace. Alex has used Grid for a couple of months: people they’ve met, past conversations, practice sessions with scores, skills and introductions that worked out.</p>
</td></tr>
<tr><td style="padding:24px 36px 0;">
<a href="${link}" style="display:inline-block;background:${BLUE};color:#ffffff;text-decoration:none;font-size:16px;font-weight:600;padding:14px 26px;border-radius:999px;">Open the demo &rarr;</a>
</td></tr>
<tr><td style="padding:28px 36px 0;">
<p style="margin:0 0 10px;font-size:13px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:${MUTED};">Three things to try</p>
${tries
  .map(
    ([where, what], i) =>
      `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 10px;"><tr>
<td valign="top" style="width:26px;"><div style="width:26px;height:26px;background:#e8efff;color:${BLUE};border-radius:999px;text-align:center;font-size:13px;font-weight:700;line-height:26px;">${i + 1}</div></td>
<td style="padding-left:12px;font-size:15px;line-height:1.55;color:${INK};"><strong>${where}:</strong> <span style="color:${MUTED};">${what}</span></td>
</tr></table>`,
  )
  .join('\n')}
</td></tr>
<tr><td style="padding:18px 36px 0;"><div style="border-top:1px solid #e2e8f0;"></div></td></tr>
<tr><td style="padding:22px 36px 0;">
<p style="margin:0;font-size:16px;font-weight:600;color:${INK};">Want a walkthrough?</p>
<p style="margin:6px 0 16px;font-size:15px;line-height:1.6;color:${MUTED};">Our team can show you how Grid fits your program or team, and answer questions.</p>
<a href="${team}" style="display:inline-block;background:#ffffff;color:${BLUE};text-decoration:none;font-size:15px;font-weight:600;padding:12px 22px;border-radius:999px;border:1px solid #cbd5e1;">Talk to our team</a>
</td></tr>
<tr><td style="padding:30px 36px 32px;">
<p style="margin:0;font-size:13px;line-height:1.6;color:#94a3b8;">The demo uses sample data. Nothing you do there is sent to anyone. You got this email because someone asked for a Grid demo with this address. If that wasn’t you, you can ignore it.</p>
</td></tr>
</table>
</td></tr></table>
</body></html>`;
  const text = [
    'Your Grid demo is ready',
    '',
    'You’ll be looking around Alex’s workspace. Alex has used Grid for a couple of months: people, past conversations, practice sessions with scores, skills and introductions.',
    '',
    `Open the demo: ${link}`,
    '',
    'Three things to try:',
    ...tries.map(([w, t], i) => `${i + 1}. ${w}: ${t}`),
    '',
    `Want a walkthrough? Talk to our team: ${team}`,
    '',
    'The demo uses sample data. If you didn’t ask for this, you can ignore it.',
  ].join('\n');
  return { subject, html, text };
}

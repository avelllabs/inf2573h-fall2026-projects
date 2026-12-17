// One-tap links from FridgePal emails. Every link is signed (see _shared/email.ts), so it only ever acts
// on the person or address it was sent to.
//   ?u=&l=recap|tips|reminders&s=   unsubscribe from that list (footer link and List-Unsubscribe header)
//   ?u=&l=checkin&s=                "Check in with me in January" (last re-activation email)
//   ?u=&l=founding&s=               "Count me in" (Founding Fridges, VIP recap)
//   ?x=<nonce>&r=<reason>&s=        anonymous "Why did you leave?" answer (account deletion email)
import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { adminClient, checkExitSurvey, checkUnsubscribe, emailSecret } from '../_shared/email.ts';
import { nextJanuary } from '../_shared/comms.ts';
import { EXIT_REASONS } from '../_shared/messages.ts';

const text = (body: string, status = 200) => new Response(body, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
const INVALID = 'This link is not valid.';
const FAILED = 'Something went wrong. Please try again later.';

// One-click unsubscribe (RFC 8058) arrives as a POST to the same URL; treat it like the GET.
Deno.serve(async (req) => {
  if (req.method !== 'GET' && req.method !== 'POST') return text(INVALID, 405);
  const url = new URL(req.url);
  const q = (k: string) => url.searchParams.get(k) ?? '';
  const sig = q('s');
  const admin = adminClient();
  const secret = await emailSecret(admin);

  // Exit survey: anonymous, one answer per deletion email.
  if (q('x')) {
    const nonce = q('x');
    const reason = q('r');
    if (!/^[0-9a-f]{32}$/.test(nonce) || !EXIT_REASONS.some((r) => r.id === reason)) return text(INVALID, 400);
    if (!(await checkExitSurvey(secret, nonce, sig))) return text(INVALID, 400);
    const { error } = await admin.from('exit_feedback').upsert({ nonce, reason }, { onConflict: 'nonce' });
    if (error) return text(FAILED, 500);
    return text('Thank you. That really helps us make FridgePal better.');
  }

  const userId = q('u');
  const action = q('l');
  if (!['recap', 'tips', 'reminders', 'checkin', 'founding'].includes(action) || !/^[0-9a-f-]{36}$/.test(userId)) return text(INVALID, 400);
  if (!(await checkUnsubscribe(secret, userId, action, sig))) return text(INVALID, 400);

  if (action === 'checkin') {
    const due = nextJanuary(new Date());
    const { error } = await admin.from('profiles').update({ checkin_after: due, email_reminders: true }).eq('id', userId);
    if (error) return text(FAILED, 500);
    return text("Done. We'll send one friendly check-in in early January, and nothing before then. 🌱");
  }
  if (action === 'founding') {
    const { error } = await admin.from('profiles').update({ founding_at: new Date().toISOString() }).eq('id', userId);
    if (error) return text(FAILED, 500);
    return text("You're a Founding Fridge. New features will show up in your app first. Thank you! 🌱");
  }

  const patch =
    action === 'recap'
      ? { email_recap: false }
      : action === 'reminders'
        ? { email_reminders: false, checkin_after: null }
        : { email_tips: false, email_tips_consent_at: null };
  const { error } = await admin.from('profiles').update(patch).eq('id', userId);
  if (error) return text(FAILED, 500);
  const what = action === 'recap' ? 'weekly recaps' : action === 'reminders' ? 'reminder emails' : 'tips and news';
  return text(`You're unsubscribed from FridgePal ${what}. You can turn them back on in the app under Settings.`);
});

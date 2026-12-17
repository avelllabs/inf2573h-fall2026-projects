// Sends the one-time welcome email after a user finishes onboarding. The app passes the onboarding
// persona ("Student", "Busy parent", ...) so the welcome speaks to their week; anything else gets the
// general version. Onboarding answers stay on the phone; only this one word is sent, and it isn't stored.
import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { adminClient, json, logComms, preflight, sendEmails } from '../_shared/email.ts';
import { welcome } from '../_shared/messages.ts';

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const admin = adminClient();
  const token = req.headers.get('Authorization')?.replace('Bearer ', '') ?? '';
  const { data: userData } = await admin.auth.getUser(token);
  const user = userData?.user;
  if (!user?.email) return json({ error: 'unauthorized' }, 401);

  const { data: profile } = await admin.from('profiles').select('display_name, welcome_sent_at').eq('id', user.id).maybeSingle();
  if (profile?.welcome_sent_at) return json({ ok: true, skipped: 'already_sent' });

  let persona: string | undefined;
  try {
    const body = await req.json();
    if (typeof body?.persona === 'string' && body.persona.length <= 40) persona = body.persona;
  } catch {
    // No body: older app builds. They get the general welcome.
  }

  const name = profile?.display_name?.split(/[.\s]/)[0] || 'there';
  const email = welcome(name, persona);
  const result = await sendEmails([{ to: user.email, subject: email.subject, html: email.html, text: email.text }]);
  if (!result.ok) return json({ error: result.error }, result.error === 'not_configured' ? 503 : 502);
  await admin.from('profiles').update({ welcome_sent_at: new Date().toISOString() }).eq('id', user.id);
  await logComms(admin, [{ user_id: user.id, channel: 'email', moment: email.moment, key: email.key }]);
  return json({ ok: true });
});

// Waitlist for fridge-pal.com with double opt-in (CASL):
//   POST /waitlist {email, source?, ref?}  → stores the sign-up and emails a confirm link (from news.)
//   GET  /waitlist?confirm=<token>          → marks the address confirmed
import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { adminClient, FROM_NEWS, sendEmails } from '../_shared/email.ts';
import { waitlistConfirm } from '../_shared/messages.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Access-Control-Allow-Headers': 'content-type',
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const text = (body: string, status = 200) => new Response(body, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });

const FUNCTIONS_URL = `${Deno.env.get('SUPABASE_URL')}/functions/v1`;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  const admin = adminClient();

  if (req.method === 'GET') {
    const token = new URL(req.url).searchParams.get('confirm') ?? '';
    if (!/^[0-9a-f]{32}$/.test(token)) return text('This link is not valid.', 400);
    const { data } = await admin
      .from('waitlist')
      .update({ confirmed_at: new Date().toISOString() })
      .eq('token', token)
      .select('email')
      .maybeSingle();
    return data ? text("You're on the FridgePal waitlist! We'll email you when your invite is ready. 🌱") : text('This link is not valid.', 400);
  }
  if (req.method !== 'POST') return reply({ error: 'method_not_allowed' }, 405);

  let body: { email?: string; source?: string; ref?: string };
  try {
    body = await req.json();
  } catch {
    return reply({ error: 'bad_request' }, 400);
  }
  const email = (body.email ?? '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 254) return reply({ error: 'invalid_email' }, 400);
  const source = (body.source ?? 'site').slice(0, 40);
  const ref = (body.ref ?? '').replace(/[^a-z0-9]/g, '').slice(0, 16) || null;

  const { data: existing } = await admin.from('waitlist').select('confirmed_at, created_at, token').eq('email', email).maybeSingle();
  if (existing?.confirmed_at) return reply({ ok: true, status: 'already_confirmed' });
  // Don't resend a confirmation more than once every 10 minutes for the same address.
  if (existing && Date.now() - new Date(existing.created_at).getTime() < 10 * 60 * 1000) return reply({ ok: true, status: 'check_inbox' });

  const { data: row, error } = await admin
    .from('waitlist')
    .upsert({ email, source, referral_code: ref, created_at: new Date().toISOString() }, { onConflict: 'email' })
    .select('token')
    .single();
  if (error || !row) return reply({ error: 'server_error' }, 500);

  const link = `${FUNCTIONS_URL}/waitlist?confirm=${row.token}`;
  const confirm = waitlistConfirm(link);
  const result = await sendEmails([{ from: FROM_NEWS, to: email, subject: confirm.subject, html: confirm.html, text: confirm.text }]);
  if (!result.ok) return reply({ error: 'send_failed' }, 502);
  return reply({ ok: true, status: 'check_inbox' });
});

// Daily lifecycle job (pg_cron, 11 AM Toronto). For every signed-in person with an email address it works
// out their step on the activation ladder (rules.ts) and sends at most ONE email: the nudge for the step
// they're stuck on. Caps and push-first are enforced across channels via comms_log.
//
// Holdout: 1 in 10 people get the same plan logged (held = true) but nothing sent, so the emails' real
// effect on activation and retention can be measured against them.
//
// x-email-secret required. ?dry=1 returns the plan (step and message per person) without sending.
import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { activeHouseholdFor } from '../_shared/household.ts';
import { DAY, inHoldout, type LogRow } from '../_shared/comms.ts';
import { actionUrl, adminClient, countComms, emailSecret, json, logComms, OutgoingEmail, sendEmails, unsubscribeUrl } from '../_shared/email.ts';
import { choose, type Facts, type Person, stepOf } from './rules.ts';

async function factsFor(admin: SupabaseClient, userId: string): Promise<Facts> {
  const today = new Date().toISOString().slice(0, 10);
  const soon = new Date(Date.now() + 2 * DAY).toISOString().slice(0, 10);
  const hh = await activeHouseholdFor(admin, userId);
  const none = { count: 0, data: [] };
  const [firstItemRes, scanRes, rescueRes, cookRes, riskRes, overdueRes, logRes] = await Promise.all([
    hh ? admin.from('items').select('created_at').eq('household_id', hh).order('created_at').limit(1) : none,
    hh ? admin.from('items').select('id', { count: 'exact', head: true }).eq('household_id', hh).in('source', ['receipt', 'photo']) : none,
    admin.from('item_events').select('created_at').eq('user_id', userId).eq('kind', 'used').order('created_at'),
    admin.from('quest_completions').select('id', { count: 'exact', head: true }).eq('user_id', userId).neq('quest_id', 'daily'),
    hh
      ? admin.from('items').select('name, best_by').eq('household_id', hh).eq('status', 'active').gte('best_by', today).lte('best_by', soon).order('best_by').limit(4)
      : none,
    hh ? admin.from('items').select('id', { count: 'exact', head: true }).eq('household_id', hh).eq('status', 'active').lt('best_by', today) : none,
    admin.from('comms_log').select('channel, moment, key, sent_at, held').eq('user_id', userId).gte('sent_at', new Date(Date.now() - 400 * DAY).toISOString()),
  ]);
  const count = (r: unknown) => (r as { count: number | null }).count ?? 0;
  const rows = <T>(r: unknown) => ((r as { data: T[] | null }).data ?? []);
  const rescues = rows<{ created_at: string }>(rescueRes);
  const firstItem = rows<{ created_at: string }>(firstItemRes)[0];
  return {
    firstItemAt: firstItem ? Date.parse(firstItem.created_at) : null,
    scanned: count(scanRes) > 0,
    rescues: rescues.length,
    firstRescueAt: rescues.length ? Date.parse(rescues[0].created_at) : null,
    lastRescueAt: rescues.length ? Date.parse(rescues[rescues.length - 1].created_at) : null,
    cooked: count(cookRes) > 0,
    atRisk: rows<{ name: string; best_by: string }>(riskRes),
    overdue: count(overdueRes),
    log: rows<LogRow>(logRes),
  };
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const admin = adminClient();
  const secret = await emailSecret(admin);
  if (req.headers.get('x-email-secret') !== secret) return json({ error: 'unauthorized' }, 401);
  const dryRun = new URL(req.url).searchParams.get('dry') === '1';
  const now = Date.now();
  // Sunday is recap day; no lifecycle email competes with it.
  if (new Date(now).getUTCDay() === 0 && !dryRun) return json({ ok: true, skipped: 'sunday' });

  // Real accounts only: usability-test profiles are anonymous and have no email address.
  const { data: list } = await admin.auth.admin.listUsers({ perPage: 1000 });
  const emailOf = new Map((list?.users ?? []).filter((u) => !u.is_anonymous && u.email).map((u) => [u.id, u.email!]));

  const { data: profiles } = await admin
    .from('profiles')
    .select('id, display_name, created_at, last_active_at, onboarded_at, checkin_after')
    .eq('email_reminders', true);

  const outgoing: OutgoingEmail[] = [];
  const logRows: { user_id: string; channel: 'email'; moment: string; key: string; held: boolean }[] = [];
  const plan: { user: string; step: string; key: string | null; held: boolean }[] = [];

  for (const row of profiles ?? []) {
    const email = emailOf.get(row.id);
    if (!email) continue;
    const person: Person = {
      id: row.id,
      name: row.display_name?.split(/[.\s]/)[0] || 'there',
      createdAt: Date.parse(row.created_at),
      lastActive: Date.parse(row.last_active_at),
      onboardedAt: row.onboarded_at ? Date.parse(row.onboarded_at) : null,
      checkinAfter: row.checkin_after,
    };
    const facts = await factsFor(admin, row.id);
    const unsub = await unsubscribeUrl(secret, row.id, 'reminders');
    const pick = choose(person, facts, { unsub, checkin: await actionUrl(secret, row.id, 'checkin') }, now);
    const held = inHoldout(row.id);
    plan.push({ user: row.id, step: stepOf(person, facts), key: pick?.key ?? null, held });
    if (!pick) continue;
    if (!held) {
      outgoing.push({ to: email, subject: pick.subject, html: pick.html, text: pick.text, unsubscribe: unsub });
    }
    logRows.push({ user_id: row.id, channel: 'email', moment: pick.moment, key: pick.key, held });
  }

  if (dryRun) return json({ ok: true, dryRun: true, plan });
  if (outgoing.length) {
    const result = await sendEmails(outgoing);
    if (!result.ok) return json({ error: result.error }, 502);
  }
  await logComms(admin, logRows);
  for (const moment of new Set(logRows.map((r) => r.moment))) {
    const rows = logRows.filter((r) => r.moment === moment);
    await countComms('comms_sent', { channel: 'email', moment, count: rows.filter((r) => !r.held).length });
    await countComms('comms_sent', { channel: 'email_held', moment, count: rows.filter((r) => r.held).length });
  }
  return json({ ok: true, sent: outgoing.length, held: logRows.length - outgoing.length });
});

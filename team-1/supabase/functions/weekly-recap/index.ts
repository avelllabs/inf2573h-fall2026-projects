// Weekly recap email: one Paper template, three tiers (rescues in the last 14 days):
//   vip (5+)      stats, what's next, a forwardable share clipping, a one-time Founding Fridges invite
//   engaged (1-4) stats, the three things to use first, a recipe nudge
//   less (0)      one item and one button, no empty stat boxes
// Two ways in:
//  - the Sunday cron job (header x-email-secret) sends to everyone with email_recap on who opened the app
//    in the last 7 days (anyone quieter is in the re-activation track instead: one track at a time);
//  - a signed-in user (Authorization: Bearer <jwt>) gets their own recap right away ("Email me my recap").
import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { activeHouseholdFor } from '../_shared/household.ts';
import { DAY, type LogRow, mayEmail, milestoneCrossed } from '../_shared/comms.ts';
import { actionUrl, adminClient, countComms, emailSecret, json, logComms, OutgoingEmail, preflight, sendEmails, unsubscribeUrl } from '../_shared/email.ts';
import { recap, type Tier, tierFor, SITE } from '../_shared/messages.ts';

interface Recipient {
  id: string;
  email: string;
  name: string;
  referralCode: string;
  founding: boolean;
}

interface Built {
  email: OutgoingEmail;
  key: string;
  tier: Tier;
  extraKeys: string[];
  log: LogRow[];
}

// Returns null for people with nothing in their fridge yet: the activation ladder looks after them.
async function buildRecap(admin: SupabaseClient, secret: string, r: Recipient): Promise<Built | null> {
  const now = Date.now();
  const today = new Date(now).toISOString().slice(0, 10);
  const weekAgo = new Date(now - 7 * DAY).toISOString();
  const twoWeeks = new Date(now - 14 * DAY).toISOString();
  const soon = new Date(now + 3 * DAY).toISOString().slice(0, 10);

  const householdId = await activeHouseholdFor(admin, r.id);
  if (!householdId) return null;
  const { count: everStocked } = await admin.from('items').select('id', { count: 'exact', head: true }).eq('household_id', householdId);
  if (!everStocked) return null;
  const [eventsRes, rescues14Res, totalRes, progressRes, logRes, soonRes] = await Promise.all([
    admin.from('item_events').select('kind, xp').eq('user_id', r.id).gte('created_at', weekAgo),
    admin.from('item_events').select('id', { count: 'exact', head: true }).eq('user_id', r.id).eq('kind', 'used').gte('created_at', twoWeeks),
    admin.from('item_events').select('id', { count: 'exact', head: true }).eq('user_id', r.id).eq('kind', 'used'),
    admin.from('user_progress').select('level, streak_days').eq('user_id', r.id).maybeSingle(),
    admin.from('comms_log').select('channel, moment, key, sent_at').eq('user_id', r.id).gte('sent_at', new Date(now - 30 * DAY).toISOString()),
    householdId
      ? admin.from('items').select('name, best_by').eq('household_id', householdId).eq('status', 'active').gte('best_by', today).lte('best_by', soon).order('best_by').limit(5)
      : Promise.resolve({ data: [] }),
  ]);
  const events = eventsRes.data ?? [];
  const saved = events.filter((e) => e.kind === 'used').length;
  const tier = tierFor(rescues14Res.count ?? 0);
  const log = (logRes.data ?? []) as LogRow[];
  const offerFounding = tier === 'vip' && !r.founding && !log.some((l) => l.key === 'founding_offer');

  const unsub = await unsubscribeUrl(secret, r.id, 'recap');
  const email = recap(
    tier,
    {
      name: r.name,
      weekOf: new Date(now).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', timeZone: 'America/Toronto' }),
      today,
      saved,
      tossed: events.filter((e) => e.kind === 'tossed').length,
      level: progressRes.data?.level ?? 1,
      xp: events.reduce((n, e) => n + (e.xp ?? 0), 0),
      streak: progressRes.data?.streak_days ?? 0,
      soon: soonRes.data ?? [],
      milestone: milestoneCrossed(totalRes.count ?? 0, saved),
      foundingHref: offerFounding ? await actionUrl(secret, r.id, 'founding') : undefined,
      shareHref: `${SITE}/?ref=${r.referralCode}`,
    },
    unsub
  );
  return {
    email: { to: r.email, subject: email.subject, html: email.html, text: email.text, unsubscribe: unsub },
    key: email.key,
    tier,
    extraKeys: offerFounding ? ['founding_offer'] : [],
    log,
  };
}

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const admin = adminClient();
  const secret = await emailSecret(admin);
  const recipients: Recipient[] = [];
  const scheduled = req.headers.get('x-email-secret') === secret;
  const dryRun = scheduled && new URL(req.url).searchParams.get('dry') === '1';
  const first = (n: string | null) => n?.split(/[.\s]/)[0] || 'there';

  if (scheduled) {
    const since = new Date(Date.now() - 7 * DAY).toISOString();
    const { data: profiles } = await admin
      .from('profiles')
      .select('id, display_name, referral_code, founding_at')
      .eq('email_recap', true)
      .not('onboarded_at', 'is', null)
      .gte('last_active_at', since);
    const { data: list } = await admin.auth.admin.listUsers({ perPage: 1000 });
    const emailOf = new Map((list?.users ?? []).map((u) => [u.id, u.email]));
    for (const p of profiles ?? []) {
      const email = emailOf.get(p.id);
      if (email) recipients.push({ id: p.id, email, name: first(p.display_name), referralCode: p.referral_code, founding: !!p.founding_at });
    }
  } else {
    const token = req.headers.get('Authorization')?.replace('Bearer ', '') ?? '';
    const { data } = await admin.auth.getUser(token);
    const user = data?.user;
    if (!user?.email) return json({ error: 'unauthorized' }, 401);
    const { data: p } = await admin.from('profiles').select('display_name, referral_code, founding_at').eq('id', user.id).maybeSingle();
    recipients.push({ id: user.id, email: user.email, name: first(p?.display_name ?? null), referralCode: p?.referral_code ?? '', founding: !!p?.founding_at });
  }

  const maybe = await Promise.all(recipients.map(async (r) => ({ r, b: await buildRecap(admin, secret, r) })));
  const ready = maybe.filter((m): m is { r: Recipient; b: Built } => m.b !== null);
  if (!scheduled && !ready.length) return json({ ok: true, sent: 0, skipped: 'empty_fridge' });
  const built = ready.map((m) => m.b);
  recipients.splice(0, recipients.length, ...ready.map((m) => m.r));
  // Asked-for recaps always go; scheduled ones respect the cross-channel caps.
  const now = Date.now();
  const allowed = scheduled ? built.filter((b) => mayEmail(b.log, 'recap', b.key, now).ok) : built;
  if (dryRun) return json({ ok: true, dryRun: true, plan: built.map((b, i) => ({ user: recipients[i].id, tier: b.tier, send: allowed.includes(b) })) });

  const result = await sendEmails(allowed.map((b) => b.email));
  if (!result.ok) return json({ error: result.error }, result.error === 'not_configured' ? 503 : 502);
  if (scheduled) {
    const rows = allowed.flatMap((b) => {
      const user_id = recipients[built.indexOf(b)].id;
      return [
        { user_id, channel: 'email' as const, moment: 'recap', key: b.key, tier: b.tier },
        ...b.extraKeys.map((key) => ({ user_id, channel: 'email' as const, moment: 'recap', key, tier: b.tier })),
      ];
    });
    await logComms(admin, rows);
    for (const tier of ['vip', 'engaged', 'less'] as const) {
      await countComms('comms_sent', { channel: 'email', moment: 'recap', tier, count: allowed.filter((b) => b.tier === tier).length });
    }
  }
  return json({ ok: true, sent: allowed.length });
});

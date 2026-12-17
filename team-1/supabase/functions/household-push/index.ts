// Daily housemate push (pg_cron, 6 PM Toronto): "Sam stocked the fridge: milk, eggs and 4 more."
// Server push is the only channel that knows what other people did, so this moment lives here.
// Goes only to devices registered for Smart Reminders (the person said yes to notifications),
// at most once a day per person, and is written to comms_log so email can see it.
// Requires x-email-secret. ?dry=1 plans without sending.
import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { DAY } from '../_shared/comms.ts';
import { adminClient, countComms, emailSecret, json, logComms } from '../_shared/email.ts';
import { planHouseholdPushes } from './plan.ts';

const EXPO_SEND = 'https://exp.host/--/api/v2/push/send';

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const admin = adminClient();
  if (req.headers.get('x-email-secret') !== (await emailSecret(admin))) return json({ error: 'unauthorized' }, 401);
  const dryRun = new URL(req.url).searchParams.get('dry') === '1';
  const today = new Date().toISOString().slice(0, 10);
  const key = `household:${today}`;

  const { data: added } = await admin
    .from('items')
    .select('household_id, added_by, name')
    .gte('created_at', new Date(Date.now() - DAY).toISOString())
    .not('added_by', 'is', null);
  const households = [...new Set((added ?? []).map((a) => a.household_id))];
  if (!households.length) return json({ ok: true, sent: 0 });

  const { data: members } = await admin.from('household_members').select('household_id, user_id').in('household_id', households);
  const shared = new Set(
    households.filter((h) => (members ?? []).filter((m) => m.household_id === h).length > 1)
  );
  const people = [...new Set((members ?? []).map((m) => m.user_id))];
  const [{ data: profiles }, { data: devices }, { data: already }] = await Promise.all([
    admin.from('profiles').select('id, display_name').in('id', people),
    admin.from('smart_reminder_devices').select('user_id, expo_push_token').in('user_id', people),
    admin.from('comms_log').select('user_id').eq('key', key).in('user_id', people),
  ]);
  const names = new Map((profiles ?? []).map((p) => [p.id, p.display_name?.split(/[.\s]/)[0] || 'A housemate']));
  const done = new Set((already ?? []).map((r) => r.user_id));

  const plan = planHouseholdPushes(
    (added ?? []).filter((a) => shared.has(a.household_id)) as { household_id: string; added_by: string; name: string }[],
    (members ?? []).filter((m) => shared.has(m.household_id) && !done.has(m.user_id)),
    names
  );
  const messages = plan.flatMap((p) =>
    (devices ?? [])
      .filter((d) => d.user_id === p.user_id)
      .map((d) => ({
        to: d.expo_push_token,
        title: p.title,
        body: p.body,
        sound: 'default',
        data: { kind: 'nudge', nudge: 'household', route: '/', remote: '1' },
      }))
  );
  if (dryRun) return json({ ok: true, dryRun: true, people: plan.length, devices: messages.length });

  const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'application/json' };
  const token = Deno.env.get('EXPO_ACCESS_TOKEN');
  if (token) headers.Authorization = `Bearer ${token}`;
  for (let i = 0; i < messages.length; i += 100) {
    const res = await fetch(EXPO_SEND, { method: 'POST', headers, body: JSON.stringify(messages.slice(i, i + 100)), signal: AbortSignal.timeout(8000) });
    if (!res.ok) {
      console.error('expo push error', res.status, await res.text());
      return json({ error: 'send_failed' }, 502);
    }
  }
  const reached = plan.filter((p) => messages.some((m) => (devices ?? []).some((d) => d.user_id === p.user_id && d.expo_push_token === m.to)));
  await logComms(admin, reached.map((p) => ({ user_id: p.user_id, channel: 'push', moment: 'household', key })));
  await countComms('comms_sent', { channel: 'push', moment: 'household', count: reached.length });
  return json({ ok: true, sent: messages.length });
});

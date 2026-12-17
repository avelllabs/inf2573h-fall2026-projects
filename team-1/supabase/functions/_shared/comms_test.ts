import { assertEquals, assertStringIncludes } from 'jsr:@std/assert@1';
import { DAY, inHoldout, mayEmail, milestoneCrossed, nextJanuary, type LogRow } from './comms.ts';
import { accountDeleted, appLink, recap, tierFor, welcome, whenLabel, type RecapData } from './messages.ts';
import { choose, type Facts, type Person, stepOf } from '../lifecycle/rules.ts';
import { planHouseholdPushes } from '../household-push/plan.ts';

const NOW = Date.parse('2026-11-18T15:00:00Z'); // a Wednesday
const ago = (days: number) => new Date(NOW - days * DAY).toISOString();
const row = (channel: 'email' | 'push', moment: string, key: string, days: number): LogRow => ({ channel, moment, key, sent_at: ago(days) });

Deno.test('caps: never repeat, push goes first, 3-day gap, 2 a week, transactional exempt', () => {
  assertEquals(mayEmail([row('email', 'activation', 'act_scan', 30)], 'activation', 'act_scan', NOW), { ok: false, reason: 'repeat' });
  assertEquals(mayEmail([row('push', 'reactivation', 'p1', 1)], 'reactivation', 're7:x', NOW), { ok: false, reason: 'push_first' });
  assertEquals(mayEmail([row('push', 'reactivation', 'p1', 3)], 'reactivation', 're7:x', NOW).ok, true);
  assertEquals(mayEmail([row('email', 'recap', 'recap:a', 2)], 'activation', 'act_scan', NOW), { ok: false, reason: 'too_soon' });
  assertEquals(mayEmail([row('email', 'activation', 'a', 2)], 'recap', 'recap:b', NOW).ok, true); // recap only answers to the weekly cap
  assertEquals(
    mayEmail([row('email', 'activation', 'a', 6), row('email', 'recap', 'b', 4)], 'recap', 'recap:c', NOW),
    { ok: false, reason: 'weekly_cap' }
  );
  assertEquals(mayEmail([row('email', 'activation', 'a', 1), row('email', 'recap', 'b', 1)], 'transactional', 'welcome', NOW).ok, true);
  assertEquals(mayEmail([row('email', 'transactional', 'welcome', 1)], 'activation', 'act_scan', NOW).ok, true); // welcome doesn't count
});

Deno.test('tiers, milestones, January', () => {
  assertEquals([tierFor(0), tierFor(1), tierFor(4), tierFor(5)], ['less', 'engaged', 'engaged', 'vip']);
  assertEquals(milestoneCrossed(12, 4), 10);
  assertEquals(milestoneCrossed(12, 1), undefined);
  assertEquals(milestoneCrossed(26, 20), 25); // crossed 10 and 25 in one week: celebrate the bigger one
  assertEquals(nextJanuary(new Date('2026-11-18')), '2027-01-05');
  assertEquals(nextJanuary(new Date('2027-01-02')), '2027-01-05');
});

Deno.test('labels and links', () => {
  assertEquals(whenLabel('2026-11-18', '2026-11-18'), 'today');
  assertEquals(whenLabel('2026-11-19', '2026-11-18'), 'tomorrow');
  assertEquals(whenLabel('2026-11-21', '2026-11-18'), 'in 3 days');
  assertEquals(whenLabel('2026-11-16', '2026-11-18'), '2 days ago');
  assertEquals(appLink('act_scan', 'scan'), 'fridgepal://scan?src=email&m=act_scan');
  assertEquals(appLink('x', '?tab=recipes'), 'fridgepal://?tab=recipes&src=email&m=x');
});

const person = (over: Partial<Person> = {}): Person => ({
  id: 'u', name: 'Maya', createdAt: NOW - 30 * DAY, lastActive: NOW, onboardedAt: NOW - 30 * DAY, checkinAfter: null, ...over,
});
const facts = (over: Partial<Facts> = {}): Facts => ({
  firstItemAt: null, scanned: false, rescues: 0, firstRescueAt: null, lastRescueAt: null, cooked: false, atRisk: [], overdue: 0, log: [], ...over,
});
const links = { unsub: 'U', checkin: 'C' };
const key = (p: Person, f: Facts, at = NOW) => choose(p, f, links, at)?.key ?? null;

Deno.test('ladder: every person is on exactly one step', () => {
  assertEquals(stepOf(person({ onboardedAt: null }), facts()), 'signed_in');
  assertEquals(stepOf(person(), facts()), 'setup');
  assertEquals(stepOf(person(), facts({ firstItemAt: NOW })), 'stocked');
  assertEquals(stepOf(person(), facts({ firstItemAt: NOW, rescues: 2 })), 'started');
  assertEquals(stepOf(person(), facts({ firstItemAt: NOW, rescues: 3 })), 'activated');
});

Deno.test('step 0: signed in but never onboarded gets two nudges, then nothing', () => {
  const p = (days: number) => person({ onboardedAt: null, createdAt: NOW - days * DAY, lastActive: NOW - days * DAY });
  assertEquals(key(p(0.5), facts()), null);
  assertEquals(key(p(1.5), facts()), 'onb_1');
  assertEquals(key(p(5), facts({ log: [row('email', 'onboarding', 'onb_1', 3.5)] })), 'onb_2');
  assertEquals(key(p(20), facts({ log: [row('email', 'onboarding', 'onb_1', 18), row('email', 'onboarding', 'onb_2', 15)] })), null);
});

Deno.test('step 1 and 2: timed from when they reached the step, not from sign-up', () => {
  const onboarded = (days: number) => person({ onboardedAt: NOW - days * DAY });
  assertEquals(key(onboarded(1), facts()), null); // the phone nudges first
  assertEquals(key(onboarded(2.5), facts()), 'act_scan');
  assertEquals(key(onboarded(6), facts({ log: [row('email', 'activation', 'act_scan', 3.5)] })), 'act_three');
  // Food went in yesterday: too soon. Two days later: the first-rescue nudge.
  assertEquals(key(person(), facts({ firstItemAt: NOW - 1 * DAY })), null);
  assertEquals(key(person(), facts({ firstItemAt: NOW - 2.5 * DAY, atRisk: [{ name: 'Spinach', best_by: '2026-11-18' }] })), 'act_first_rescue');
});

Deno.test('step 3: the second and third rescue, three days after the last one', () => {
  const started = (n: number, lastDays: number) =>
    facts({ firstItemAt: NOW - 10 * DAY, rescues: n, firstRescueAt: NOW - 4 * DAY, lastRescueAt: NOW - lastDays * DAY, cooked: true });
  assertEquals(key(person(), started(1, 1)), null);
  assertEquals(key(person(), started(1, 3.5)), 'act_next_1');
  assertEquals(key(person(), started(2, 3.5)), 'act_next_2');
  assertStringIncludes(choose(person(), started(2, 3.5), links, NOW)!.html, 'One to go!');
  assertEquals(key(person(), started(3, 3.5)), null); // activated: the recap takes over
});

Deno.test('dormant: 7 → 14 → 30 for anyone who stocked a fridge, then silence unless they asked for January', () => {
  const idle = (d: number) => person({ createdAt: NOW - 90 * DAY, lastActive: NOW - d * DAY });
  const lapseOf = (d: number) => new Date(NOW - d * DAY).toISOString().slice(0, 10);
  const stocked = (log: LogRow[] = []) => facts({ firstItemAt: NOW - 80 * DAY, rescues: 4, log });
  assertEquals(key(idle(8), stocked()), `re7:${lapseOf(8)}`);
  assertEquals(key(idle(15), stocked([row('email', 'reactivation', `re7:${lapseOf(15)}`, 8)])), `re14:${lapseOf(15)}`);
  const re30 = choose(idle(31), stocked([row('email', 'reactivation', `re7:${lapseOf(31)}`, 24), row('email', 'reactivation', `re14:${lapseOf(31)}`, 17)]), links, NOW);
  assertEquals(re30?.key, `re30:${lapseOf(31)}`);
  assertStringIncludes(re30!.html, 'Stop for good');
  const quiet = stocked(['re7', 're14', 're30'].map((k, i) => row('email', 'reactivation', `${k}:${lapseOf(60)}`, 50 - i * 7)));
  assertEquals(key(idle(60), quiet), null);
  assertEquals(key({ ...idle(60), checkinAfter: '2026-11-18' }, quiet), 'checkin:2026-11-18');
  // An empty fridge that went quiet isn't "dormant": its own setup nudges already ran their course.
  assertEquals(key(idle(40), facts()), null);
});

Deno.test('a push for the same moment holds the email back', () => {
  const p = person({ createdAt: NOW - 90 * DAY, lastActive: NOW - 8 * DAY });
  assertEquals(key(p, facts({ firstItemAt: NOW - 80 * DAY, rescues: 4, log: [row('push', 'reactivation', 'push:x', 1)] })), null);
});

Deno.test('holdout is stable and about 1 in 10', () => {
  const ids = Array.from({ length: 256 }, (_, i) => `00000000-0000-0000-0000-0000000000${i.toString(16).padStart(2, '0')}`);
  const share = ids.filter(inHoldout).length / ids.length;
  assertEquals(share > 0.08 && share < 0.12, true);
  assertEquals(inHoldout('11111111-1111-1111-1111-1111111111a0'), inHoldout('11111111-1111-1111-1111-1111111111a0'));
});

const data: RecapData = {
  name: 'Maya', weekOf: 'Nov 15', today: '2026-11-18', saved: 6, tossed: 1, level: 4, xp: 120, streak: 9,
  soon: [{ name: 'Spinach', best_by: '2026-11-18' }, { name: 'Greek yogurt', best_by: '2026-11-20' }],
  milestone: 25, foundingHref: 'F', shareHref: 'S',
};

Deno.test('recap tiers show different things, and quiet weeks never show zeros', () => {
  const vip = recap('vip', data, 'U');
  assertStringIncludes(vip.html, 'Founding Fridges');
  assertStringIncludes(vip.html, 'Forward your week');
  assertStringIncludes(vip.html, 'We passed <b>25 rescues</b>');
  assertStringIncludes(vip.html, 'hero-party.png');
  assertStringIncludes(vip.html, 'Fridge forecast');
  const engaged = recap('engaged', { ...data, saved: 2 }, 'U');
  assertStringIncludes(engaged.html, 'food-spinach.png');
  assertEquals(engaged.html.includes('Founding Fridges'), false);
  const less = recap('less', { ...data, saved: 0 }, 'U');
  assertEquals(less.subject, 'Just one thing this week: Spinach');
  assertEquals(less.html.includes('Streak'), false);
  assertStringIncludes(less.html, 'Today!');
  for (const e of [vip, engaged, less]) assertEquals(/\$\d/.test(e.html + e.text), false); // never money
});

Deno.test('welcome speaks to the persona; deletion email is quiet and escapes nothing unsafe', () => {
  assertStringIncludes(welcome('Maya', 'Student').html, 'Small fridge, tight budget');
  assertStringIncludes(welcome('Sam', 'Busy parent').html, 'full schedule');
  assertStringIncludes(welcome('<b>x</b>').html, '&lt;b&gt;x&lt;/b&gt;');
  const bye = accountDeleted((r) => `https://x/?r=${r}`);
  assertStringIncludes(bye.html, 'https://x/?r=noise');
  assertEquals(bye.html.includes('#D9261C;">Account'), false);
});

Deno.test('household push: only food someone else added, only shared fridges', () => {
  const plan = planHouseholdPushes(
    [
      { household_id: 'h', added_by: 'sam', name: 'Milk' },
      { household_id: 'h', added_by: 'sam', name: 'Eggs' },
      { household_id: 'h', added_by: 'maya', name: 'Basil' },
      ...['A', 'B', 'C'].map((n) => ({ household_id: 'h', added_by: 'sam', name: n })),
    ],
    [{ household_id: 'h', user_id: 'maya' }, { household_id: 'h', user_id: 'sam' }],
    new Map([['sam', 'Sam'], ['maya', 'Maya']])
  );
  assertEquals(plan, [
    { user_id: 'maya', title: 'Sam stocked the fridge', body: '5 new: Milk, Eggs, A and 2 more. Check what to use first.' },
    { user_id: 'sam', title: 'Maya stocked the fridge', body: '1 new: Basil. Check what to use first.' },
  ]);
});

import { expect, test } from 'bun:test';

const { planNudges, inReminderWindow, itemAlertKey, MAX_PER_DAY } = await import('../src/lib/nudgePlan.ts');

// Local dates only, so these read like a calendar.
const t = (y, m, d, h = 9, min = 0) => new Date(y, m - 1, d, h, min);
const iso = (y, m, d) => t(y, m, d, 12).toISOString();
const item = (id, name, category, added, bestBy) => ({ id, name, category, addedDate: added, expiryDate: bestBy });
const base = (over = {}) => ({
  now: t(2026, 10, 5, 9),
  enabled: true, hour: 17, minute: 0,
  groups: { food: true, grocery: true, updates: true },
  serverHandlesFood: false,
  householdId: 'h1', items: [], usedDates: [], addedDates: [],
  progress: null, memberCount: 2,
  firstSeenAt: iso(2026, 9, 1), lastOpenedAt: t(2026, 10, 5, 9).toISOString(),
  delivered: {},
  ...over,
});
const food = (plan) => plan.filter((n) => n.type === 'food');

test('same 20% window as the server: 10 days allows 2 left, 5 allows 1, short spans only on the day', () => {
  const ten = item('a', 'Milk', 'dairy', iso(2026, 10, 1), iso(2026, 10, 11));
  expect(inReminderWindow(ten, t(2026, 10, 8))).toBe(false);
  expect(inReminderWindow(ten, t(2026, 10, 9))).toBe(true);
  const short = item('b', 'Basil', 'produce', iso(2026, 10, 1), iso(2026, 10, 4));
  expect(inReminderWindow(short, t(2026, 10, 3))).toBe(false);
  expect(inReminderWindow(short, t(2026, 10, 4))).toBe(true);
  expect(inReminderWindow(ten, t(2026, 10, 12))).toBe(false); // expired never qualifies
});

test('an item alerts once, at the chosen time, on the day it enters its window', () => {
  const milk = item('a', 'Milk', 'dairy', iso(2026, 10, 1), iso(2026, 10, 11));
  const [n] = food(planNudges(base({ items: [milk] })));
  expect(n.fireAt).toEqual(t(2026, 10, 9, 17, 0));
  expect(n.title).toBe('Use your milk soon');
  expect(n.body).toBe('Good for ~2 days.');
  expect(n.spec.kind).toBe('use_one'); // the in-app banner draws this
  expect(n.data).toMatchObject({ kind: 'smart-reminder', itemId: 'a', householdId: 'h1', expiryDate: '2026-10-11' });
  expect(food(planNudges(base({ items: [milk], delivered: { [itemAlertKey(milk)]: 'x' } })))).toEqual([]);
});

test('after today’s chosen time, food already in its window waits until tomorrow', () => {
  const milk = item('a', 'Milk', 'dairy', iso(2026, 9, 25), iso(2026, 10, 6));
  const [n] = food(planNudges(base({ now: t(2026, 10, 5, 18), items: [milk] })));
  expect(n.fireAt).toEqual(t(2026, 10, 6, 17, 0));
});

test('several items on one day become one nudge', () => {
  const items = ['Milk', 'Bread', 'Eggs', 'Ham'].map((name, i) => item(String(i), name, 'other', iso(2026, 10, 1), iso(2026, 10, 11)));
  const plan = food(planNudges(base({ items })));
  expect(plan).toHaveLength(1);
  expect(plan[0].title).toBe('4 things to use soon');
  expect(plan[0].body).toBe('Bread, eggs, ham +1.');
  expect(plan[0].covers).toHaveLength(4);
});

test('a complete recipe match is suggested, like the server', () => {
  const items = [
    item('s', 'Spinach', 'produce', iso(2026, 10, 1), iso(2026, 10, 11)),
    item('c', 'Cheddar', 'cheese', iso(2026, 9, 1), iso(2026, 12, 1)),
    item('m', 'Milk', 'dairy', iso(2026, 10, 1), iso(2026, 10, 11)),
  ];
  const [n] = food(planNudges(base({ items })));
  expect(n.title).toBe('Tonight: green pasta');
  expect(n.body).toBe('Milk, spinach, cheddar. You have it all.'); // the reminded item first
  expect(n.spec.kind).toBe('dinner');
  expect(n.data.recipeId).toBe('green-pasta');
});

test('when the server pushes food reminders, the phone only adds the other nudges', () => {
  const milk = item('a', 'Milk', 'dairy', iso(2026, 10, 1), iso(2026, 10, 11));
  const progress = { xp: 60, level: 2, streakDays: 3, streakFreezes: 0, lastRescueDate: '2026-10-05' };
  const plan = planNudges(base({ items: [milk], serverHandlesFood: true, progress }));
  expect(food(plan)).toEqual([]);
  expect(plan.some((n) => n.type === 'streak')).toBe(true);
});

test('no consent, no nudges', () => {
  const milk = item('a', 'Milk', 'dairy', iso(2026, 10, 1), iso(2026, 10, 11));
  expect(planNudges(base({ enabled: false, items: [milk] }))).toEqual([]);
});

test('the streak warning lands on the evening it would break, a day later with a freeze', () => {
  const p = { xp: 10, level: 1, streakDays: 4, streakFreezes: 0, lastRescueDate: '2026-10-05' };
  const [s] = planNudges(base({ progress: p })).filter((n) => n.type === 'streak');
  expect(s.fireAt).toEqual(t(2026, 10, 6, 19, 30));
  expect(s.title).toBe('Your 4-day streak ends tonight');
  const [frozen] = planNudges(base({ progress: { ...p, streakFreezes: 1 } })).filter((n) => n.type === 'streak');
  expect(frozen.fireAt).toEqual(t(2026, 10, 7, 19, 30));
});

test('win-back nudges count from the last time the app was opened', () => {
  const plan = planNudges(base({ items: [item('a', 'Milk', 'dairy', iso(2026, 10, 1), iso(2026, 11, 30))] }));
  const winback = plan.filter((n) => n.type === 'winback').map((n) => n.fireAt);
  expect(winback).toEqual([t(2026, 10, 8, 17, 0), t(2026, 10, 12, 17, 0), t(2026, 10, 19, 17, 0)]);
});

test('a new, empty fridge gets activation nudges and first-week tips', () => {
  const plan = planNudges(base({ firstSeenAt: t(2026, 10, 5, 8).toISOString(), memberCount: 1 }));
  expect(plan.filter((n) => n.type === 'activation').map((n) => n.data.route)).toEqual(['/add', '/add']);
  expect(plan.filter((n) => n.type === 'tip')).toHaveLength(3);
});

test('never more than the daily cap, and never two at the same minute', () => {
  const items = Array.from({ length: 3 }, (_, i) => item(String(i), `Item ${i}`, 'other', iso(2026, 10, 1), iso(2026, 10, 7)));
  const plan = planNudges(base({
    items, firstSeenAt: t(2026, 10, 4, 8).toISOString(), memberCount: 1,
    progress: { xp: 140, level: 2, streakDays: 2, streakFreezes: 0, lastRescueDate: '2026-10-05' },
    usedDates: Array.from({ length: 10 }, () => t(2026, 10, 5, 8).toISOString()),
  }));
  const perDay = {};
  for (const n of plan) perDay[n.fireAt.toDateString()] = (perDay[n.fireAt.toDateString()] ?? 0) + 1;
  expect(Math.max(...Object.values(perDay))).toBeLessThanOrEqual(MAX_PER_DAY);
  const times = plan.map((n) => n.fireAt.getTime());
  expect(new Set(times).size).toBe(times.length);
});

const lastday = (plan) => plan.filter((n) => n.type === 'lastday');
const checkin = (plan) => plan.filter((n) => n.type === 'checkin');

test('the evening of the last day gets its own short nudge', () => {
  const milk = item('a', 'Milk', 'dairy', iso(2026, 10, 1), iso(2026, 10, 11));
  const [n] = lastday(planNudges(base({ items: [milk] })));
  expect(n.fireAt).toEqual(t(2026, 10, 11, 18, 0));
  expect(n.title).toBe('Last day: milk');
  expect(n.body).toBe('Good until tonight.');
  expect(n.data).toMatchObject({ kind: 'nudge', nudge: 'lastday', nudgeKind: 'last_day', route: '/' });
});

test('no last-day nudge when the food reminder already lands on that day', () => {
  const basil = item('b', 'Basil', 'produce', iso(2026, 10, 1), iso(2026, 10, 4));
  const plan = planNudges(base({ now: t(2026, 10, 3, 9), items: [basil] }));
  expect(food(plan)).toHaveLength(1);
  expect(lastday(plan)).toEqual([]);
});

test('the morning after the date asks how it went, once, for food still in the fridge', () => {
  const milk = item('a', 'Milk', 'dairy', iso(2026, 9, 25), iso(2026, 10, 4));
  const [n] = checkin(planNudges(base({ now: t(2026, 10, 5, 8), items: [milk] })));
  expect(n.fireAt).toEqual(t(2026, 10, 5, 9, 0));
  expect(n.title).toBe("How's the milk?");
  expect(n.body).toBe('Passed its date yesterday.');
  expect(n.spec.actions.map((a) => a.id)).toEqual(['used', 'tossed', 'still_good']);
  expect(checkin(planNudges(base({ now: t(2026, 10, 5, 8), items: [milk], delivered: { 'checkin:a:2026-10-04': 'x' } })))).toEqual([]);
});

test('check-ins are planned ahead, skip food that passed its date long ago, and join up when there are several', () => {
  const soon = item('a', 'Milk', 'dairy', iso(2026, 10, 1), iso(2026, 10, 11));
  expect(checkin(planNudges(base({ items: [soon] }))).map((n) => n.fireAt)).toEqual([t(2026, 10, 12, 9, 0)]);
  const old = item('o', 'Ham', 'meat', iso(2026, 9, 1), iso(2026, 9, 30));
  expect(checkin(planNudges(base({ now: t(2026, 10, 5, 8), items: [old] })))).toEqual([]);
  const two = [item('a', 'Milk', 'dairy', iso(2026, 9, 20), iso(2026, 10, 4)), item('b', 'Grapes', 'produce', iso(2026, 9, 20), iso(2026, 10, 3))];
  const [n] = checkin(planNudges(base({ now: t(2026, 10, 5, 8), items: two })));
  expect(n.title).toBe('2 things past their date');
  expect(n.body).toBe('Grapes and milk.'); // the longest-past first
  expect(n.covers).toHaveLength(2);
});

test('last-day and check-in follow the food switch, and still run when the server sends the food reminder', () => {
  const milk = item('a', 'Milk', 'dairy', iso(2026, 9, 25), iso(2026, 10, 4));
  const off = planNudges(base({ now: t(2026, 10, 5, 8), items: [milk], groups: { food: false, grocery: true, updates: true } }));
  expect(checkin(off)).toEqual([]);
  expect(checkin(planNudges(base({ now: t(2026, 10, 5, 8), items: [milk], serverHandlesFood: true })))).toHaveLength(1);
});

test('the usual grocery day nudge asks to scan the receipt', () => {
  const dates = ['2026-09-14', '2026-09-21', '2026-09-28'].map((d) => `${d}T12:00:00`); // three Mondays
  const [n] = planNudges(base({ now: t(2026, 10, 3, 9), addedDates: dates, groups: { food: false, grocery: true, updates: false } })).filter((x) => x.type === 'restock');
  expect(n.title).toBe('Back from the store?');
  expect(n.body).toBe('Scan your receipt.');
});

test('email owns the weekly look back and win-back after day 3 when those emails are on', () => {
  const on = planNudges(base({ items: [item('a', 'Milk', 'dairy', iso(2026, 10, 1), iso(2026, 10, 20))], emailRecap: true, emailReminders: true }));
  expect(on.filter((n) => n.type === 'weekly')).toEqual([]);
  expect(on.filter((n) => n.type === 'winback').map((n) => n.key)).toEqual(['winback:3']);
  const off = planNudges(base({ items: [item('a', 'Milk', 'dairy', iso(2026, 10, 1), iso(2026, 10, 20))] }));
  expect(off.filter((n) => n.type === 'weekly').length).toBe(1);
  expect(off.filter((n) => n.type === 'winback').length).toBe(3);
});

test('each notification switch only lets its own nudges through', () => {
  const dates = ['2026-09-14', '2026-09-21', '2026-09-28'].map((d) => `${d}T12:00:00`);
  const milk = item('a', 'Milk', 'dairy', iso(2026, 9, 25), iso(2026, 10, 4));
  const input = { now: t(2026, 10, 3, 9), addedDates: dates, items: [milk], progress: { xp: 90, level: 1, streakDays: 4, streakFreezes: 0, lastRescueDate: iso(2026, 10, 2) } };
  const types = (groups) => new Set(planNudges(base({ ...input, groups })).map((n) => n.type));
  const groceryOnly = types({ food: false, grocery: true, updates: false });
  expect([...groceryOnly].every((x) => x === 'restock' || x === 'activation')).toBe(true);
  expect(groceryOnly.has('restock')).toBe(true);
  const updatesOnly = types({ food: false, grocery: false, updates: true });
  expect(updatesOnly.has('restock') || updatesOnly.has('food') || updatesOnly.has('checkin')).toBe(false);
  expect(planNudges(base({ ...input, groups: { food: false, grocery: false, updates: false } }))).toEqual([]);
});

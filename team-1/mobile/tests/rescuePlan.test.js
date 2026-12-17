import { expect, test } from 'bun:test';

const { rescueCandidates, reconcile, shouldStart, nextMidnight, isFinished, rescueArt, retheme, RESCUE_MAX_ITEMS } = await import('../src/lib/rescuePlan.ts');

const t = (y, m, d, h = 9, min = 0) => new Date(y, m - 1, d, h, min);
const iso = (y, m, d) => t(y, m, d, 12).toISOString();
const item = (id, name, bestBy, category = 'produce') => ({ id, name, category, quantity: '1', addedDate: iso(2026, 10, 1), expiryDate: bestBy });
const sprite = (_category, name) => `lib_${name.toLowerCase()}`;
const now = t(2026, 10, 5, 18);

test('picks food best by today or tomorrow, most urgent first, at most three', () => {
  const items = [
    item('a', 'Milk', iso(2026, 10, 6)),
    item('b', 'Berries', iso(2026, 10, 5)),
    item('c', 'Bread', iso(2026, 10, 9)),
    item('d', 'Yogurt', iso(2026, 10, 4)),
    item('e', 'Spinach', iso(2026, 10, 6)),
    item('f', 'Kale', iso(2026, 10, 6)),
  ];
  const picked = rescueCandidates(items, now, sprite);
  expect(picked.map((i) => i.name)).toEqual(['Berries', 'Kale', 'Milk']);
  expect(picked.length).toBe(RESCUE_MAX_ITEMS);
  expect(picked[0]).toMatchObject({ sprite: 'lib_berries', xp: 20, daysLeft: 0, status: 'pending' });
  expect(picked[1].xp).toBe(15);
});

test('starts once a day, only after the reminder time and only with food due', () => {
  const base = { now, hour: 17, minute: 0, startedOn: null, candidates: 2 };
  expect(shouldStart(base)).toBe(true);
  expect(shouldStart({ ...base, now: t(2026, 10, 5, 16, 59) })).toBe(false);
  expect(shouldStart({ ...base, startedOn: '2026-10-05' })).toBe(false);
  expect(shouldStart({ ...base, startedOn: '2026-10-04' })).toBe(true);
  expect(shouldStart({ ...base, candidates: 0 })).toBe(false);
});

test('ends at local midnight', () => {
  expect(new Date(nextMidnight(now)).getTime()).toBe(t(2026, 10, 6, 0).getTime());
});

test('food handled in the app is marked used or tossed from the log', () => {
  const state = {
    items: [
      { id: 'a', name: 'Berries', sprite: 'x', xp: 20, daysLeft: 0, status: 'pending' },
      { id: 'b', name: 'Milk', sprite: 'x', xp: 15, daysLeft: 1, status: 'pending' },
      { id: 'c', name: 'Kale', sprite: 'x', xp: 15, daysLeft: 1, status: 'pending' },
    ],
    endsAt: nextMidnight(now),
    streak: 3,
  };
  const fridge = [item('c', 'Kale', iso(2026, 10, 6))];
  const log = [
    { name: 'Milk', outcome: 'tossed', decidedDate: t(2026, 10, 5, 18, 30).toISOString() },
    { name: 'Berries', outcome: 'used', decidedDate: t(2026, 10, 5, 18, 10).toISOString() },
  ];
  const next = reconcile(state, fridge, log, '2026-10-05');
  expect(next.items.map((i) => i.status)).toEqual(['used', 'tossed', 'pending']);
  expect(isFinished(next)).toBe(false);
  expect(isFinished(reconcile(next, [], log, '2026-10-05'))).toBe(true);
});

test('the activity draws food in the app theme and redraws it when the theme changes', () => {
  const pixel = (category, name) => `px_${category}_${name}`;
  expect(rescueArt('pixel', pixel)('produce', 'Kale')).toBe('px_produce_Kale');
  expect(rescueArt('paper', pixel)('produce', 'Kale')).toBe('paper-spinach');
  expect(rescueArt('paperDark', pixel)('dairy', 'Milk')).toBe('paper-carton');
  expect(rescueArt('play', pixel)('dairy', 'Milk')).toBe('play-carton');

  const state = {
    endsAt: 0, streak: 2, theme: 'pixel',
    items: [
      { id: 'a', name: 'Milk', sprite: 'px', xp: 15, daysLeft: 1, status: 'used', category: 'dairy' },
      // Started before items carried a category: matched on the name.
      { id: 'b', name: 'Kombucha', sprite: 'px', xp: 15, daysLeft: 1, status: 'pending' },
    ],
  };
  const next = retheme(state, 'play', rescueArt('play', pixel));
  expect(next.theme).toBe('play');
  expect(next.items.map((i) => i.sprite)).toEqual(['play-carton', 'play-bottle']);
  expect(next.items.map((i) => i.status)).toEqual(['used', 'pending']);
});

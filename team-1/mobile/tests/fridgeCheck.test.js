import { expect, test } from 'bun:test';

const { staleItems, isSameFood, findRebuys, stillHereDate, STILL_HERE_DAYS } = await import('../src/lib/fridgeCheck.ts');
const { planNudges } = await import('../src/lib/nudgePlan.ts');

const t = (y, m, d, h = 12) => new Date(y, m - 1, d, h);
const iso = (y, m, d) => t(y, m, d).toISOString();
const item = (id, name, bestBy, added = iso(2026, 11, 1)) => ({ id, name, category: 'produce', quantity: '1', addedDate: added, expiryDate: bestBy });
const now = t(2026, 11, 15, 9);

test('stale means past its date, oldest first; today is not stale', () => {
  const list = [item('a', 'Milk', iso(2026, 11, 14)), item('b', 'Eggs', iso(2026, 11, 2)), item('c', 'Kale', iso(2026, 11, 15))];
  expect(staleItems(list, now).map((i) => i.id)).toEqual(['b', 'a']);
});

test('still here moves the date a few days out', () => {
  expect(new Date(stillHereDate(now)).getDate()).toBe(15 + STILL_HERE_DAYS);
});

test('rebuys match the same food despite sizes, plurals and descriptors', () => {
  expect(isSameFood('2% milk 2L', 'Milk')).toBe(true);
  expect(isSameFood('Organic baby spinach', 'Spinach')).toBe(true);
  expect(isSameFood('Large eggs', 'Eggs')).toBe(true);
  expect(isSameFood('Bananas', 'Banana')).toBe(true);
  expect(isSameFood('Chocolate milk', 'Milk')).toBe(true);
  expect(isSameFood('Greek yogurt', 'Cheddar cheese')).toBe(false);
  expect(isSameFood('Milk', 'Almond butter')).toBe(false);
});

test('each old item is matched once, oldest first', () => {
  const fridge = [item('new', 'Milk', iso(2026, 11, 20), iso(2026, 11, 10)), item('old', 'Milk', iso(2026, 11, 5), iso(2026, 10, 28)), item('egg', 'Eggs', iso(2026, 11, 30))];
  const matches = findRebuys([{ key: 's1', name: '2% milk' }, { key: 's2', name: 'Milk' }, { key: 's3', name: 'Bread' }], fridge);
  expect(matches.get('s1').id).toBe('old');
  expect(matches.get('s2').id).toBe('new');
  expect(matches.has('s3')).toBe(false);
});

const base = (items) => ({
  now, enabled: true, hour: 17, minute: 0,
  groups: { food: true, streak: false, weekly: false, tips: false },
  serverHandlesFood: true, householdId: 'h', items, usedDates: [], addedDates: [],
  progress: null, memberCount: 1, firstSeenAt: iso(2026, 9, 1), lastOpenedAt: now.toISOString(), delivered: {},
});

test('a fridge check nudge only appears with three or more stale items', () => {
  const two = [item('a', 'A', iso(2026, 11, 1)), item('b', 'B', iso(2026, 11, 2))];
  expect(planNudges(base(two)).some((n) => n.type === 'check')).toBe(false);
  const three = [...two, item('c', 'C', iso(2026, 11, 3))];
  const check = planNudges(base(three)).find((n) => n.type === 'check');
  expect(check.title).toBe('3 items need a quick check');
  expect(check.data.route).toBe('/fridge-check');
  expect(check.fireAt.getHours()).toBe(17);
});

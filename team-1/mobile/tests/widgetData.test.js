import { expect, test } from 'bun:test';

const w = await import('../src/lib/widgetData.ts');
const sm = await import('../src/lib/shoppingMode.ts');

const now = new Date(2026, 10, 12, 9, 0); // Thursday 12 November
const day = (n) => new Date(2026, 10, 12 + n, 12).toISOString();
const item = (id, name, category, daysLeft, extra = {}) => ({ id, name, category, quantity: '1', addedDate: day(-5), expiryDate: day(daysLeft), ...extra });

const fridge = [
  item('c', 'Block cheddar', 'cheese', 0),
  item('h', 'Half & half', 'dairy', 0),
  item('s', 'Spinach', 'produce', 1),
  item('y', 'Yogurt', 'dairy', 6),
  item('e', 'Eggs', 'egg', 12),
  item('g', 'Grapes', 'produce', -2),
  item('k', 'Bagged milk', 'dairy', 4, { amountLeft: 0.25 }),
];

test('Use today shows the most urgent item and how many are due', () => {
  const m = w.dueToday(fridge, now);
  expect(m.food.name).toBe('Block cheddar'); // due today, A to Z before Half & half
  expect(m.dueCount).toBe(3);
  expect(m.line).toBe('Good until today');
  expect(w.dueToday([item('y', 'Yogurt', 'dairy', 6)], now)).toBeNull(); // nothing due: the calm widget takes over
});

test('This week lays food on the day it expires', () => {
  const m = w.thisWeek(fridge, now);
  expect(m.days.map((d) => d.label)).toEqual(['TODAY', 'FRI', 'SAT', 'SUN', 'MON', 'TUE', 'WED']);
  expect(m.days[0].foods.map((f) => f.name)).toEqual(['Block cheddar', 'Half & half']);
  expect(m.days[0].tone).toBe('today');
  expect(m.days[1].foods.map((f) => f.name)).toEqual(['Spinach']);
  expect(m.days[2].tone).toBeNull();
  expect(m.total).toBe(5); // everything from today to 6 days out: cheddar, half & half, spinach, bagged milk, yogurt
});

test('past their date: the most recent first, and a count of the rest', () => {
  const m = w.pastDate([item('a', 'Cheddar', 'cheese', -1), item('b', 'Grapes', 'produce', -2), item('c', 'Ham', 'meat', -5)], now);
  expect(m.rows.map((r) => r.label)).toEqual(['PAST ~1 DAY', 'PAST ~2 DAYS']);
  expect(m.total).toBe(3);
  expect(w.pastDate([item('y', 'Yogurt', 'dairy', 6)], now)).toBeNull();
});

test('cook tonight needs an expiring ingredient and says what is missing', () => {
  const full = [item('s', 'Spinach', 'produce', 1), item('c', 'Cheddar', 'cheese', 30), item('m', 'Milk', 'dairy', 5)];
  const a = w.cookTonight(full, now);
  expect(a.dish).toBe('Green pasta');
  expect(a.missing).toBe(0);
  expect(a.note).toBe('You have it all.');
  expect(a.tag).toBe('USES 1 SOON');

  // Spinach alone: the stir fry (one thing missing) beats the pasta (two missing).
  const b = w.cookTonight([item('s', 'Spinach', 'produce', 1)], now);
  expect(b.dish).toBe('Veggie stir fry');
  expect(b.missing).toBe(1);
  expect(b.tag).toBe('MISSING 1');
  expect(b.ingredients.filter((i) => !i.have)).toHaveLength(1);

  expect(w.cookTonight([item('c', 'Cheddar', 'cheese', 30), item('m', 'Milk', 'dairy', 5)], now)).toBeNull(); // nothing close to its date
});

test('before you shop: skip what lasts, get what is low or missing', () => {
  const m = w.beforeYouShop(fridge, now, false);
  expect(m.tag).toBe('GROCERY DAY');
  expect(m.skip.map((r) => r.food.name)).toEqual(['Eggs', 'Yogurt', 'Bagged milk']); // 3+ days left, longest first
  expect(m.skip[1].sub).toBe('~6 days');
  expect(m.get[0]).toEqual({ food: { name: 'Bagged milk', category: 'dairy' }, sub: 'running low' });
  expect(w.beforeYouShop(fridge, now, true).tag).toBe('SHOPPING MODE');
});

test('all calm names what is next', () => {
  expect(w.calm([item('y', 'Yogurt', 'dairy', 4)], now)).toEqual({ next: 'Next: yogurt Mon' });
  expect(w.calm([item('y', 'Yogurt', 'dairy', 9)], now)).toEqual({ next: 'Next: yogurt in 9 days' });
  expect(w.calm([], now)).toEqual({ next: null });
});

test('Shopping mode turns itself off after three hours', () => {
  const on = sm.startShoppingMode(now);
  expect(sm.shoppingModeOn(on, new Date(2026, 10, 12, 11, 59))).toBe(true);
  expect(sm.shoppingModeOn(on, new Date(2026, 10, 12, 12, 1))).toBe(false);
  expect(sm.shoppingModeOn(sm.SHOPPING_MODE_OFF, now)).toBe(false);
  expect(w.buildWidgetModels(fridge, now, on).toggle.on).toBe(true);
  expect(w.buildWidgetModels(fridge, new Date(2026, 10, 12, 13), on).toggle.on).toBe(false);
});

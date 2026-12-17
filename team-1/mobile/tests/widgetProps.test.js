import { expect, test } from 'bun:test';

const w = await import('../src/lib/widgetData.ts');
const p = await import('../src/lib/widgetProps.ts');
const sm = await import('../src/lib/shoppingMode.ts');

const now = new Date(2026, 10, 12, 9, 0);
const day = (n) => new Date(2026, 10, 12 + n, 12).toISOString();
const item = (id, name, category, daysLeft) => ({ id, name, category, quantity: '1', addedDate: day(-5), expiryDate: day(daysLeft) });
const images = { food: (f) => `file:///sprites/${f.name}.png`, sproutAsleep: 'file:///sprites/sprout_asleep.png', basket: 'file:///sprites/basket.png' };
const shopping = { on: false, since: null };

test('widget props carry the picture files and the calm state when nothing is due', () => {
  const busy = w.buildWidgetModels([item('c', 'Cheddar', 'cheese', 0), item('y', 'Yogurt', 'dairy', 6)], now, shopping);
  const props = p.buildWidgetProps(busy, images);
  expect(props.use.calm).toBe(false);
  expect(props.use.name).toBe('Cheddar');
  expect(props.use.img).toBe('file:///sprites/Cheddar.png');
  expect(props.week.days).toHaveLength(7);

  const calm = p.buildWidgetProps(w.buildWidgetModels([item('y', 'Yogurt', 'dairy', 6)], now, shopping), images);
  expect(calm.use.calm).toBe(true);
  expect(calm.use.img).toBe(images.sproutAsleep);
  expect(calm.lock.name).toBeNull();
});

test('props sent to iOS hold no null, which the widget storage cannot save', () => {
  const noPictures = { food: () => null, sproutAsleep: null, basket: null };
  const props = p.storable(p.buildWidgetProps(w.buildWidgetModels([item('c', 'Cheddar', 'cheese', 0)], now, shopping), noPictures));
  expect(JSON.stringify(props)).not.toContain('null');
  expect(props.use.img).toBe('');
  expect(props.week.days).toHaveLength(7);
  expect(p.storable({ a: [null, 'x'], b: false, c: 0 })).toEqual({ a: ['', 'x'], b: false, c: 0 });
});

test('every picture a widget draws is in the list of foods to copy', () => {
  const m = w.buildWidgetModels([item('c', 'Cheddar', 'cheese', 0), item('s', 'Spinach', 'produce', 1), item('g', 'Grapes', 'produce', -2)], now, shopping);
  const drawn = new Set();
  const props = p.buildWidgetProps(m, { ...images, food: (f) => { drawn.add(f.name); return null; } });
  expect(props.past.empty).toBe(false);
  const listed = new Set(p.foodsInModels(m).map((f) => f.name));
  for (const name of drawn) expect(listed.has(name)).toBe(true);
});

test('the widget switch wins over the app when they disagree, and stays quiet when they agree', () => {
  const on = sm.startShoppingMode(now);
  expect(sm.reconcileShoppingMode(null, on, now)).toBeNull(); // widget never flipped
  expect(sm.reconcileShoppingMode(true, on, now)).toBeNull();
  expect(sm.reconcileShoppingMode(false, sm.SHOPPING_MODE_OFF, now)).toBeNull();
  expect(sm.reconcileShoppingMode(true, sm.SHOPPING_MODE_OFF, now).on).toBe(true);
  expect(sm.reconcileShoppingMode(false, on, now)).toEqual(sm.SHOPPING_MODE_OFF);
  const stale = new Date(now.getTime() + 4 * 3600 * 1000); // app's switch timed out: counts as off
  expect(sm.reconcileShoppingMode(false, on, stale)).toBeNull();
});

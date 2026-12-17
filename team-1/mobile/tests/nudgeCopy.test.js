import { expect, test } from 'bun:test';

const copy = await import('../src/lib/nudgeCopy.ts');
const { eatSoonSpec, lastDaySpec, checkInSpec, dinnerSpec, arriveHomeSpec, arriveStoreSpec, shopRecipeSpec, runningLowSpec, leaveStoreSpec } = copy;

const due = (name, daysLeft, category = 'other') => ({ name, category, daysLeft });
const idea = (dish, have, missing = []) => ({
  dish, dishFood: { name: dish, category: 'other' },
  have: have.map(([name, urgency]) => ({ food: { name, category: 'produce' }, have: true, urgency })),
  missing: missing.map((name) => ({ food: { name, category: 'produce' }, have: false })),
});

test('one item due today: short facts, no instructions', () => {
  const s = eatSoonSpec([due('Cheddar', 0, 'cheese')]);
  expect(s.kind).toBe('use_one');
  expect(s.title).toBe('Use your cheddar today');
  expect(s.body).toBe('Good until today.');
  expect(s.actions.map((a) => a.label)).toEqual(['Used it', 'Ideas']);
});

test('an item with days left says soon, and estimates carry a tilde', () => {
  expect(eatSoonSpec([due('Milk', 1)]).body).toBe('Good until tomorrow.');
  const s = eatSoonSpec([due('Milk', 2)]);
  expect(s.title).toBe('Use your milk soon');
  expect(s.body).toBe('Good for ~2 days.');
});

test('several items become one banner with a short list', () => {
  const s = eatSoonSpec([due('Spinach', 1), due('Cheddar', 0), due('Half & half', 1)]);
  expect(s.kind).toBe('use_many');
  expect(s.title).toBe('3 things to use soon');
  expect(s.body).toBe('Cheddar, half & half, spinach.'); // soonest first, then A to Z
  expect(s.art.type).toBe('stack');
  expect(eatSoonSpec([1, 2, 3, 4, 5].map((n) => due(`Item${n}`, 1))).body).toBe('Item1, item2, item3 +2.');
});

test('list wording: two items use "and", names mid-sentence are lower case, brands keep capitals', () => {
  expect(copy.listNames(['Spinach', 'Eggs'])).toBe('Spinach and eggs');
  expect(copy.listNames(['BBQ sauce', 'Eggs'])).toBe('BBQ sauce and eggs');
  expect(copy.plainName('Block cheddar')).toBe('block cheddar');
  expect(copy.plainName('KitKat')).toBe('KitKat');
});

test('last day and check-in', () => {
  expect(lastDaySpec([due('Yogurt', 0)]).title).toBe('Last day: yogurt');
  expect(lastDaySpec([due('Yogurt', 0)]).body).toBe('Good until tonight.');
  expect(lastDaySpec([due('Yogurt', 0), due('Spinach', 0)]).title).toBe('Last day: Yogurt and spinach');

  const one = checkInSpec([{ name: 'Cheddar', category: 'cheese', daysPast: 1 }]);
  expect(one.title).toBe("How's the cheddar?");
  expect(one.body).toBe('Passed its date yesterday.');
  expect(one.actions.map((a) => a.label)).toEqual(['Used it', 'Tossed', 'Still good']);
  expect(checkInSpec([{ name: 'Cheddar', category: 'cheese', daysPast: 3 }]).body).toBe('Passed its date 3 days ago.');
  const many = checkInSpec([{ name: 'Cheddar', category: 'cheese', daysPast: 1 }, { name: 'Grapes', category: 'produce', daysPast: 2 }]);
  expect(many.title).toBe('2 things past their date');
  expect(many.actions.map((a) => a.label)).toEqual(['Check fridge']);
});

test('dinner idea says you have everything; arrive home matches singular and plural names', () => {
  const s = dinnerSpec(idea('Spinach omelette', [['Spinach', 'soon'], ['Eggs', 'fresh']]));
  expect(s.title).toBe('Tonight: spinach omelette');
  expect(s.body).toBe('Spinach and eggs. You have it all.');
  expect(arriveHomeSpec(due('Spinach', 1)).title).toBe('Spinach wants dinner tonight');
  expect(arriveHomeSpec(due('Spinach', 1)).body).toBe('Good until tomorrow.');
  expect(arriveHomeSpec(due('Apples', 1)).title).toBe('Apples want dinner tonight');
});

test('store banners: what you have, what a recipe needs, what ran out, the receipt', () => {
  const have = arriveStoreSpec([due('Yogurt', 5), due('Spinach', 6)]);
  expect(have.title).toBe('At home: yogurt and spinach');
  expect(have.body).toBe('Good for ~5 days'); // the nearest date, and nothing telling you what to do
  expect(have.actions.map((a) => a.label)).toEqual(['Check fridge', 'Shopping mode']);

  const shop = shopRecipeSpec(idea('Tomato pasta', [['Tomatoes', 'soon']], ['Basil', 'Parmesan']));
  expect(shop.title).toBe('Tomato pasta: get 2 things');
  expect(shop.body).toBe('Basil and parmesan. Uses your tomatoes.');
  expect(shop.actions.map((a) => a.label)).toEqual(['Add to list', 'Other recipe']);

  expect(runningLowSpec({ name: 'Milk', category: 'dairy' }).title).toBe('Running low on milk');
  const back = leaveStoreSpec();
  expect(back.title).toBe('Back from the store?');
  expect(back.body).toBe('Scan your receipt.');
});

test('a spec survives being stored in a notification', () => {
  const s = eatSoonSpec([due('Cheddar', 0, 'cheese')]);
  expect(copy.decodeSpec(copy.encodeSpec(s))).toEqual(s);
  expect(copy.decodeSpec('not json')).toBeNull();
  expect(copy.decodeSpec(undefined)).toBeNull();
  expect(copy.decodeSpec('{"title":"x","body":"y","kind":"nope"}')).toBeNull();
});

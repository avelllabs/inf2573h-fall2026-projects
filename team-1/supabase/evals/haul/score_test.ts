import { assertAlmostEquals, assertEquals } from 'jsr:@std/assert@1';
import { nameMatches, scoreCase, totals, type EvalCase } from './score.ts';

Deno.test('names match on words, ignoring case, plurals and extra words', () => {
  assertEquals(nameMatches('Organic baby spinach', ['spinach']), true);
  assertEquals(nameMatches('Blueberries', ['blueberry']), true);
  assertEquals(nameMatches('Tomatoes on the vine', ['tomato']), true);
  assertEquals(nameMatches('Green onions', ['green onion', 'scallion']), true);
  assertEquals(nameMatches('Onions', ['green onion']), false);
  assertEquals(nameMatches('Ice cream', ['cream cheese']), false);
});

const CASE: EvalCase = {
  id: 't',
  store: 'TEST',
  lines: [
    { print: '2% MILK', price: '1', expect: { names: ['milk'], category: 'dairy', storage: 'fridge' } },
    { print: 'BANANAS', price: '1', expect: { names: ['banana'], category: 'produce', storage: 'counter' } },
    { print: 'TUNA CAN', price: '1', expect: { names: ['tuna'], category: 'meat', storage: 'pantry' } },
    { print: 'SHOPPING BAG', price: '1', expect: null },
  ],
};

Deno.test('counts found lines, wrong fields and extras', () => {
  const s = scoreCase(CASE, [
    { name: 'Milk', category: 'dairy', storage: 'fridge' },
    { name: 'Bananas', category: 'produce', storage: 'fridge' },
    { name: 'Shopping bag', category: 'other', storage: 'pantry' },
  ]);
  assertEquals(s.expected, 3);
  assertEquals(s.found, 2);
  assertEquals(s.categoryRight, 2);
  assertEquals(s.storageRight, 1);
  assertEquals(s.extras, ['Shopping bag']);
  assertEquals(s.misses.map((m) => `${m.line}:${m.field}`), ['BANANAS:storage', 'TUNA CAN:missing']);
});

Deno.test('one returned item only matches one line', () => {
  const twoMilks: EvalCase = { ...CASE, lines: [CASE.lines[0], { ...CASE.lines[0], print: 'MILK 4L' }] };
  const s = scoreCase(twoMilks, [{ name: 'Milk', category: 'dairy', storage: 'fridge' }]);
  assertEquals(s.found, 1);
  assertEquals(s.misses[0].field, 'missing');
});

Deno.test('totals pool every case', () => {
  const a = scoreCase(CASE, [{ name: 'Milk', category: 'dairy', storage: 'fridge' }, { name: 'Bag', category: 'other', storage: 'pantry' }]);
  const t = totals([a]);
  assertAlmostEquals(t.recall, 1 / 3);
  assertAlmostEquals(t.precision, 1 / 2);
  assertEquals(t.category, 1);
  assertEquals(t.storage, 1);
});

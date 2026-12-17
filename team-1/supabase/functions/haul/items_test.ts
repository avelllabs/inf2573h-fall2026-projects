import { cleanItem, cleanItems, cleanReceiptRows, decideStorage, MAX_TIP } from './items.ts';

function equal(actual: unknown, expected: unknown) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(`Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}
const where = (name: string, category: string, model?: string) => decideStorage(name, category, model, '').storage;

Deno.test('compact receipt rows preserve all review fields through the existing cleanup', () => {
  equal(cleanReceiptRows([
    ['Peaches', 'produce', '2 lb', 4, 0.53, 'counter', 'Ripen on the counter'],
    ['Milk', 'dairy', '6 L', 7, 0.98, 'fridge', ''],
  ]), cleanItems([
    { name: 'Peaches', category: 'produce', quantity: '2 lb', days: 4, confidence: 0.53, storage: 'counter', storage_tip: 'Ripen on the counter' },
    { name: 'Milk', category: 'dairy', quantity: '6 L', days: 7, confidence: 0.98, storage: 'fridge', storage_tip: '' },
  ]));
});

Deno.test('an incomplete or invalid receipt row invalidates the whole text result', () => {
  const valid = ['Milk', 'dairy', '6 L', 7, 0.98, 'fridge', ''];
  for (const invalid of [valid.slice(0, 6), ['Milk', 'dairy', '6 L', 7, 0.98, 'shelf', ''], ['', ...valid.slice(1)]]) {
    equal(cleanReceiptRows([valid, invalid]), []);
  }
});

Deno.test('well-known counter and pantry foods are decided without the model', () => {
  // The model says fridge for all of these; the override list wins.
  const cases: [string, string, string][] = [
    ['Bananas', 'produce', 'counter'],
    ['Russet potatoes', 'produce', 'pantry'],
    ['Sweet potato', 'produce', 'pantry'],
    ['Yellow onions', 'produce', 'pantry'],
    ['Garlic', 'produce', 'pantry'],
    ['Roma tomatoes', 'produce', 'counter'],
    ['Avocados', 'produce', 'counter'],
    ['Sourdough bread', 'bread', 'counter'],
    ['Bagels', 'bread', 'counter'],
    ['Honey', 'condiment', 'pantry'],
    ['Ground coffee', 'beverage', 'pantry'],
    ['Extra virgin olive oil', 'condiment', 'pantry'],
    ['Canned chickpeas', 'other', 'pantry'],
    ['Jarred pasta sauce', 'condiment', 'pantry'],
    ['Basmati rice', 'other', 'pantry'],
    ['Spaghetti', 'other', 'pantry'],
    ['Cereal', 'other', 'pantry'],
    ['Tortilla chips', 'other', 'pantry'],
  ];
  for (const [name, category, storage] of cases) equal([name, where(name, category, 'fridge')], [name, storage]);
});

Deno.test('prepared, cold or fresh forms of those foods stay in the fridge', () => {
  for (const name of ['Potato salad', 'Cooked rice', 'Coffee creamer', 'Cold brew coffee', 'Garlic butter', 'Fresh pasta', 'Green onions', 'Spring onions', 'Onion dip', 'Banana yogurt', 'Tomato juice', 'Rice milk']) {
    equal([name, where(name, 'other')], [name, 'fridge']);
  }
  // Cold categories ignore counter/pantry words in the name.
  equal(where('Honey ham', 'meat', 'pantry'), 'fridge');
  equal(where('Garlic sausage', 'meat'), 'fridge');
  equal(where('Eggs', 'egg'), 'fridge');
  // ...but a can or jar is shelf-stable whatever is inside.
  equal(where('Canned tuna', 'meat'), 'pantry');
});

Deno.test('frozen food goes to the freezer, even when it is a pantry food', () => {
  equal(where('Frozen mixed vegetables', 'produce', 'fridge'), 'freezer');
  equal(where('Frozen garlic bread', 'bread', 'counter'), 'freezer');
  equal(where('Vanilla ice cream', 'dairy'), 'freezer');
});

Deno.test('the model decides everything else, with the fridge as the fallback', () => {
  equal(decideStorage('Peaches', 'produce', 'counter', 'Ripen peaches on the counter'), { storage: 'counter', storageTip: 'Ripen peaches on the counter' });
  equal(decideStorage('Peanut butter', 'condiment', 'pantry', ''), { storage: 'pantry', storageTip: 'Keeps best in the pantry' });
  equal(decideStorage('Milk', 'dairy', undefined, undefined), { storage: 'fridge', storageTip: null });
  equal(decideStorage('Strawberries', 'produce', 'shelf', 'x'), { storage: 'fridge', storageTip: null });
  equal(decideStorage('Spinach', 'produce', 'fridge', 'Keep it cold'), { storage: 'fridge', storageTip: null });
  // Raw meat and leftovers are never left out.
  equal(where('Chicken thighs', 'meat', 'counter'), 'fridge');
  equal(where('Leftover curry', 'leftovers', 'pantry'), 'fridge');
  const long = decideStorage('Melon', 'produce', 'counter', 'x'.repeat(200)).storageTip ?? '';
  equal(long.length, MAX_TIP);
});

Deno.test('cleanItem keeps the existing name, days and category clamping', () => {
  equal(cleanItem({ name: '  chicken breast', category: 'meat', quantity: '', days: 30, confidence: 3, storage: 'fridge', storage_tip: '' }), {
    name: 'Chicken breast',
    category: 'meat',
    quantity: '1',
    days: null,
    confidence: 1,
    storage: 'fridge',
    storage_tip: null,
  });
  equal(cleanItem({ name: 'Bananas', category: 'fruit', days: 5.4, confidence: 0.9 }), {
    name: 'Bananas',
    category: 'other',
    quantity: '1',
    days: 5,
    confidence: 0.9,
    storage: 'counter',
    storage_tip: 'Bananas ripen best on the counter',
  });
  equal(cleanItem({ name: ' ' }), null);
  equal(cleanItems(null), []);
  equal(cleanItems(Array.from({ length: 50 }, (_, i) => ({ name: `Item ${i}` }))).length, 40);
});

Deno.test('every override tip fits the length limit', async () => {
  const { STORAGE_RULES } = await import('./items.ts');
  for (const rule of STORAGE_RULES) if (rule.tip.length >= MAX_TIP) throw new Error(`Tip too long: ${rule.tip}`);
});

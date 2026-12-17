import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import ts from 'typescript';
const source = fs.readFileSync(new URL('../../shared/recipes.ts', import.meta.url), 'utf8');
const output = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const { validateRecipe, recipeText, recipeShoppingItems } = await import('data:text/javascript;base64,' + Buffer.from(output).toString('base64'));
const recipe = () => ({ schema_version: 1, mode: 'home', source: 'manual', slot: 'TEST lunch', servings: 4, portion_servings: 1,
  ingredients: [{ name: 'TEST rice', amount: 200, unit: 'g', state: 'raw', kind: 'ingredient', food_id: null }, { name: 'TEST oil', amount: 20, unit: 'ml', state: 'as_sold', kind: 'seasoning', food_id: null }],
  steps: ['TEST prepare the measured ingredients.', 'TEST cook as directed.'], notes: 'Keep this exact note.\n备注 🥣 ' });

test('quantified recipes preserve explicit batch, portion, seasoning and preparation state', () => {
  const value = recipe(); const result = validateRecipe(value);
  assert.deepEqual(result, value); assert.notEqual(result.ingredients, value.ingredients); assert.notEqual(result.steps, value.steps);
  const shopping = recipeShoppingItems(result);
  assert.deepEqual(shopping.map(i => [i.name, i.amount, i.unit, i.state]), [['TEST rice', 50, 'g', 'raw'], ['TEST oil', 5, 'ml', 'as_sold']]);
  assert.match(shopping[1].note, /Seasoning/);
});
test('recipe text has all quantities, yield, portion and seasoning, without making nutrition claims', () => {
  for (const language of ['en', 'zh']) {
    const r = recipe(); const text = recipeText(r, language);
    for (const value of ['200 g', '20 ml', 'TEST rice', 'TEST oil', r.notes, r.steps[0], r.steps[1]]) assert.ok(text.includes(value));
    assert.ok(!/kcal|protein|蛋白质/.test(text));
  }
});
test('external meal recipes cannot hide old cooking steps or ingredients', () => {
  assert.throws(() => validateRecipe({ ...recipe(), mode: 'out' }));
  const r = { ...recipe(), mode: 'out', ingredients: [], steps: [] };
  assert.deepEqual(validateRecipe(r), r); assert.deepEqual(recipeShoppingItems(r), []);
});
test('all quantities are bounded finite decimals with explicit mass or volume and preparation state', () => {
  for (const [key, values] of Object.entries({ amount: [0, -1, 0.001, 10001, Infinity, NaN, '2'], unit: ['cup', 'count', 'kg', null], state: ['unknown', '', null], kind: ['oil', '', null], name: ['', ' ', 'x'.repeat(161)], food_id: ['', 'invented key with spaces', 'x'.repeat(161), 4] })) {
    for (const value of values) { const r = recipe(); r.ingredients[0][key] = value; assert.throws(() => validateRecipe(r), `${key}=${value}`); }
  }
  for (const amount of [0.01, 2.55, 10000]) { const r = recipe(); r.ingredients[0].amount = amount; assert.doesNotThrow(() => validateRecipe(r)); }
});
test('batch and portion bounds reject impossible shares and do not silently assume a single serving', () => {
  for (const [key, values] of Object.entries({ servings: [0, 1.2, 13, null, '4'], portion_servings: [0, 0.24, 4.01, 1.001, Infinity, '1'] })) {
    for (const value of values) assert.throws(() => validateRecipe({ ...recipe(), [key]: value }));
  }
  assert.doesNotThrow(() => validateRecipe({ ...recipe(), portion_servings: 0.25 }));
  const r = recipe(); r.ingredients[0].amount = 0.01; r.servings = 12; r.portion_servings = 0.25;
  assert.throws(() => recipeShoppingItems(r), /below 0.01/); // Never silently drop a seasoning/ingredient.
});
test('raw and cooked ingredients remain separate without fabricated density or yield conversion', () => {
  const r = recipe(); r.ingredients = [r.ingredients[0], { ...r.ingredients[0], state: 'cooked', amount: 320 }, { ...r.ingredients[1], unit: 'g' }];
  assert.deepEqual(recipeShoppingItems(r).map(i => [i.amount, i.unit, i.state]), [[50, 'g', 'raw'], [80, 'g', 'cooked'], [5, 'g', 'as_sold']]);
});
test('shopping rounding matches decimal half-up rules at fractional portion boundaries', () => {
  for (const [amount, servings, portion, expected] of [[1.23, 3, 1.5, 0.62], [8.04, 8, 1, 1.01], [9999.99, 12, 0.25, 208.33], [0.05, 2, 1, 0.03]]) {
    const r = recipe(); r.ingredients = [{ ...r.ingredients[0], amount }]; r.servings = servings; r.portion_servings = portion;
    assert.equal(recipeShoppingItems(r)[0].amount, expected);
  }
});
test('recipe collections, steps, source and unknown fields fail closed', () => {
  for (const r of [null, [], {}, { ...recipe(), hidden: 'x' }, { ...recipe(), source: 'verified' }, { ...recipe(), schema_version: 2 },
    { ...recipe(), ingredients: [] }, { ...recipe(), ingredients: Array(41).fill(recipe().ingredients[0]) }, { ...recipe(), steps: [] },
    { ...recipe(), steps: [''] }, { ...recipe(), steps: [3] }, { ...recipe(), steps: ['x'.repeat(501)] }, { ...recipe(), steps: Array(31).fill('Step') },
    { ...recipe(), notes: 'x'.repeat(2001) }]) assert.throws(() => validateRecipe(r));
});

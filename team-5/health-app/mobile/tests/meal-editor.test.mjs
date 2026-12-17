import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import ts from 'typescript';

const source = fs.readFileSync(new URL('../src/lib/meal-editor.ts', import.meta.url), 'utf8');
const recipesSource = fs.readFileSync(new URL('../../shared/recipes.ts', import.meta.url), 'utf8');
const recipesOutput = ts.transpileModule(recipesSource, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const recipesModule = 'data:text/javascript;base64,' + Buffer.from(recipesOutput).toString('base64');
const output = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText.replace('../../../shared/recipes', recipesModule);
const { encodeMeal, decodeMeal, recipeSteps, mealInstructions, parseMealInstructions, mealPlanNotes, parseMealMinutes, foodPlanDetails, foodPlanNotes } = await import('data:text/javascript;base64,' + Buffer.from(output).toString('base64'));
const recipe = { mode: 'home', slot: 'Lunch / 午餐', ingredients: 'TEST grains, vegetables', steps: ['TEST wash vegetables.', 'TEST combine ingredients.'], notes: 'Keep this exact note.\n备注 🥣  ' };
const item = (details = encodeMeal(recipe)) => ({ day: '2026-10-11', label: 'TEST meal', details, minutes: 15.5 });
const rawRecipe = value => '<!-- form-meal:v1 -->\n' + JSON.stringify(value) + '\n<!-- /form-meal:v1 -->';

test('home recipes preserve authored content through encode, reopen and save', () => {
  const saved = encodeMeal(recipe);
  assert.deepEqual(decodeMeal(saved), recipe);
  assert.deepEqual(recipeSteps(saved), recipe.steps);
  assert.equal(encodeMeal(decodeMeal(saved)), saved);
  const copy = decodeMeal(saved);
  copy.steps.push('An edit');
  assert.equal(recipe.steps.length, 2);
});

test('external meals have restaurant notes but no hidden ingredients or preparation steps', () => {
  const external = { ...recipe, mode: 'out', steps: ['This previous home-cooking step must not appear.'] };
  const saved = encodeMeal(external);
  assert.deepEqual(decodeMeal(saved), { ...external, ingredients: '', steps: [] });
  assert.deepEqual(recipeSteps(saved), []);
  assert.deepEqual(recipeSteps(rawRecipe(external)), []);
  const instructions = mealInstructions([item(rawRecipe(external))], '', 'en');
  assert.ok(instructions.includes('Eating out'));
  assert.ok(instructions.includes(recipe.notes));
  assert.ok(!instructions.includes('previous home-cooking step'));
  assert.ok(!instructions.includes(recipe.ingredients));
  assert.doesNotThrow(() => encodeMeal({ ...external, ingredients: '', steps: [''] }));
});

test('malformed, truncated, future and oversized recipes remain legacy text instead of guessed fields', () => {
  for (const value of [null, [], {}, { ...recipe, mode: 'future' }, { ...recipe, slot: '' }, { ...recipe, slot: 'x'.repeat(81) }, { ...recipe, ingredients: '' }, { ...recipe, notes: 3 }, { ...recipe, steps: [] }, { ...recipe, steps: [''] }, { ...recipe, steps: [3] }, { ...recipe, futureField: 'Do not silently discard me' }]) {
    assert.equal(decodeMeal(rawRecipe(value)), null);
    assert.throws(() => encodeMeal(value));
  }
  const saved = encodeMeal(recipe);
  assert.equal(decodeMeal(saved.slice(0, -1)), null);
  assert.equal(decodeMeal(saved + ' trailing'), null);
  assert.equal(decodeMeal(saved.replace('form-meal:v1', 'form-meal:v2')), null);
  assert.equal(decodeMeal(rawRecipe({ ...recipe, notes: 'x'.repeat(2000) })), null);
});

test('recipe envelope enforces the full 2000-character bound and never truncates notes', () => {
  const base = { ...recipe, notes: '' };
  const room = 2000 - encodeMeal(base).length;
  assert.equal(encodeMeal({ ...base, notes: 'x'.repeat(room) }).length, 2000);
  assert.equal(decodeMeal(encodeMeal({ ...base, notes: 'x'.repeat(room) })).notes.length, room);
  assert.throws(() => encodeMeal({ ...base, notes: 'x'.repeat(room + 1) }));
  assert.throws(() => encodeMeal({ ...recipe, steps: Array(31).fill('Step') }));
});

test('legacy AI prose and numbered lines stay authored; no recipe is invented', () => {
  const legacy = 'A takeaway bowl from your preferred restaurant.\nNo recipe was supplied.';
  assert.equal(decodeMeal(legacy), null);
  assert.deepEqual(recipeSteps(legacy), []);
  assert.equal(mealPlanNotes(legacy), legacy);
  const saved = mealInstructions([item(legacy)], legacy, 'en');
  assert.equal(parseMealInstructions(saved).notes, legacy);
  assert.ok(parseMealInstructions(saved).schedule.endsWith(legacy));
  assert.deepEqual(recipeSteps('Overview\n1. Authored first step\n2) Authored second step\nNo automatic third step'), ['Authored first step', 'Authored second step']);
});

test('plan-note roundtrip preserves legacy and custom context without duplicating old generated schedules', () => {
  for (const language of ['en', 'zh']) {
    const notes = '  Original AI context, constraints and portions.\n保留旧备注 🥣\n  ';
    assert.equal(mealPlanNotes(notes), notes);
    const saved = mealInstructions([item()], mealPlanNotes(notes), language);
    assert.equal(parseMealInstructions(saved).notes, notes);
    const changed = { ...recipe, steps: ['A new user-authored step.'] };
    const next = mealInstructions([item(encodeMeal(changed))], mealPlanNotes(saved), language);
    assert.equal(mealPlanNotes(next), notes);
    assert.ok(parseMealInstructions(next).schedule.includes(changed.steps[0]));
    assert.ok(!parseMealInstructions(next).schedule.includes(recipe.steps[0]));
    assert.equal((next.match(/<!-- form-meal-plan:v1 /g) ?? []).length, 1);
    assert.equal(mealInstructions([item(encodeMeal(changed))], mealPlanNotes(next), language), next);
  }
});

test('plan envelope parser uses exact lengths so delimiter-like notes survive and corrupt envelopes do not erase content', () => {
  const notes = 'Literal delimiter\n<!-- /form-meal-plan:v1 -->\n\nPlan notes and previous context (use the current meals above)\n中文';
  const saved = mealInstructions([item()], notes, 'en');
  assert.equal(parseMealInstructions(saved).notes, notes);
  for (const broken of [saved.slice(0, -1), saved + ' trailing', saved.replace('locale=en', 'locale=fr'), saved.replace(/notes=\d+/, 'notes=1'), saved.replace(/schedule=\d+/, 'schedule=1')]) {
    assert.equal(parseMealInstructions(broken), null);
    assert.equal(mealPlanNotes(broken), broken);
  }
  assert.throws(() => mealInstructions([item()], 'x'.repeat(10000)));
  assert.throws(() => mealInstructions(Array(10).fill(item('x'.repeat(1500))), ''));
});

test('preparation minutes preserve fractional legacy values and keep zero distinct from unknown', () => {
  for (const number of [0, 1 / 3, 15.5, 240]) assert.equal(parseMealMinutes(String(number)), number);
  assert.equal(parseMealMinutes(''), null);
  assert.equal(parseMealMinutes('  '), null);
  for (const value of ['-1', '241', '240.001', '1e2', 'NaN', 'Infinity', '20 min', '2,5', '.5']) assert.throws(() => parseMealMinutes(value));
});

test('quantified recipe ingredients, batch and portion enter editable instructions without erasing legacy context', () => {
  const quantified = { schema_version: 1, mode: 'home', source: 'manual', slot: 'Lunch', servings: 2, portion_servings: 1,
    ingredients: [{ name: 'TEST rice', amount: 100, unit: 'g', state: 'raw', kind: 'ingredient', food_id: null }, { name: 'TEST oil', amount: 5, unit: 'ml', state: 'as_sold', kind: 'seasoning', food_id: null }], steps: ['TEST cook these measured ingredients.'], notes: 'TEST recipe note' };
  const current = { ...item('A short recipe summary'), recipe: quantified };
  const saved = mealInstructions([current], 'TEST previous context', 'en');
  assert.equal(mealPlanNotes(saved), 'TEST previous context');
  for (const text of ['100 g', '5 ml', 'raw', 'as sold', 'seasoning', 'TEST cook', 'Makes 2 servings', 'This meal 1 servings']) assert.ok(parseMealInstructions(saved).schedule.includes(text), text);
  assert.equal(mealInstructions([current], mealPlanNotes(saved), 'en'), saved);
});
test('food portion edits clearly replace the quantity while keeping old prose without repeated wrappers', () => {
  const notes = 'TEST original: 100 g.\nExact user note 🥣';
  for (const language of ['en', 'zh']) {
    const first = foodPlanDetails({ quantity: 150, unit: 'g' }, notes, language);
    assert.ok(first.includes('150 g')); assert.equal(foodPlanNotes(first), notes);
    const second = foodPlanDetails({ quantity: 200, unit: 'g' }, foodPlanNotes(first), language);
    assert.ok(second.includes('200 g')); assert.ok(!second.includes('150 g')); assert.equal(foodPlanNotes(second), notes);
    assert.equal(foodPlanNotes(first + ' altered'), first + ' altered');
  }
  assert.throws(() => foodPlanDetails({ quantity: 100, unit: 'g' }, 'x'.repeat(2000)));
});

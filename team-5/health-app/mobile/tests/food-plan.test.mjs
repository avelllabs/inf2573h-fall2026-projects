import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import ts from 'typescript';
const modules = {};
for (const [name, relative] of [['nutrition', '../../shared/nutrition.ts'], ['food-plan', '../src/lib/food-plan.ts'], ['food-submission', '../src/lib/food-submission.ts']]) {
  let output = ts.transpileModule(fs.readFileSync(new URL(relative, import.meta.url), 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
  output = output.replace('../../../shared/nutrition', modules.nutrition).replace('./food-plan', modules['food-plan']);
  modules[name] = 'data:text/javascript;base64,' + Buffer.from(output).toString('base64');
}
const { emptyNutrients } = await import(modules.nutrition);
const { planFromFood } = await import(modules['food-plan']);
const { createFoodSubmission } = await import(modules['food-submission']);
const id = '71111111-1111-4111-8111-111111111111';
const facts = () => ({ schemaVersion: 1, foodId: 'TEST:label', name: 'TEST food', brand: 'TEST brand', barcode: null,
  serving: { amount: 100, unit: 'g', household: 'TEST reference portion' }, state: 'cooked', nutrients: { ...emptyNutrients(), kcal: 150, proteinG: 20, carbsG: 10, fatG: 3 },
  source: { kind: 'user_label', reference: 'TEST label', retrievedAt: null }, notes: null });
const input = () => ({ id, date: '2026-10-12', slot: 'lunch', slotLabel: 'Lunch', quantity: 125, facts: facts() });
test('a scanned/searched food plan retains its exact label, state and portion without creating intake', () => {
  const source = input(); const result = planFromFood(source);
  assert.equal(result.id, id); assert.equal(result.kind, 'meal'); assert.equal(result.version, 0);
  assert.equal(result.structured_payload.items[0].day, source.date);
  assert.deepEqual(result.structured_payload.items[0].food, { quantity: 125, unit: 'g', facts: source.facts });
  assert.equal(result.structured_payload.items[0].recipe, undefined);
  assert.equal(result.structured_payload.items[0].food.facts.nutrients.fibreG, null);
  assert.ok(!('logged_at' in result)); assert.ok(!('meal_slot' in result));
});
test('food-plan snapshots are isolated from later edits to the source object', () => {
  const source = input(); const result = planFromFood(source);
  source.facts.nutrients.kcal = 999; source.facts.serving.amount = 1; source.quantity = 2;
  assert.equal(result.structured_payload.items[0].food.facts.nutrients.kcal, 150);
  assert.equal(result.structured_payload.items[0].food.facts.serving.amount, 100);
  assert.equal(result.structured_payload.items[0].food.quantity, 125);
});
test('food plans validate date, quantity, identifier and meal category before persistence', () => {
  for (const patch of [{ id: 'bad' }, { date: '2026-02-30' }, { date: '' }, { slot: 'unknown' }, { quantity: 0 }, { quantity: 10001 }, { quantity: 1.001 }, { slotLabel: ' ' }, { facts: { ...facts(), state: 'unknown' } }]) assert.throws(() => planFromFood({ ...input(), ...patch }));
});
test('submission captures one identity and immutable payload for retries, independent of edited input fields', () => {
  const source = { ...input(), mode: 'entry', note: 'TEST note' }; const intent = createFoodSubmission(source);
  source.id = '82222222-2222-4222-8222-222222222222'; source.quantity = 500; source.mode = 'plan'; source.facts.nutrients.kcal = 900;
  assert.equal(intent.mode, 'entry'); assert.equal(intent.entry.id, id); assert.equal(intent.entry.quantity, 125);
  assert.equal(intent.entry.facts.nutrients.kcal, 150); assert.equal(intent.entry.note, 'TEST note');
  const firstRequest = JSON.stringify(intent); const retryRequest = JSON.stringify(intent); assert.equal(firstRequest, retryRequest);
});
test('plan and intake intents stay separate and reject unsupported input before network I/O', () => {
  const plan = createFoodSubmission({ ...input(), mode: 'plan', note: '' }); assert.equal(plan.mode, 'plan'); assert.equal(plan.plan.id, id); assert.ok(!('entry' in plan));
  for (const patch of [{ mode: 'unknown' }, { id: '' }, { slot: 'unknown' }, { date: 'bad' }, { quantity: -1 }, { note: 'x'.repeat(2001) }]) assert.throws(() => createFoodSubmission({ ...input(), mode: 'entry', note: '', ...patch }));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
import ts from 'typescript';
import { mealCatalogApi } from './helpers/meal-catalog.mjs';

function evaluate(path, dependencies = {}) {
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(new URL(path, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  vm.runInNewContext(code, { module, exports: module.exports, require: name => { if (!(name in dependencies)) throw new Error(`Unexpected ${name}`); return dependencies[name]; } });
  return module.exports;
}
const nutrition = evaluate('../../shared/nutrition.ts');
const slots = evaluate('../src/lib/meal-slots.ts');
const recipeApi = evaluate('../src/lib/recipe-nutrition.ts', {'../../../shared/nutrition': nutrition});
const plain = value => JSON.parse(JSON.stringify(value));
const user = '11111111-1111-4111-8111-111111111111';
const other = '22222222-2222-4222-8222-222222222222';
const row = { plan: { id: '33333333-3333-4333-8333-333333333333', kind: 'meal', version: 2 }, index: 0, date: '2026-10-21', item: { label: 'TEST lunch', day: '2026-10-21', details: 'Lunch', recipe: {slot: 'Lunch'} } };
const facts = { schemaVersion: 1, foodId: 'test:1', name: 'TEST food', brand: null, barcode: null, serving: {amount: 100, unit: 'g', household: null}, state: 'cooked', nutrients: {...nutrition.emptyNutrients(), kcal: 130, proteinG: 3}, source: {kind: 'user_label', reference: 'Synthetic test label', retrievedAt: null}, notes: null };
function setup() {
  const state = { user, calls: [], reads: [], lookups: [], rows: new Map(), failProgress: false, switchOnIntake: false, invalidReceipt: false, lookupFacts: facts, failLookup: false, readError: false };
  const db = { from(name) {
    const filters = {}; const query = {select: () => query, eq: (key, value) => {filters[key] = value; return query;}, maybeSingle: () => query, setHeader: (key, token) => {
      state.reads.push({name, filters, key, token}); return Promise.resolve({error: state.readError ? {message: 'Network failed'} : null, data: state.rows.get(filters.id) ?? null});
    }}; return query;
  }, rpc(name, payload) { return { setHeader(key, token) {
    state.calls.push({name, payload: plain(payload), key, token});
    if (name === 'log_food_entry') {
      const receipt = state.rows.get(payload.p_id) ?? {id: payload.p_id, user_id: user, local_date: payload.p_local_date, meal_slot: payload.p_meal_slot, quantity: payload.p_quantity, unit: payload.p_unit, facts: plain(payload.p_facts), note: payload.p_note, deleted_at: null};
      state.rows.set(payload.p_id, receipt);
      if (state.switchOnIntake) state.user = other;
      return Promise.resolve({error: null, data: state.invalidReceipt ? {...receipt, id: 'wrong'} : receipt});
    }
    return Promise.resolve(state.failProgress ? {error: {message: 'Network lost'}, data: null} : {error: null, data: {id: 'progress', user_id: user, plan_id: payload.p_plan_id, plan_version: payload.p_plan_version, item_index: payload.p_item_index, local_date: payload.p_local_date, status: payload.p_status}});
  } }; } };
  const api = evaluate('../src/lib/planned-meal-intake.ts', {
    'expo-crypto': {CryptoDigestAlgorithm: {SHA256: 'sha256'}, digestStringAsync: async (algorithm, value) => createHash(algorithm).update(value).digest('hex')},
    '../../../shared/meal-catalog': mealCatalogApi, '../../../shared/nutrition': nutrition, './meal-slots': slots,
    './recipe-nutrition': recipeApi, './food-search': {lookupFood: async ({id}) => {state.lookups.push(id); if (state.failLookup) throw new Error('Lookup failed'); return {food: state.lookupFacts};}},
    './account-request': {accountRequest: async () => ({db, userId: state.user, authorization: `Bearer ${state.user}`}), assertRequestAccount: async account => {if (account.userId !== state.user) throw new Error('Account changed');}},
  });
  return {api, state};
}
test('planned meal ID is stable per exact account/version/item/date and missing facts stay null', async () => {
  const {api, state} = setup(); const first = await api.preparePlannedMealIntake(user, row, row.date);
  assert.equal(first.food.id, (await api.preparePlannedMealIntake(user, row, row.date)).food.id);
  assert.match(first.food.id, /^[a-f\d]{8}-[a-f\d]{4}-8[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/);
  assert.equal(nutrition.validateNutritionFacts(first.food.facts), true);
  assert.equal(first.food.quantity, 1); assert.equal(first.food.unit, 'serving');
  assert.ok(Object.values(first.food.facts.nutrients).every(value => value === null));
  for (const [account, changed] of [[other, row], [user, {...row, index: 1}], [user, {...row, plan: {...row.plan, version: 3}}], [user, {...row, date: '2026-10-20'}]]) {
    state.user = account;
    assert.notEqual(first.food.id, (await api.preparePlannedMealIntake(account, changed, row.date)).food.id);
  }
});
test('future, undated, deleted and non-meal items cannot create intake', async () => {
  const {api, state} = setup();
  for (const changed of [{...row, date: null}, {...row, date: '2026-10-22'}, {...row, plan: {...row.plan, deleted_at: 'now'}}, {...row, plan: {...row.plan, kind: 'workout'}}]) await assert.rejects(() => api.preparePlannedMealIntake(user, changed, row.date));
  assert.equal(state.calls.length, 0);
});
test('saved label and quantity are snapshotted without mutating or estimating the source', async () => {
  const {api} = setup(); const item = {...row, item: {...row.item, food: {facts: plain(facts), quantity: 150, unit: 'g'}}};
  const draft = await api.preparePlannedMealIntake(user, item, row.date);
  assert.deepEqual(plain(draft.food.facts), facts); assert.equal(draft.food.quantity, 150);
  item.item.food.quantity = 50; item.item.food.facts.nutrients.kcal = 999;
  assert.equal(draft.food.quantity, 150); assert.equal(draft.food.facts.nutrients.kcal, 130);
});

test('catalog marking snapshots the selected portion locally and makes no ingredient lookup calls', async () => {
  const {api, state} = setup(); state.failLookup = true;
  const recipe = mealCatalogApi.mealTemplateRecipe('apple-peanut-snack', 'Snack', 1.5);
  const item = {...row, item: {...row.item, recipe, label: 'Apple and peanut butter'}};
  const draft = await api.preparePlannedMealIntake(user, item, row.date);
  assert.deepEqual(state.lookups, []);
  assert.equal(draft.food.mealSlot, 'snack'); assert.equal(draft.food.quantity, 1); assert.equal(draft.food.unit, 'serving');
  assert.equal(draft.food.facts.nutrients.kcal, 364.65);
  assert.equal(draft.food.facts.source.kind, 'recipe_estimate');
  state.failProgress = true;
  await assert.rejects(() => api.savePlannedMealIntake(draft), /Intake saved/);
  state.failProgress = false;
  await api.savePlannedMealIntake(draft);
  assert.equal(state.rows.size, 1);
});
test('failed completion retries the exact intake once and then returns the persisted done receipt', async () => {
  const {api, state} = setup(); const draft = await api.preparePlannedMealIntake(user, row, row.date);
  state.failProgress = true; await assert.rejects(() => api.savePlannedMealIntake(draft), /Intake saved/);
  state.failProgress = false; const receipt = await api.savePlannedMealIntake(draft);
  assert.equal(state.rows.size, 1); assert.equal(receipt.progress.status, 'done');
  assert.deepEqual(state.calls[0].payload, state.calls[2].payload);
  assert.deepEqual(state.calls.map(call => call.name), ['log_food_entry', 'save_plan_progress', 'log_food_entry', 'save_plan_progress']);
});
test('an account switch or unverifiable intake receipt prevents the progress mutation', async () => {
  for (const field of ['switchOnIntake', 'invalidReceipt']) {
    const {api, state} = setup(); const draft = await api.preparePlannedMealIntake(user, row, row.date); state[field] = true;
    await assert.rejects(() => api.savePlannedMealIntake(draft)); assert.equal(state.calls.length, 1); assert.equal(state.calls[0].token, `Bearer ${user}`);
  }
  const {api, state} = setup(); const draft = await api.preparePlannedMealIntake(user, row, row.date); state.user = other;
  await assert.rejects(() => api.savePlannedMealIntake(draft), /account changed/); assert.equal(state.calls.length, 0);
});

const recipe = {servings: 2, portion_servings: 1, ingredients: [{food_id: 'test:1', amount: 200, unit: 'g', state: 'cooked'}]};
test('resolved recipe intake uses verified portion facts and recovers its original snapshot after a lost completion', async () => {
  const {api, state} = setup(); const planned = {...row, item: {...row.item, recipe: {...recipe, mode: 'home', slot: 'Lunch'}}};
  const first = await api.preparePlannedMealIntake(user, planned, row.date);
  assert.equal(first.food.facts.source.kind, 'recipe_estimate'); assert.equal(first.food.facts.nutrients.kcal, 130); assert.equal(first.food.facts.nutrients.fatG, null);
  state.failProgress = true; await assert.rejects(() => api.savePlannedMealIntake(first), /Intake saved/);
  state.lookupFacts = {...facts, nutrients: {...facts.nutrients, kcal: 999}};
  const recovered = await api.preparePlannedMealIntake(user, planned, row.date);
  assert.deepEqual(plain(recovered), plain(first)); assert.deepEqual(state.lookups, ['test:1']);
  state.failProgress = false; await api.savePlannedMealIntake(recovered); assert.equal(state.rows.size, 1);
  assert.ok(state.reads.every(read => read.filters.user_id === user && read.token === `Bearer ${user}`));
});
test('failed prior-intake read or ingredient lookup never silently substitutes unknown intake', async () => {
  const planned = {...row, item: {...row.item, recipe: {...recipe, mode: 'home', slot: 'Lunch'}}};
  for (const mode of ['readError', 'failLookup']) {
    const {api, state} = setup(); state[mode] = true;
    await assert.rejects(() => api.preparePlannedMealIntake(user, planned, row.date)); assert.equal(state.calls.length, 0);
  }
});
test('recipe facts use exact linked food, quantity basis and portion; missing values stay unknown', () => {
  const result = recipeApi.recipeNutrition('TEST recipe', recipe, new Map([['test:1', facts]]));
  assert.equal(result.available, true); assert.equal(result.facts.nutrients.kcal, 130); assert.equal(result.facts.nutrients.proteinG, 3); assert.equal(result.facts.nutrients.fatG, null);
  assert.equal(nutrition.validateNutritionFacts(result.facts), true);
  for (const mismatch of [{...facts, state: 'raw'}, {...facts, serving: {...facts.serving, unit: 'ml'}}, {...facts, foodId: 'test:2'}]) {
    const value = recipeApi.recipeNutrition('TEST recipe', recipe, new Map([['test:1', mismatch]])); assert.equal(value.available, false); assert.equal(value.facts.nutrients.kcal, null);
  }
});
test('unlinked ingredient prevents a known subtotal from appearing as complete recipe facts', () => {
  const result = recipeApi.recipeNutrition('TEST recipe', {...recipe, ingredients: [...recipe.ingredients, {...recipe.ingredients[0], food_id: null}]}, new Map([['test:1', facts]]));
  assert.equal(result.matched, 1); assert.equal(result.total, 2); assert.equal(result.available, false); assert.equal(result.facts.nutrients.kcal, null);
});
const profileApi = evaluate('../src/lib/nutrition-profile.ts', {'./onboarding-profile': {answersFromProfile: value => value ?? {}}});
test('nutrition setup reuses valid onboarding fields and goals without inferring equation sex or daily PAL', () => {
  const defaults = profileApi.nutritionProfileDefaults({age: '32', height_cm: '175', weight_kg: '80', gender: 'Man', active_days: '5', daily_movement: 'Mostly seated', goal: 'lose weight gently', diet: 'vegetarian', food_allergies: 'peanuts'});
  assert.equal(defaults.age, '32'); assert.equal(defaults.weight, '80'); assert.equal(defaults.goal, 'manage_weight');
  assert.match(defaults.preferences, /peanuts/); assert.equal(defaults.sex, undefined); assert.equal(defaults.activity, undefined);
  const invalid = profileApi.nutritionProfileDefaults({age: '18', height_cm: '0', weight_kg: 'not provided'});
  assert.equal(invalid.age, ''); assert.equal(invalid.height, ''); assert.equal(invalid.weight, '');
});

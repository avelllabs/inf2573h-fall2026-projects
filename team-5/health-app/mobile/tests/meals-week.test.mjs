import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { mealCatalogApi } from './helpers/meal-catalog.mjs';

function evaluate(relative, dependencies = {}) {
  const module = { exports: {} };
  const source = fs.readFileSync(new URL(relative, import.meta.url), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true } }).outputText;
  vm.runInNewContext(code, { module, exports: module.exports, require(name) {
    if (!(name in dependencies)) throw new Error(`Unexpected dependency: ${name}`);
    return dependencies[name];
  } });
  return module.exports;
}
const nutrition = evaluate('../../shared/nutrition.ts');
const progress = evaluate('../src/lib/nutrition-progress.ts');
const recipes = evaluate('../../shared/recipes.ts');
const calendar = evaluate('../src/lib/journal-data.ts');
const dashboard = evaluate('../src/lib/plan-dashboard.ts', { './journal-data': calendar });
const weekly = evaluate('../src/lib/week-planning.ts', { './journal-data': calendar, './plan-dashboard': dashboard });
const slots = evaluate('../src/lib/meal-slots.ts');
const editor = evaluate('../src/lib/meal-editor.ts', { '../../../shared/recipes': recipes });
const meals = evaluate('../src/lib/meals-week.ts', { '../../../shared/meal-catalog': mealCatalogApi, '../../../shared/nutrition': nutrition, './journal-data': calendar, './plan-dashboard': dashboard, './week-planning': weekly, './meal-editor': editor, './meal-slots': slots });

// Child mode for the time-zone check below: print the calendar result in this process's TZ and stop before any test is registered.
if (process.env.MEALS_WEEK_TZ_CHILD) {
  process.stdout.write(JSON.stringify(['2026-03-08', '2026-11-01'].map(date => [meals.mealWeekDays([], date).map(day => day.date), meals.replanDraft('en', date, []).split(' ').slice(5, 7).join(' ')])));
  process.exit(0);
}

const plain = value => JSON.parse(JSON.stringify(value));
const ingredient = (name, amount, unit, extra = {}) => ({ name, amount, unit, state: 'raw', kind: 'ingredient', food_id: null, ...extra });
const quantified = (extra = {}) => ({ schema_version: 1, mode: 'home', slot: 'Lunch', source: 'manual', servings: 4, portion_servings: 1,
  ingredients: [ingredient('TEST rice', 400, 'g'), ingredient('TEST stock', 200, 'ml', { state: 'as_sold' }), ingredient('TEST salt', 4, 'g', { state: 'as_sold', kind: 'seasoning' })],
  steps: ['TEST rinse.', 'TEST simmer.'], notes: '', ...extra });
const eatingOut = () => ({ ...quantified(), mode: 'out', ingredients: [], steps: [] });
const facts = (nutrients = {}, serving = { amount: 100, unit: 'g', household: null }) => ({ schemaVersion: 1, foodId: 'cnf:TEST', name: 'TEST yogurt', brand: null, barcode: null, serving, state: 'as_sold',
  nutrients: { ...Object.fromEntries(nutrition.NUTRIENT_KEYS.map(key => [key, null])), kcal: 60, proteinG: 10, carbsG: 4, fatG: 1, ...nutrients },
  source: { kind: 'cnf', reference: 'TEST synthetic', retrievedAt: null }, notes: null });
let sequence = 0;
const meal = (date, item = {}, extra = {}) => {
  const id = extra.id ?? `plan-${++sequence}`;
  return { plan: { id, kind: 'meal', version: extra.version ?? 2, title: `Plan ${id}`, deleted_at: extra.deleted ?? null, structured_payload: null }, index: extra.index ?? 0, date,
    item: { label: `TEST meal ${id}`, day: date ?? 'Monday', details: '', minutes: null, ...item }, progress: extra.progress };
};
const workout = date => ({ plan: { id: `workout-${date}`, kind: 'workout', version: 1, title: 'TEST run', deleted_at: null }, index: 0, date, item: { label: 'TEST breakfast run', day: date, details: '', minutes: 20 } });

test('the meal week is Monday–Sunday around the chosen date and counts only active dated meals', () => {
  const rows = [meal('2026-10-12'), meal('2026-10-12'), meal('2026-10-18'), meal('2026-10-19'), meal('2026-10-11'), meal(null), meal('2026-10-14', {}, { deleted: '2026-10-13T00:00:00Z' }), workout('2026-10-13')];
  const before = JSON.stringify(rows);
  const days = plain(meals.mealWeekDays(rows, '2026-10-15'));
  assert.deepEqual(days.map(day => day.date), ['2026-10-12', '2026-10-13', '2026-10-14', '2026-10-15', '2026-10-16', '2026-10-17', '2026-10-18']);
  assert.deepEqual(days.map(day => day.meals), [2, 0, 0, 0, 0, 0, 1]);
  assert.equal(plain(meals.mealWeekDays(rows, '2027-01-03'))[0].date, '2026-12-28');
  for (const invalid of ['Monday', '2026-02-29', '']) assert.deepEqual(plain(meals.mealWeekDays(rows, invalid)), []);
  assert.equal(JSON.stringify(rows), before);
});

test('a day groups meals by the slot that was written, keeps unknown slots in Other and never guesses from time', () => {
  const day = '2026-10-15';
  const rows = [
    meal(day, { label: 'TEST bowl', recipe: quantified({ slot: 'Dinner' }) }),
    meal(day, { label: 'TEST yogurt', details: 'Breakfast · 150 g\nTEST brand', food: { quantity: 150, unit: 'g', facts: facts() } }),
    meal(day, { label: 'Lunch salad' }), meal(day, { label: 'TEST mystery', details: 'Eat at 7 pm' }), meal(day, { label: '夜宵 TEST noodles' }),
    meal('2026-10-16', { label: 'Lunch tomorrow' }), meal(day, { label: 'Lunch deleted' }, { deleted: '2026-10-14T00:00:00Z' }), workout(day),
  ];
  const groups = plain(meals.mealsBySlot(rows, day));
  assert.deepEqual(Object.fromEntries(Object.entries(groups).map(([slot, list]) => [slot, list.map(row => row.item.label)])),
    { breakfast: ['TEST yogurt'], lunch: ['Lunch salad'], dinner: ['TEST bowl'], snack: ['夜宵 TEST noodles'], other: ['TEST mystery'] });
});

test('planned nutrition preserves unknown unbound recipes, eating out, text meals and unit mismatches', () => {
  const day = '2026-10-15';
  const rows = [
    meal(day, { food: { quantity: 150, unit: 'g', facts: facts() } }),
    meal(day, { food: { quantity: 1, unit: 'serving', facts: facts({ kcal: 200, proteinG: null }, { amount: 1, unit: 'serving', household: '1 TEST bar' }) } }),
    meal(day, { recipe: quantified() }), meal(day, { recipe: eatingOut() }), meal(day, { label: 'TEST text meal' }),
    meal(day, { food: { quantity: 250, unit: 'ml', facts: facts() } }),
  ];
  const result = meals.plannedNutrition(rows);
  assert.equal(result.labelled, 2);
  assert.equal(result.unknown, 4);
  assert.equal(result.totals.known.kcal, 290);
  assert.equal(result.totals.known.proteinG, 15);
  assert.equal(result.totals.missingCounts.proteinG, 1);
  assert.equal(result.totals.known.fibreG, null);
  assert.equal(meals.plannedFoodNutrients(rows[5]), null, 'millilitres are never read against a gram label');
  const recipeOnly = meals.plannedNutrition([meal(day, { recipe: quantified() })]);
  assert.equal(recipeOnly.labelled, 0);
  assert.equal(recipeOnly.totals.known.kcal, null);
});

test('recipes from plans are distinct by dish, batch, portion, ingredients and steps, with upcoming ones first', () => {
  const today = '2026-10-15';
  const a1 = meal('2026-10-12', { label: 'TEST Rice Bowl', recipe: quantified() }, { id: 'a', index: 0 });
  const a2 = meal('2026-10-16', { label: ' test  rice bowl ', recipe: quantified({ slot: 'Dinner' }) }, { id: 'a', index: 1 });
  const bigger = meal('2026-10-16', { label: 'TEST Rice Bowl', recipe: quantified({ portion_servings: 2 }) });
  const soon = meal(today, { label: 'TEST Oats', recipe: quantified({ slot: 'Breakfast', servings: 1, ingredients: [ingredient('TEST oats', 40, 'g'), ingredient('TEST milk', 250, 'ml')] }) });
  const past = meal('2026-10-10', { label: 'TEST Soup', recipe: quantified() });
  const older = meal('2026-10-01', { label: 'TEST Stew', recipe: quantified() });
  const undated = meal(null, { label: 'TEST Undated', recipe: quantified() });
  const legacy = meal('2026-10-20', { label: 'TEST Beans', details: editor.encodeMeal({ mode: 'home', slot: 'Dinner', ingredients: 'TEST beans, a handful', steps: ['TEST simmer.'], notes: '' }) });
  const excluded = [meal('2026-10-16', { recipe: eatingOut() }), meal('2026-10-16', { food: { quantity: 150, unit: 'g', facts: facts() } }), meal('2026-10-16', { label: 'TEST free text' }),
    meal('2026-10-16', { recipe: quantified() }, { deleted: '2026-10-14T00:00:00Z' }), workout('2026-10-16')];
  const input = [past, a1, undated, legacy, bigger, older, a2, soon, ...excluded];
  const before = JSON.stringify(input);
  const list = meals.planRecipes(input, today);
  assert.deepEqual(plain(list.map(recipe => [recipe.name, recipe.rows.map(row => row.date), recipe.next])), [
    ['TEST Oats', ['2026-10-15'], '2026-10-15'],
    ['TEST Rice Bowl', ['2026-10-12', '2026-10-16'], '2026-10-16'],
    ['TEST Rice Bowl', ['2026-10-16'], '2026-10-16'],
    ['TEST Beans', ['2026-10-20'], '2026-10-20'],
    ['TEST Soup', ['2026-10-10'], null],
    ['TEST Stew', ['2026-10-01'], null],
    ['TEST Undated', [null], null],
  ]);
  assert.deepEqual(plain(list[1].ingredients.map(i => [i.name, i.amount, i.unit, i.state, i.kind])), [['TEST rice', 100, 'g', 'raw', 'ingredient'], ['TEST stock', 50, 'ml', 'as_sold', 'ingredient'], ['TEST salt', 1, 'g', 'as_sold', 'seasoning']]);
  assert.equal(list[1].weight, '101 g + 50 ml');
  assert.equal(list[2].weight, '202 g + 100 ml');
  assert.equal(list[0].weight, '40 g + 250 ml');
  assert.equal(list[3].recipe, null);
  assert.equal(list[3].legacy.ingredients, 'TEST beans, a handful');
  assert.deepEqual(plain(list[3].ingredients), []);
  assert.equal(list[3].weight, '');
  assert.equal(JSON.stringify(input), before);
});

test('the from-today shopping view matches exact plan versions and leaves everything else to the whole list', () => {
  const today = '2026-10-15';
  const lunch = meal(today, { label: 'Lunch TEST bowl', recipe: quantified() }, { id: 'p1', version: 3, index: 0 });
  const dinner = meal('2026-10-17', { label: 'Dinner TEST yogurt', food: { quantity: 150, unit: 'g', facts: facts() } }, { id: 'p1', version: 3, index: 1 });
  const breakfast = meal('2026-10-17', { label: 'Breakfast TEST oats', recipe: quantified({ slot: 'Breakfast' }) }, { id: 'p2', version: 1 });
  const yesterday = meal('2026-10-14', { label: 'Lunch TEST old', recipe: quantified() }, { id: 'p3', version: 1 });
  const done = meal(today, { label: 'Breakfast TEST eaten', recipe: quantified({ slot: 'Breakfast' }) }, { id: 'p4', version: 1, progress: { status: 'done', local_date: today } });
  const text = meal('2026-10-16', { label: 'Lunch TEST text' }, { id: 'p5', version: 1 });
  const out = meal('2026-10-16', { label: 'Dinner TEST out', recipe: { ...eatingOut(), slot: 'Dinner' } }, { id: 'p6', version: 1 });
  const items = [dinner, lunch, breakfast, yesterday, done, text, out, workout(today)];
  const source = (id, version, index, n = 0) => ({ id: `s-${id}-${version}-${index}-${n}`, source_plan_id: id, source_plan_version: version, source_item_index: index, checked: false });
  const rows = [source('p1', 3, 1), source('p1', 3, 0), source('p1', 3, 0, 1), source('p1', 2, 0), source('p3', 1, 0), source('p4', 1, 0), { id: 'manual', source_plan_id: null, source_plan_version: null, source_item_index: null, checked: false }];
  const view = meals.upcomingShopping(rows, items, today);
  assert.deepEqual(plain(view.matched.map(entry => [entry.row.id, entry.meal.item.label])), [['s-p1-3-0-0', 'Lunch TEST bowl'], ['s-p1-3-0-1', 'Lunch TEST bowl'], ['s-p1-3-1-0', 'Dinner TEST yogurt']]);
  assert.equal(view.meals, 2);
  assert.equal(view.other, 4, 'an older plan version, a past meal, a meal marked done and a hand-added item stay in the whole list');
  assert.deepEqual(plain(meals.upcomingMeals(items, today).map(row => row.item.label)), ['Lunch TEST bowl', 'Lunch TEST text', 'Dinner TEST out', 'Breakfast TEST oats', 'Dinner TEST yogurt']);
  const listed = rows.map(row => meals.shoppingSourceKey(row)).filter(Boolean);
  assert.deepEqual(plain(meals.shoppingCandidates(items, today, listed).map(row => row.item.label)), ['Breakfast TEST oats']);
  assert.deepEqual(plain(meals.shoppingCandidates(items, today, [...listed, 'p2:1:0'])), []);
  assert.deepEqual(plain(meals.shoppingCandidates(items, today, []).map(row => row.item.label)), ['Lunch TEST bowl', 'Breakfast TEST oats', 'Dinner TEST yogurt']);
  assert.deepEqual(plain(meals.upcomingMeals(items, 'not-a-date')), []);
});

test('coach drafts name the exact day, week and current slots without adding numbers', () => {
  const day = '2026-10-15';
  const rows = [meal(day, { label: 'TEST oats', recipe: quantified({ slot: 'Breakfast' }) }), meal(day, { label: 'TEST mystery' }), meal('2026-10-16', { label: 'TEST tomorrow lunch' })];
  const en = meals.replanDraft('en', day, rows);
  for (const part of ['Thursday 2026-10-15', 'week of 2026-10-12 to 2026-10-18', 'Breakfast: TEST oats', 'Lunch: nothing yet', 'Snack: nothing yet', 'Other: TEST mystery', 'draft before anything is saved']) assert(en.includes(part), part);
  assert(!en.includes('TEST tomorrow lunch'));
  assert.doesNotMatch(en, /kcal|\d+ ?g\b/);
  const zh = meals.replanDraft('zh', day, rows);
  for (const part of ['2026-10-15（周四）', '早餐：TEST oats', '午餐：暂无', '其他：TEST mystery']) assert(zh.includes(part), part);
  assert.equal(meals.replanDraft('en', 'Thursday', rows), '');
  assert(meals.recipesDraft('en', day, ['TEST oats', ' TEST oats ', 'TEST bowl']).includes('week of 2026-10-12 to 2026-10-18. Recipes already in my plans: TEST oats, TEST bowl.'));
  assert(!meals.recipesDraft('en', day, []).includes('Recipes already'));
  assert(meals.recipesDraft('zh', day, ['TEST oats']).includes('计划里已有的菜谱：TEST oats。'));
});

test('meal weeks and draft weekdays stay calendar-based through Toronto DST and extreme time zones', () => {
  const env = { ...process.env, MEALS_WEEK_TZ_CHILD: '1' };
  delete env.NODE_TEST_CONTEXT;
  for (const timezone of ['America/Toronto', 'Pacific/Kiritimati', 'Pacific/Pago_Pago', 'UTC']) {
    const result = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], { encoding: 'utf8', env: { ...env, TZ: timezone } });
    assert.equal(result.status, 0, `${timezone}: ${result.stderr}`);
    const [[spring, springDay], [fall, fallDay]] = JSON.parse(result.stdout);
    assert.deepEqual(spring, ['2026-03-02', '2026-03-03', '2026-03-04', '2026-03-05', '2026-03-06', '2026-03-07', '2026-03-08']);
    assert.deepEqual(fall, ['2026-10-26', '2026-10-27', '2026-10-28', '2026-10-29', '2026-10-30', '2026-10-31', '2026-11-01']);
    assert.equal(springDay, 'Sunday 2026-03-08');
    assert.equal(fallDay, 'Sunday 2026-11-01');
  }
});

function loadComponent({ language = 'en', nutritionDay, nutritionTarget = null } = {}) {
  const pressables = [], buttons = [], effects = [], calls = [];
  const states = []; let cursor = 0;
  const statefulReact = { ...React, useState(initial) {
    const index = cursor++;
    if (!(index in states)) states[index] = typeof initial === 'function' ? initial() : initial;
    return [states[index], update => { states[index] = typeof update === 'function' ? update(states[index]) : update; }];
  } };
  const block = tag => function Block({ children, accessibilityLabel, style }) { const display=[style].flat(Infinity).filter(Boolean).findLast(value=>value.display)?.display; return React.createElement(tag, { 'aria-label': accessibilityLabel, ...(display?{style:{display}}:{}) }, children); };
  const motion = { MotionPressable({ children, onPress, accessibilityLabel, accessibilityRole, accessibilityState }) { pressables.push({ label: accessibilityLabel, role: accessibilityRole, state: accessibilityState, onPress }); return React.createElement('button', { 'aria-label': accessibilityLabel }, children); } };
  const theme = { typography: { display: 'Georgia' }, useAppTheme: () => ({ styles: {}, colors: {}, scheme: 'light' }), useThemeStyles: factory => factory({}, 48) };
  const nutritionProgress = evaluate('../src/components/NutritionProgress.tsx', {
    react: statefulReact, 'react-native': { StyleSheet: { create: value => value }, View: block('div'), Text: block('span') },
    '../lib/nutrition-progress': progress, '../theme': theme,
    '../lib/i18n': { useI18n: () => ({ t: (en, zh) => language === 'en' ? en : zh }) },
    './NutritionFactsTable': { nutrientAmount: value => value == null ? '—' : String(Math.round(value * 100) / 100) },
  });
  const dateRail = evaluate('../src/components/DateRail.tsx', { react: statefulReact,
    'react-native': { StyleSheet: { create: value => value }, ScrollView: block('div'), View: block('div'), Text: block('span') },
    'react-native-svg': { __esModule: true, default: block('svg'), Path: () => null }, './MotionPressable': motion,
    '../lib/journal-data': calendar, '../lib/plan-dashboard': dashboard, '../lib/week-planning': weekly, '../theme': theme,
  });
  const module = evaluate('../src/components/MealsHome.tsx', {
    react: statefulReact,
    'react-native': {
      StyleSheet: { create: value => value, hairlineWidth: 1 }, View: block('div'), Text: block('span'), ActivityIndicator: () => React.createElement('progress'),
    },
    './MotionPressable': motion,
    'expo-router': { useFocusEffect: callback => { effects.splice(0, effects.length, callback); } },
    '../../../shared/meal-catalog': mealCatalogApi, '../../../shared/recipes': recipes, '../lib/plan-dashboard': dashboard, '../lib/journal-data': calendar, '../lib/meal-slots': slots, '../lib/meals-week': meals, '../lib/meal-editor': editor,
    '../lib/nutrition-api': {
      loadNutritionDay: async date => { calls.push(`day:${date}`); return nutritionDay ?? { target: nutritionTarget, foodEntries: [], legacyMeals: [], totals: nutrition.sumNutrients([]) }; },
      loadNutritionTarget: async () => { calls.push('target'); return nutritionTarget; },
      loadShoppingList: async () => { calls.push('shopping'); return []; },
      setShoppingItemChecked: () => assert.fail('Rendering must not check off shopping items'),
      deleteShoppingItem: () => assert.fail('Rendering must not delete shopping items'),
    },
    '../lib/dish-images': { getDishImageId: () => null },
    '../lib/i18n': { useI18n: () => ({ language, locale: language === 'en' ? 'en-CA' : 'zh-CN', t: (en, zh) => language === 'en' ? en : zh }) },
    '../theme': { typography: { display: 'Georgia' }, useAppTheme: () => ({ styles: {}, colors: {} }), useThemeStyles: factory => factory({}, 48) },
    './ui': { Button: ({ title, onPress, disabled }) => { buttons.push({ title, onPress, disabled }); return React.createElement('button', null, title); }, Card: block('div'), Message: ({ text }) => text ? React.createElement('p', null, text) : null, errorText: error => error.message },
    './NutritionFactsTable': { nutrientAmount: value => value == null ? '—' : String(Math.round(value * 100) / 100) },
    './NutritionProgress': nutritionProgress, '../lib/nutrition-progress': progress,
    './MealRecipeDetails': { MealRecipeDetails: () => React.createElement('section', null, 'legacy-recipe-details') },
    './MealLibrary': { MealLibrary: () => React.createElement('section', null, 'meal-library') },
    './DishImage': { DishImage: () => null },
    './ShoppingList': { ShoppingList: () => React.createElement('section', null, 'whole-shopping-list') },
    './DateRail': dateRail,
    './PlanFoodImage': { PlanFoodImage: () => null, hasPlanFoodImage: () => false },
    './PlanMediaCard': { PlanMediaCard: () => null },
  });
  const handlers = { onDate: [], onItem: [], onPlanMeal: [], onAddFood: [], onSetTargets: [], onAskCoach: [], onAddToShopping: [] };
  const callbacks = Object.fromEntries(Object.keys(handlers).map(name => [name, (...args) => handlers[name].push(args)]));
  const runEffects = async () => { const cleanup = effects.map(effect => effect()); await new Promise(resolve => setImmediate(resolve)); cleanup.forEach(stop => stop?.()); };
  return { module, pressables, buttons, calls, handlers, callbacks, runEffects, startRender: () => { cursor = 0; pressables.length=0; buttons.length=0; } };
}
function renderMeals(props = {}, options) {
  const loaded = loadComponent(options);
  const render = () => { loaded.startRender(); return renderToStaticMarkup(React.createElement(loaded.module.MealsHome, { items: [], date: '2026-10-15', today: '2026-10-15', ready: true, busy: false, refreshKey: 0, shoppingAdded: [], ...loaded.callbacks, ...props })); };
  return { ...loaded, html: render(), render };
}
function openNutrition(screen) {
  const disclosure=screen.pressables.find(press=>press.label==='Nutrition details');
  assert.equal(disclosure?.state.expanded,false,'nutrition starts collapsed');
  disclosure.onPress();const html=screen.render();
  assert.equal(screen.pressables.find(press=>press.label==='Nutrition details').state.expanded,true);
  assert(html.includes('style="display:flex"'),'nutrition content is displayed after opening');
  return html;
}

test('daily nutrition opens on demand before meals, and the date rail keeps exact day and slot callbacks', async () => {
  const day = '2026-10-15';
  const oats = meal(day, { label: 'TEST oats', recipe: quantified({ slot: 'Breakfast' }) });
  const yogurt = meal(day, { label: 'Snack TEST yogurt', food: { quantity: 150, unit: 'g', facts: facts() } });
  const screen = renderMeals({ items: [oats, yogurt, meal(day, { label: 'TEST mystery' }), workout(day), meal('2026-10-16', { label: 'Lunch TEST tomorrow' })] });
  const { pressables, buttons, handlers, calls, runEffects } = screen;
  assert(screen.html.includes('style="display:none"'),'initial nutrition content is visually collapsed');
  const html = openNutrition(screen);
  assert(html.indexOf('Daily nutrition') < html.indexOf('TEST oats'), 'expanded nutrition appears before the menu');
  const days = pressables.filter(press => press.role === 'button' && typeof press.state?.selected === 'boolean');
  assert.equal(days.length, 7);
  assert.equal(days.filter(press => press.state.selected).length, 1);
  assert.equal(days[3].label, 'Thursday, October 15, today, 3 planned meals');
  days[6].onPress();
  pressables.find(press => press.label === 'Previous week').onPress();
  pressables.find(press => press.label === 'Next week').onPress();
  assert.deepEqual(handlers.onDate, [['2026-10-18'], ['2026-10-08'], ['2026-10-22']]);
  assert(!pressables.some(press => press.label === 'Return to today'));
  pressables.find(press => press.label?.startsWith('Breakfast, TEST oats,')).onPress();
  assert.equal(handlers.onItem[0][0], oats);
  assert(!pressables.some(press => press.label === 'Plan Breakfast' || press.label === 'Plan Snack'));
  assert(!pressables.some(press => press.label === 'Plan Lunch'), 'empty slots do not add visual noise before the menu');
  pressables.find(press => press.label === 'Add a meal').onPress();
  screen.render();
  pressables.findLast(press => press.label === 'Plan Lunch').onPress();
  pressables.findLast(press => press.label === 'Add a food for Dinner').onPress();
  assert.deepEqual(handlers.onPlanMeal, [[day, 'lunch']]);
  assert.deepEqual(handlers.onAddFood, [[day, 'dinner']]);
  assert(html.includes('Other') && html.includes('TEST mystery'));
  assert(!html.includes('TEST tomorrow'));
  assert(html.includes('1 serving · 101 g + 50 ml'), 'a recipe shows its planned amounts, not calories');
  assert(html.includes('150 g · 90 kcal'), 'a saved food label is scaled to the planned portion');
  buttons.find(button => button.title === 'Ask coach to re-plan').onPress();
  assert(handlers.onAskCoach[0][0].includes('Thursday 2026-10-15'));
  assert.deepEqual([handlers.onAddToShopping, handlers.onSetTargets], [[], []]);
  await runEffects();
  assert.deepEqual(calls, [`day:${day}`]);
});

test('an empty menu plans only the selected meal and preserves the chosen date', () => {
  const screen = renderMeals({ date: '2026-10-23' });
  assert.equal(screen.buttons.filter(button => /^Plan (breakfast|lunch|dinner|snack)$/.test(button.title)).length, 1);
  assert.equal(screen.pressables.find(press => press.role === 'radio' && press.label === 'Lunch').state.checked, true);
  screen.pressables.find(press => press.role === 'radio' && press.label === 'Dinner').onPress();
  screen.render();
  assert.deepEqual(screen.handlers.onPlanMeal, [], 'choosing a meal never creates a plan');
  screen.buttons.findLast(button => button.title === 'Plan dinner').onPress();
  screen.pressables.findLast(press => press.label === 'Add a food for Dinner').onPress();
  assert.deepEqual(screen.handlers.onPlanMeal, [['2026-10-23', 'dinner']]);
  assert.deepEqual(screen.handlers.onAddFood, [['2026-10-23', 'dinner']]);
  assert.deepEqual(screen.handlers.onAskCoach, [], 'choosing or planning locally never sends to the coach');
});

test('planned meals offer explicit eaten recording per item, with completion and future-date guards', () => {
  const date = '2026-10-15', called = [];
  const lunch = meal(date, {label: 'Lunch TEST plate', recipe: quantified({slot: 'Lunch'})});
  const snack = meal(date, {label: 'Snack TEST yogurt', food: {quantity: 150, unit: 'g', facts: facts()}});
  const screen = renderMeals({items: [lunch, snack], onMarkEaten: row => called.push(row)});
  assert.deepEqual(called, [], 'rendering a plan never logs food');
  assert.equal(screen.pressables.some(press => press.label === 'Add a food for Lunch'), false);
  screen.pressables.find(press => press.label === 'Mark Lunch TEST plate as eaten').onPress();
  assert.deepEqual(called, [lunch]); assert.match(screen.html, /Nutrition unavailable/);
  const done = renderMeals({items: [{...lunch, progress: {status: 'done', local_date: date}}], onMarkEaten: row => called.push(row)});
  assert.equal(done.pressables.find(press => press.label === 'Lunch TEST plate, eaten').state.disabled, true);
  const future = renderMeals({items: [{...lunch, date: '2026-10-16'}], date: '2026-10-16', onMarkEaten: row => called.push(row)});
  assert.equal(future.pressables.some(press => press.label?.startsWith('Mark ')), false);
  const busy = renderMeals({items: [lunch], busy: true, onMarkEaten: row => called.push(row)});
  assert.equal(busy.pressables.find(press => press.label === 'Mark Lunch TEST plate as eaten').state.disabled, true);
});

test('a future day reads the saved target only, and unready plans hide stale names and empty-slot actions', async () => {
  const screen = renderMeals({ date: '2026-10-20', ready: false, items: [meal('2026-10-20', { label: 'Lunch TEST stale' })] });
  const { html, pressables, buttons, calls, runEffects } = screen;
  assert(!html.includes('TEST stale'));
  assert(html.includes('Loading planned meals'));
  assert(!pressables.some(press => /^Plan |^Add a food/.test(press.label ?? '')));
  assert(!pressables.some(press => / planned meals/.test(press.label ?? '')), 'day counts are not announced before plans load');
  assert.equal(buttons.find(button => button.title === 'Ask coach to re-plan').disabled, true);
  assert(pressables.some(press => press.label === 'Return to today'));
  await runEffects();
  assert.deepEqual(calls, ['target']);
});

test('synthetic meal previews do not read nutrition or shopping from the account', async () => {
  for (const initialSegment of ['week', 'shopping']) {
    const screen = renderMeals({ preview: true, initialSegment });
    await screen.runEffects();
    screen.render();
    assert.deepEqual(screen.calls, []);
  }
});

test('synthetic meal macros are immediate and target details open without account reads', async () => {
  const recipe = mealCatalogApi.mealTemplateRecipe('apple-peanut-snack', 'Snack');
  const planned = meal('2026-10-15', {label: 'Apple and peanut butter', recipe});
  const screen = renderMeals({preview: true, previewTarget: {kcal: 2100, protein_g: 120, carbs_g: 270, fat_g: 60}, items: [planned]});
  assert(screen.html.includes('243 kcal · P 6 g · C 30.4 g · F 13.2 g'));
  const html=openNutrition(screen);
  assert(html.includes(' / 2100 kcal<') && html.includes(' / 120 g<'));
  assert(html.includes('Sample daily goal · not a personal recommendation'));
  assert(!html.includes('Your saved daily goal'));
  assert.equal(meals.plannedNutrition([planned]).unknown, 0);
  assert.equal(meals.plannedNutrition([planned]).totals.known.kcal, 243.1);
  await screen.runEffects(); assert.deepEqual(screen.calls, []);
});

test('missing daily targets offer setup without inventing a goal', async () => {
  const screen = renderMeals({preview: true});
  const html=openNutrition(screen);
  assert(html.includes('No daily goal yet.'));
  assert(!html.includes('2000'));
  screen.buttons.find(button => button.title === 'Get target suggestions').onPress();
  assert.deepEqual(screen.handlers.onSetTargets, [[]]);
});

test('compact meal rounding distinguishes a tiny known amount from zero and an unknown macro', () => {
  const row = meal('2026-10-15', {food: {quantity: 100, unit: 'g', facts: facts({kcal: 0.4, proteinG: 0.04, carbsG: 0, fatG: null})}});
  const screen = renderMeals({preview: true, items: [row]});
  assert(screen.html.includes('&lt;1 kcal · P &lt;0.1 g · C 0 g · F — g'));
});

test('a host-owned shopping action opens the same local list without mounting account shopping', async () => {
  let opened = 0;
  const screen = renderMeals({ preview: true, onOpenShopping: () => { opened++; } });
  const action = screen.pressables.find(press => press.label === 'Shopping');
  assert.equal(action.role, 'button');
  action.onPress();
  await screen.runEffects();
  const html = screen.render();
  assert.equal(opened, 1);
  assert(!html.includes('Upcoming meals') && !html.includes('whole-shopping-list'));
  assert.deepEqual(screen.calls, []);
});

test('planned nutrient display preserves unknown and known zero, and marks only partial subtotals', async () => {
  const day = '2026-10-15', target = { kcal: 2000, protein_g: 100, carbs_g: 250, fat_g: 60 };
  const known = values => meal(day, { food: { quantity: 100, unit: 'g', facts: facts(values) } });
  const cases = [
    { rows: [], calories: '—', protein: '—', partial: false },
    { rows: [meal(day, { recipe: quantified() })], calories: '—', protein: '—', partial: false },
    { rows: [known({ kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 })], calories: '0', protein: '0', partial: false },
    { rows: [known({ kcal: 100, proteinG: 10 }), meal(day, { recipe: quantified() })], calories: '100+', protein: '10+', partial: true },
    { rows: [known({ kcal: 100, proteinG: 10 }), known({ kcal: 100, proteinG: null })], calories: '200', protein: '10+', partial: true },
    { rows: [known({ kcal: null, proteinG: null })], calories: '—', protein: '—', partial: false },
  ];
  for (const item of cases) {
    const screen = renderMeals({ items: item.rows }, { nutritionTarget: target });
    await screen.runEffects();
    screen.render();const html = openNutrition(screen);
    assert(html.includes(' / 2000 kcal<') && html.includes(' / 100 g<'), 'saved targets and units are visible after opening nutrition details');
    assert(html.includes(`>${item.calories} kcal<`), `${item.calories}: ${html}`);
    assert(html.includes(`>${item.protein} g<`), `${item.protein}: ${html}`);
    assert.equal(html.includes('+ known subtotal'), item.partial);
    assert.equal(html.includes('at least'), item.partial);
  }
});

test('explicit synthetic recorded intake drives preview progress only for its matching day', async () => {
  const date = '2026-10-15', totals = nutrition.sumNutrients([facts({ kcal: 2200, proteinG: 110 }).nutrients]);
  const previewTarget = { kcal: 2000, protein_g: 100, carbs_g: 250, fat_g: 60 };
  const screen = renderMeals({ preview: true, previewTarget, previewIntake: { date, totals } });
  await screen.runEffects();
  screen.render();const html = openNutrition(screen);
  assert(html.includes('200 kcal over goal') && html.includes('10 g over goal'));
  assert.deepEqual(screen.calls, [], 'preview intake does not read an account');
  for (const props of [{ preview: true, previewTarget, previewIntake: { date: '2026-10-14', totals } }, { preview: false, previewTarget, previewIntake: { date, totals } }]) {
    const other = renderMeals(props); await other.runEffects();
    other.render();assert(!openNutrition(other).includes('200 kcal over goal'), 'another date or a real account must not use synthetic intake');
  }
});

test('food diary macro gaps get a subtotal marker even when calories are complete', async () => {
  const totals = nutrition.sumNutrients([facts({ kcal: 100, proteinG: 10 }).nutrients, facts({ kcal: 200, proteinG: null }).nutrients]);
  const screen = renderMeals({}, { nutritionDay: { target: null, totals, foodEntries: [], legacyMeals: [] } });
  await screen.runEffects();
  screen.render();const collapsed = openNutrition(screen);
  assert(collapsed.includes('Logged · 300 kcal'));
  assert(!collapsed.includes('Logged macros'));
  screen.pressables.findLast(press => press.label === 'Recorded intake details').onPress();
  const html = screen.render();
  assert(html.includes('Logged macros · protein 10+ g'));
  assert(html.includes('+ known subtotal'));
  assert(!html.includes('300+ kcal'));
});

test('Recipes lists distinct planned home recipes without calories, keeps ideas separate and asks the coach only on tap', () => {
  const rows = [meal('2026-10-16', { label: 'TEST Rice Bowl', recipe: quantified() }), meal('2026-10-18', { label: 'TEST Rice Bowl', recipe: quantified() }), meal('2026-10-16', { label: 'TEST yogurt', food: { quantity: 150, unit: 'g', facts: facts() } })];
  const { html, pressables, buttons, handlers } = renderMeals({ initialSegment: 'recipes', items: rows });
  assert(html.includes('1 serving · 101 g + 50 ml'));
  assert(html.includes('Fri, Oct 16 · Lunch · +1 more'));
  assert(html.includes('meal-library'));
  assert(!html.includes('TEST yogurt'), 'a packaged food is not a recipe');
  assert.doesNotMatch(html, /kcal/);
  assert.equal(pressables.find(press => press.label?.startsWith('TEST Rice Bowl,')).state.expanded, false);
  assert(!buttons.some(button => /shopping/i.test(button.title)));
  buttons.find(button => button.title === 'Plan with coach').onPress();
  assert(handlers.onAskCoach[0][0].includes('Recipes already in my plans: TEST Rice Bowl.'));
  assert.deepEqual(handlers.onAddToShopping, []);
});

test('an opened plan recipe shows planned-portion amounts and steps, and adds an upcoming occurrence only on tap', () => {
  const rows = [0, 1, 2].map(index => meal(['2026-10-12', '2026-10-16', '2026-10-18'][index], { label: 'TEST Rice Bowl', recipe: quantified() }, { id: 'r', version: 2, index }));
  const [recipe] = meals.planRecipes(rows, '2026-10-15');
  const { module, buttons, handlers, callbacks } = loadComponent();
  const html = renderToStaticMarkup(React.createElement(module.RecipeCard, { recipe, today: '2026-10-15', open: true, onToggle() {}, busy: false, shoppingAdded: ['r:2:2'], onItem: callbacks.onItem, onAddToShopping: callbacks.onAddToShopping }));
  for (const part of ['TEST rice', '100 g', '50 ml', 'Seasonings', '1 g', 'TEST rinse.', 'TEST simmer.', '101 g + 50 ml']) assert(html.includes(part), part);
  assert.doesNotMatch(html, /kcal|400 g|200 ml/);
  assert.deepEqual(buttons.map(button => [button.title, button.disabled]), [['Add ingredients for Fri, Oct 16 · Lunch', false], ['Added to shopping list', true]]);
  buttons[0].onPress();
  assert.equal(handlers.onAddToShopping[0][0], rows[1]);
});

test('Shopping defaults to items for meals from today on, keeps the whole list one tap away and writes nothing on load', async () => {
  const { html, pressables, calls, runEffects } = renderMeals({ initialSegment: 'shopping', items: [meal('2026-10-15', { label: 'Lunch TEST bowl', recipe: quantified() })] });
  assert(html.includes('Upcoming meals'));
  assert(!html.includes('whole-shopping-list'));
  assert.deepEqual(plain(pressables.filter(press => press.role === 'tab').map(press => press.state.selected)), [false, false, true, true, false]);
  await runEffects();
  assert.deepEqual(calls, ['shopping']);
});

test('both languages render the three segments and slot names', () => {
  const zh = renderMeals({}, { language: 'zh' }).html;
  for (const part of ['菜单', '食谱', '购物', '早餐', '午餐', '晚餐', '加餐', '请教练重新安排']) assert(zh.includes(part), part);
  const en = renderMeals().html;
  for (const part of ['Menu', 'Recipes', 'Shopping', 'Breakfast', 'Ask coach to re-plan']) assert(en.includes(part), part);
});

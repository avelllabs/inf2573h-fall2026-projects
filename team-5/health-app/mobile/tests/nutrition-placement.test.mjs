import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

function evaluate(relative, dependencies) {
  const module = { exports: {} };
  const source = fs.readFileSync(new URL(relative, import.meta.url), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true } }).outputText;
  vm.runInNewContext(code, { module, exports: module.exports, require(name) {
    if (!(name in dependencies)) throw new Error(`Unexpected dependency: ${name}`);
    return dependencies[name];
  } });
  return module.exports;
}
const box = ({ children }) => React.createElement('div', null, children);
const ui = { Button: ({ title }) => React.createElement('button', null, title), Card: box, Field: () => null, Message: () => null, errorText: String };
const i18n = { useI18n: () => ({ t: value => value, language: 'en' }) };
const theme = { useAppTheme: () => ({ styles: { button: { minHeight: 48 } }, colors: {} }) };
const native = { Text: box, View: box, ActivityIndicator: () => null, Pressable: box, KeyboardAvoidingView: box, ScrollView: box, Platform: { OS: 'web' }, Linking: {} };
const factsTable = { nutrientAmount: value => value == null ? '—' : String(value), NutritionFactsTable: () => null };

test('the Plans nutrition card reads goals without requesting actual intake', async () => {
  const effects = []; const calls = [];
  const { NutritionPlanningCard } = evaluate('../src/components/NutritionPlanningCard.tsx', {
    react: React, 'react-native': native,
    'expo-router': { router: {}, useFocusEffect: callback => effects.push(callback) },
    '../lib/nutrition-api': { loadNutritionTarget: async () => { calls.push('goal'); return null; }, loadNutritionDay: () => assert.fail('Planning must not load daily intake') },
    '../lib/i18n': i18n, '../theme': theme, './ui': ui, './NutritionFactsTable': factsTable,
  });
  const html = renderToStaticMarkup(React.createElement(NutritionPlanningCard));
  const cleanup = effects.map(effect => effect());
  await new Promise(resolve => setImmediate(resolve));
  cleanup.forEach(stop => stop?.());
  assert.deepEqual(calls, ['goal']);
  assert.match(html, /Get target suggestions/);
  assert.doesNotMatch(html, /Recorded intake|Food diary/);
});

for (const [name, params, expected, expectedSlot = 'breakfast'] of [
  ['legacy target link', { section: 'targets' }, ['goal']],
  ['planning food lookup', { section: 'search', context: 'plan' }, ['custom']],
  ['shopping link', { section: 'shopping' }, []],
  ['daily food lookup', { section: 'search', context: 'day', date: '2026-10-12' }, ['day:2026-10-12', 'custom']],
  ...['breakfast', 'lunch', 'dinner', 'snack'].map(slot => [`planning ${slot} lookup`, { section: 'search', context: 'plan', slot }, ['custom'], slot]),
  ['unknown meal slot link', { section: 'search', context: 'plan', slot: 'unexpected' }, ['custom']],
  ['repeated meal slot parameter', { section: 'search', context: 'plan', slot: ['lunch', 'dinner'] }, ['custom']],
]) test(`${name} loads only the data needed for its context`, async () => {
  const effects = []; const calls = [];
  const { default: Screen } = evaluate('../src/features/NutritionScreen.tsx', {
    react: React, 'react-native': native, 'react-native-safe-area-context': { SafeAreaView: box },
    'expo-router': { router: {}, useFocusEffect: callback => effects.push(callback), useLocalSearchParams: () => params },
    '../../../shared/nutrition': { validLocalDate: value => /^\d{4}-\d{2}-\d{2}$/.test(value) },
    '../lib/journal-data': { localDate: () => '2026-10-12' }, '../lib/plan-dashboard': {},
    '../lib/nutrition-api': {
      loadNutritionTarget: async () => { calls.push('goal'); return null; },
      loadNutritionDay: async date => { calls.push(`day:${date}`); return null; },
      loadCustomFoods: async () => { calls.push('custom'); return []; },
    },
    '../lib/food-search': {}, '../lib/i18n': i18n, '../theme': theme, '../components/ui': ui,
    '../components/MotionPressable': { MotionPressable: box },
    '../components/navigation/NavigationSymbol': { NavigationSymbol: () => null },
    '../components/NutritionSummaryCard': { NutritionSummaryCard: () => null },
    '../components/NutritionTargetEditor': { NutritionTargetEditor: () => null },
    '../components/FoodPortionEditor': { FoodPortionEditor: () => null, mealSlots: ['breakfast', 'lunch', 'dinner', 'snack'] },
    '../components/FoodBarcodeScanner': {}, '../components/CustomFoodEditor': {},
    '../components/ShoppingList': { ShoppingList: () => null },
    '../components/NutritionFactsTable': factsTable, '../components/CoachActivity': {},
  });
  const content = Screen();
  assert.equal(content.props.initialSlot, expectedSlot, 'validated route slot reaches the food editor state initializer');
  assert(content.key.endsWith(`:${expectedSlot}`), 'a different requested meal slot remounts the editor state');
  const html = renderToStaticMarkup(content);
  const cleanup = effects.map(effect => effect());
  await new Promise(resolve => setImmediate(resolve));
  cleanup.forEach(stop => stop?.());
  assert.deepEqual(calls, expected);
  if (params.context === 'day') assert.match(html, /Add food/);
  else assert.doesNotMatch(html, /<button>Food diary<\/button>|<div>Add food<\/div>/);
});

for (const mode of ['plan', 'entry', undefined]) test(`food confirmation preserves ${mode ?? 'legacy daily'} intent without saving on mount`, () => {
  const { FoodPortionEditor } = evaluate('../src/components/FoodPortionEditor.tsx', {
    react: React, 'react-native': native, 'expo-crypto': { randomUUID: () => 'synthetic-id' }, 'expo-router': { router: {} },
    '../../../shared/nutrition': { scaleNutrients: () => ({}), validLocalDate: () => true }, '../../../shared/recipes': { recipeStateLabel: () => 'Raw' },
    '../lib/nutrition-api': { logFoodEntry: () => assert.fail('Rendering must not record food') },
    '../lib/api': { savePlan: () => assert.fail('Rendering must not save a plan') },
    '../lib/food-submission': {}, '../lib/i18n': i18n, '../theme': theme, './ui': ui, './NutritionFactsTable': factsTable,
    './MotionPressable': { MotionPressable: box },
  });
  const html = renderToStaticMarkup(React.createElement(FoodPortionEditor, {
    detail: { food: { name: 'Synthetic oats', state: 'raw', serving: { amount: 100, unit: 'g' }, source: { kind: 'test', reference: 'synthetic' } }, servings: [], warnings: [], provenance: null },
    date: '2026-10-12', slot: 'breakfast', initialMode: mode, onSaved() {}, onClose() {}, onCopy() {},
  }));
  assert.match(html, mode === 'plan' ? /Confirm &amp; add meal plan/ : /Confirm &amp; log food/);
  assert.doesNotMatch(html, mode === 'plan' ? /Confirm &amp; log food/ : /Confirm &amp; add meal plan/);
});

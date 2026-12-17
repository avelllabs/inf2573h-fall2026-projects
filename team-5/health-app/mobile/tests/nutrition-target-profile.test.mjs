import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import React from 'react';
import ts from 'typescript';
function evaluate(path, dependencies = {}) {
  const module = {exports: {}};
  const code = ts.transpileModule(fs.readFileSync(new URL(path, import.meta.url), 'utf8'), {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true}}).outputText;
  vm.runInNewContext(code, {module, exports: module.exports, AbortController, require: name => {if (!(name in dependencies)) throw new Error(`Unexpected ${name}`); return dependencies[name];}});
  return module.exports;
}
const nutrition = evaluate('../../shared/nutrition.ts');
const advice = evaluate('../../shared/nutrition-advice.ts', {'./nutrition.ts': nutrition});
function nodes(tree) {return !tree || typeof tree !== 'object' ? [] : [tree, ...React.Children.toArray(tree.props?.children).flatMap(nodes)];}
test('onboarding body details can generate a calorie and macro draft, with explicit reference choices and save', async () => {
  const hooks = []; let cursor = 0; const requests = [], saves = []; let saved = 0;
  const stateful = {...React, useState(initial) { const index = cursor++; if (!(index in hooks)) hooks[index] = typeof initial === 'function' ? initial() : initial; return [hooks[index], update => {hooks[index] = typeof update === 'function' ? update(hooks[index]) : update;}]; }, useRef(initial) {const index = cursor++; if (!(index in hooks)) hooks[index] = {current: initial}; return hooks[index];}, useEffect() {}};
  const defaults = {age: '32', height: '175', weight: '80', goal: 'build_muscle', preferences: 'Eating style: vegetarian', dailyMovement: 'Mostly seated'};
  const {NutritionTargetEditor} = evaluate('../src/components/NutritionTargetEditor.tsx', {
    react: stateful, 'react-native': {Linking: {}, Text: 'Text', View: 'View'}, './MotionPressable': {MotionPressable: 'Pressable'},
    'expo-crypto': {randomUUID: () => '11111111-1111-4111-8111-111111111111'}, '../../../shared/nutrition': nutrition, '../../../shared/nutrition-advice': advice,
    '../lib/food-search': {requestNutritionAdvice: async input => {requests.push(input); return {protein_percent: 25, carbs_percent: 45, fat_percent: 30, rationale: 'Synthetic allocation.'};}},
    '../lib/nutrition-api': {saveNutritionTarget: async input => {saves.push(input);}},
    '../lib/i18n': {useI18n: () => ({t: en => en, language: 'en'})}, '../theme': {useAppTheme: () => ({styles: {}, colors: {}})},
    '../lib/profile': {useProfile: () => ({profile: {user_id: 'test'}, ready: true})}, '../lib/nutrition-profile': {nutritionProfileDefaults: () => defaults},
    './ui': {Button: 'Button', Card: 'Card', Field: 'Field', Message: 'Message', errorText: String},
  });
  let tree;
  const render = () => {cursor = 0; tree = NutritionTargetEditor({initial: null, onSaved: () => saved++});};
  const button = title => nodes(tree).find(node => node.type === 'Button' && node.props.title === title).props;
  const field = label => nodes(tree).find(node => node.type === 'Field' && node.props.label === label).props;
  render();
  assert.equal(field('Age in years · 19+').value, '32'); assert.equal(field('Height · cm').value, '175'); assert.equal(field('Body weight · kg').value, '80');
  assert.equal(button('Suggest Calories & macros').disabled, true); assert.equal(requests.length, 0); assert.equal(saves.length, 0);
  button('Male').onPress(); render(); button('Mostly seated').onPress(); render();
  assert.equal(button('Suggest Calories & macros').disabled, true);
  nodes(tree).find(node => node.props?.accessibilityRole === 'checkbox').props.onPress(); render();
  assert.equal(button('Suggest Calories & macros').disabled, false);
  button('Suggest Calories & macros').onPress(); await new Promise(resolve => setImmediate(resolve)); render();
  const kcal = nutrition.estimateAdultMaintenance({age: 32, heightCm: 175, weightKg: 80, sex: 'male', activity: 'inactive', generalAdultConfirmed: true});
  assert.equal(requests.length, 1); assert.equal(requests[0].kcal, kcal); assert.equal(requests[0].goal, 'build_muscle'); assert.equal(requests[0].preferences, defaults.preferences);
  assert.equal(field('Daily Calories (kcal)').value, '', 'receiving a suggestion does not change the saved or editable targets');
  assert.equal(saves.length, 0); button('Use these targets').onPress(); render();
  assert.equal(field('Daily Calories (kcal)').value, String(kcal)); assert.ok(Number(field('Protein · g').value) > 0); assert.equal(saves.length, 0);
  button('Confirm & save daily targets').onPress(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(saves.length, 1); assert.equal(saves[0].source, 'ai'); assert.equal(saves[0].kcal, kcal); assert.equal(saved, 1);
});

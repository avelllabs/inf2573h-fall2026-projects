import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { mealCatalogApi as catalog } from './helpers/meal-catalog.mjs';

function flatten(node) {
  if (Array.isArray(node)) return node.flatMap(flatten);
  if (!node || typeof node !== 'object') return [];
  return [node, ...flatten(node.props?.children)];
}
function content(node) {
  if (Array.isArray(node)) return node.map(content).join('');
  if (node == null || node === false) return '';
  return typeof node === 'object' ? content(node.props?.children) : String(node);
}
function library(extra = {}) {
  const state = [], drafts = [];
  let cursor = 0, tree;
  const React = {
    createElement: (type, props, ...children) => ({type, props: {...props, children}}),
    useState(initial) {
      const index = cursor++;
      if (!(index in state)) state[index] = initial;
      return [state[index], value => {state[index] = typeof value === 'function' ? value(state[index]) : value;}];
    },
  };
  const dependencies = {
    react: React,
    'react-native': {ScrollView: 'ScrollView', Text: 'Text', View: 'View', StyleSheet: {create: value => value, hairlineWidth: 1}},
    '../../../shared/meal-catalog': catalog,
    './MotionPressable': {MotionPressable: 'Pressable'}, './PlanFoodImage': {PlanFoodImage: 'PlanFoodImage'},
    './MealRecipeDetails': {MealRecipeDetails: 'MealRecipeDetails'}, './ui': {Button: 'Button', Field: 'Field'},
    './NutritionFactsTable': {nutrientAmount: value => value === null ? '—' : String(value)},
    '../theme': {typography: {display: 'Georgia'}, useAppTheme: () => ({styles: {}}), useThemeStyles: factory => factory({}, 48)},
  };
  const module = {exports: {}};
  const code = ts.transpileModule(fs.readFileSync(new URL('../src/components/MealLibrary.tsx', import.meta.url), 'utf8'), {
    compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true},
  }).outputText;
  vm.runInNewContext(code, {module, exports: module.exports, require(name) {
    assert(name in dependencies, `Unexpected dependency ${name}; browsing must not call an account API`);
    return dependencies[name];
  }});
  const props = {date: '2026-10-23', onAskCoach: draft => drafts.push(draft), ...extra};
  const render = () => {cursor = 0; tree = module.exports.MealLibrary(props);};
  render();
  return {
    drafts, render,
    nodes: () => flatten(tree), text: () => content(tree),
    images: () => flatten(tree).filter(node => node.type === 'PlanFoodImage'),
    rows: () => flatten(tree).filter(node => node.type === 'Pressable' && node.props.accessibilityRole === 'button'),
    search(value) {flatten(tree).find(node => node.type === 'Field').props.onChangeText(value); render();},
    filter(value) {flatten(tree).find(node => node.props.accessibilityRole === 'tab' && content(node) === value).props.onPress(); render();},
    button(title) {return flatten(tree).find(node => node.type === 'Button' && node.props.title.startsWith(title));},
    press(node) {assert(node, 'control exists'); if (!node.props.disabled) node.props.onPress(); render();},
  };
}

test('library initially exposes 12 real recipes, pages through all 100 and never sends or saves while browsing', () => {
  const ui = library();
  assert.match(ui.text(), /100 recipes/);
  assert.equal(ui.rows().length, 12);
  assert.equal(ui.images().length, 12);
  assert.match(ui.button('Show more recipes').props.title, /88 remaining/);
  while (ui.button('Show more recipes')) ui.press(ui.button('Show more recipes'));
  assert.equal(ui.rows().length, 100);
  assert.equal(ui.images().length, 100);
  assert.equal(new Set(ui.images().map(node => catalog.getMealTemplate(node.props.recipe)?.id)).size, 100);
  for (const node of ui.images()) assert.equal(catalog.getMealTemplate(node.props.recipe).name, node.props.name);
  assert.deepEqual(ui.drafts, []);
});

test('search checks ingredient names, filters intersect it, and a changed query or filter resets pagination', () => {
  const ui = library();
  ui.press(ui.button('Show more recipes'));
  assert.equal(ui.rows().length, 24);
  ui.search('  WALNUT  ');
  assert.deepEqual(ui.images().map(node => catalog.getMealTemplate(node.props.recipe).id), [
    'apple-cinnamon-oats', 'cottage-cheese-pineapple', 'apple-walnut-yogurt', 'roasted-beet-lentil-salad', 'pear-walnut-cottage-cheese',
  ]);
  ui.filter('Breakfast');
  assert.equal(ui.rows().length, 3);
  assert(ui.images().every(node => catalog.getMealTemplate(node.props.recipe).category === 'breakfast'));
  ui.search('');
  assert.equal(ui.rows().length, 12);
  ui.press(ui.button('Show more recipes'));
  assert(ui.rows().length > 12);
  ui.filter('Lunch & dinner');
  assert.equal(ui.rows().length, 12);
  assert(ui.images().every(node => ['lunch', 'dinner'].includes(catalog.getMealTemplate(node.props.recipe).category)));
  ui.search('ingredient that is absent');
  assert.equal(ui.rows().length, 0);
  assert.match(ui.text(), /No matching recipes/);
  assert.equal(ui.button('Show more recipes'), undefined);
  assert.deepEqual(ui.drafts, []);
});

test('expanded detail exposes four macro values and prepares one dated editable coach request only after a tap', () => {
  const ui = library();
  ui.search('apple and peanut butter');
  assert.equal(ui.rows().length, 1);
  ui.press(ui.rows()[0]);
  assert.equal(ui.rows()[0].props.accessibilityState.expanded, true);
  assert.match(ui.text(), /Per serving · 243.1 kcal · Protein 6.02 g · Carbs 30.44 g · Fat 13.15 g/);
  assert.match(ui.text(), /Includes peanuts. Check ingredient labels/);
  const detail = ui.nodes().find(node => node.type === 'MealRecipeDetails');
  assert.equal(catalog.getMealTemplate(detail.props.recipe).id, 'apple-peanut-snack');
  assert.deepEqual(ui.drafts, []);
  ui.press(ui.button('Plan this with coach'));
  assert.equal(ui.drafts.length, 1);
  assert.match(ui.drafts[0], /Apple and peanut butter for 2026-10-23/);
  assert.match(ui.drafts[0], /check my saved dietary preferences/);
  assert.match(ui.drafts[0], /Show me the plan to review/);
  ui.press(ui.rows()[0]);
  assert.equal(ui.button('Plan this with coach'), undefined);
});

test('an unavailable account action keeps recipes browsable but disables the coach planning control', () => {
  const ui = library({disabled: true});
  ui.press(ui.rows()[0]);
  assert.equal(ui.rows()[0].props.accessibilityState.expanded, true);
  assert.equal(ui.button('Plan this with coach').props.disabled, true);
  ui.press(ui.button('Plan this with coach'));
  assert.deepEqual(ui.drafts, []);
});

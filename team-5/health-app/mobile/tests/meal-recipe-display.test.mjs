import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { mealCatalogApi } from './helpers/meal-catalog.mjs';

test('catalog recipe detail renders portion facts immediately, hides internal provenance and opens its public source only on tap', async () => {
  const module = {exports: {}};
  const links = [], opened = [];
  const block = ({children}) => React.createElement('div', null, children);
  const dependencies = {
    react: {...React, useEffect: () => assert.fail('Catalog detail must not request ingredient lookups'), useState: () => assert.fail('Catalog detail must not mount network state')},
    'react-native': {View: block, Text: block, ActivityIndicator: () => null, StyleSheet: {create: value => value}, Linking: {openURL: async value => {opened.push(value);}}, Alert: {alert: () => assert.fail('Source link should succeed')}},
    './MotionPressable': {MotionPressable: props => {links.push(props); return React.createElement('a', null, props.children);}},
    '../lib/meal-editor': {decodeMeal: () => null, recipeSteps: () => [], foodPlanNotes: value => value},
    '../../../shared/recipes': {recipeStateLabel: value => value},
    '../../../shared/meal-catalog': mealCatalogApi,
    '../lib/i18n': {useI18n: () => ({t: value => value, language: 'en'})},
    '../theme': {useAppTheme: () => ({styles: {}}), useThemeStyles: factory => factory({})},
    './DishImage': {DishImage: () => null}, '../lib/dish-images': {getDishImageId: () => null},
    './PlanFoodImage': {hasPlanFoodImage: () => true, PlanFoodImage: () => React.createElement('img', {alt: 'Recipe illustration'})},
    '../lib/meal-slots': {MEAL_SLOT_LABELS: {snack: ['Snack', '加餐']}, mealSlotFromText: () => 'snack'},
    './ui': {Button: () => null},
    './NutritionFactsTable': {NutritionFactsTable: ({facts}) => React.createElement('section', null, `${facts.nutrients.kcal} kcal; protein ${facts.nutrients.proteinG} g`)},
    '../lib/food-search': {lookupFood: () => assert.fail('No network lookup')},
    '../lib/recipe-nutrition': {recipeNutrition: () => assert.fail('No fallback source resolution')},
  };
  const source = fs.readFileSync(new URL('../src/components/MealRecipeDetails.tsx', import.meta.url), 'utf8');
  const code = ts.transpileModule(source, {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true}}).outputText;
  vm.runInNewContext(code, {module, exports: module.exports, require: name => {
    if (!(name in dependencies)) throw new Error(`Unexpected dependency ${name}`);
    return dependencies[name];
  }});
  const recipe = mealCatalogApi.mealTemplateRecipe('apple-peanut-snack', 'Snack', 1.5);
  const html = renderToStaticMarkup(React.createElement(module.exports.MealRecipeDetails, {details: '', mealName: 'Apple and peanut butter', recipe}));
  assert.match(html, /364.65 kcal/);
  assert.match(html, /Recipe illustration/);
  assert.match(html, /Based on Canadian Nutrient File ingredient data/);
  assert.doesNotMatch(html, /forme-meals-v1|ingredient codes/);
  assert.doesNotMatch(html, /Forme library:/);
  assert.match(html, /Your portion 1.5/);
  assert.deepEqual(opened, []);
  assert.equal(links.length, 1); assert.equal(links[0].accessibilityRole, 'link');
  await links[0].onPress();
  assert.deepEqual(opened, ['https://food-nutrition.canada.ca/cnf-fce/']);
});

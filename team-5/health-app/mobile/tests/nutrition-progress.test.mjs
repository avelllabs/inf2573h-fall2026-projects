import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

function evaluate(relative, dependencies = {}) {
  const module = { exports: {} };
  const source = fs.readFileSync(new URL(relative, import.meta.url), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true } }).outputText;
  vm.runInNewContext(code, { module, exports: module.exports, require(name) { if (!(name in dependencies)) throw new Error(`Unexpected dependency: ${name}`); return dependencies[name]; } });
  return module.exports;
}
const nutrition = evaluate('../../shared/nutrition.ts');
const progress = evaluate('../src/lib/nutrition-progress.ts');
const target = { kcal: 2000, protein_g: 100, carbs_g: 250, fat_g: 60 };
const totals = (...values) => nutrition.sumNutrients(values.map(value => ({ ...nutrition.emptyNutrients(), ...value })));
const metric = (values, goal = target, key = 'kcal') => progress.nutritionProgress(values, goal).find(row => row.key === key);

test('each actual intake increases progress and over-goal amounts keep their units', () => {
  const breakfast = { kcal: 500, proteinG: 25, carbsG: 80, fatG: 8 }, lunch = { kcal: 650, proteinG: 35, carbsG: 90, fatG: 12 };
  assert.equal(metric(totals(breakfast)).percent, 25);
  assert(Math.abs(metric(totals(breakfast, lunch)).percent - 57.5) < 1e-10);
  const dinner = { kcal: 1000, proteinG: 60, carbsG: 100, fatG: 50 };
  const result = progress.nutritionProgress(totals(breakfast, lunch, dinner), target);
  assert.deepEqual(JSON.parse(JSON.stringify(result.map(row => [row.key, row.percent, row.overAmount, row.unit]))), [
    ['kcal', 100, 150, 'kcal'], ['proteinG', 100, 20, 'g'], ['carbsG', 100, 20, 'g'], ['fatG', 100, 10, 'g'],
  ]);
  assert(result.every(row => row.over && !row.partial));
});

test('unknown, empty, missing target and zero amounts retain distinct meanings', () => {
  for (const value of [null, totals(), totals({})]) {
    const row = metric(value); assert.equal(row.recorded, null); assert.equal(row.percent, null); assert.equal(row.over, false);
  }
  const zero = metric(totals({ kcal: 0 }));
  assert.equal(zero.recorded, 0); assert.equal(zero.percent, 0); assert.equal(zero.partial, false);
  const noGoal = metric(totals({ kcal: 700 }), null);
  assert.equal(noGoal.recorded, 700); assert.equal(noGoal.goal, null); assert.equal(noGoal.percent, null);
});

test('partial known totals use lower bounds, including when already over the goal', () => {
  const value = totals({ kcal: 2200, proteinG: 20 }, { kcal: null, proteinG: null });
  const kcal = metric(value), protein = metric(value, target, 'proteinG');
  assert.equal(kcal.partial, true); assert.equal(kcal.over, true); assert.equal(kcal.overAmount, 200);
  assert.equal(protein.partial, true); assert.equal(protein.over, false); assert.equal(protein.percent, 20);
});

test('an exact target is not over; zero macro targets never divide by zero', () => {
  assert.equal(metric(totals({ kcal: 2000 })).over, false);
  const zeroGoal = { ...target, fat_g: 0 };
  const zero = metric(totals({ fatG: 0 }), zeroGoal, 'fatG');
  assert.equal(zero.over, false); assert.equal(zero.percent, null);
  const positive = metric(totals({ fatG: 2.25 }), zeroGoal, 'fatG');
  assert.equal(positive.over, true); assert.equal(positive.overAmount, 2.25); assert.equal(positive.percent, 100);
});

test('invalid numeric values never create impossible visual progress', () => {
  for (const value of [NaN, Infinity, -5]) {
    const invalid = { ...totals({ kcal: 100 }), known: { ...nutrition.emptyNutrients(), kcal: value } };
    assert.equal(metric(invalid).recorded, null);
    assert.equal(metric(totals({ kcal: 100 }), { ...target, kcal: value }).goal, null);
  }
});

function render(props) {
  const views = [];
  const flatten = styles => Array.isArray(styles) ? Object.assign({}, ...styles.filter(Boolean).map(flatten)) : styles ?? {};
  const View = value => { views.push(value); return React.createElement('div', { style: flatten(value.style), role: value.accessibilityRole, 'aria-label': value.accessibilityLabel, 'aria-valuenow': value.accessibilityValue?.now, 'aria-valuetext': value.accessibilityValue?.text }, value.children); };
  const Text = ({ children, style }) => React.createElement('span', { style: flatten(style) }, children);
  const { NutritionProgress } = evaluate('../src/components/NutritionProgress.tsx', {
    react: React, 'react-native': { View, Text, StyleSheet: { create: value => value } }, '../lib/nutrition-progress': progress,
    '../lib/i18n': { useI18n: () => ({ t: en => en }) }, '../theme': { useThemeStyles: factory => factory({ ink: '#101E31', muted: '#586576', soft: '#ECE7DE', accent: '#826247', error: '#A53E35' }) },
    './NutritionFactsTable': { nutrientAmount: value => value === null ? '—' : String(Math.round(value * 100) / 100) },
  });
  return { html: renderToStaticMarkup(React.createElement(NutritionProgress, props)), views, flatten };
}

test('bars have accessible exact intake and over text, with red fill only for exceeded metrics', () => {
  const value = totals({ kcal: 2150, proteinG: 50, carbsG: 150, fatG: 20 });
  const { html, views, flatten } = render({ totals: value, target });
  const bars = views.filter(view => view.accessibilityRole === 'progressbar');
  assert.equal(bars.length, 4);
  assert.equal(bars[0].accessibilityValue.now, 100);
  assert.match(bars[0].accessibilityValue.text, /2150 kcal recorded, daily goal 2000 kcal, 150 kcal over goal/);
  assert(html.includes('150 kcal over goal'));
  assert.equal(views.filter(view => flatten(view.style).backgroundColor === '#A53E35').length, 1);
});

test('partial and unavailable nutrition never advertises exact completion or fabricated zero', () => {
  const partial = render({ totals: totals({ kcal: 2200 }, {}), target });
  assert(partial.html.includes('At least 200 kcal over goal'));
  assert.match(partial.views.find(view => view.accessibilityRole === 'progressbar').accessibilityValue.text, /at least 2200 kcal/);
  const unknown = render({ totals: totals({}), target });
  assert.equal(unknown.views.filter(view => view.accessibilityRole === 'progressbar').length, 0);
  assert(unknown.html.includes('Amount unknown'));
  const empty = render({ totals: totals(), target });
  assert(empty.html.includes('Nothing recorded yet'));
  assert.equal(empty.views.filter(view => view.accessibilityRole === 'progressbar').length, 0);
});

test('loading, future goals and failed reads do not retain a stale intake bar', () => {
  for (const props of [{ status: 'loading' }, { status: 'error' }, { goalsOnly: true }]) {
    const { html, views } = render({ totals: totals({ kcal: 2300 }), target, ...props });
    assert.equal(views.filter(view => view.accessibilityRole === 'progressbar').length, 0);
    assert(!html.includes('300 kcal over goal'));
  }
});

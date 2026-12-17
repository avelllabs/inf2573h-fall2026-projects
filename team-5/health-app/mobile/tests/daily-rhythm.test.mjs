import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function evaluate(relative, dependencies = {}) {
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(new URL(relative, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true } }).outputText;
  vm.runInNewContext(code, { module, exports: module.exports, require: name => { assert(name in dependencies, `Unexpected import: ${name}`); return dependencies[name]; } });
  return module.exports;
}
const { dailyRhythm } = evaluate('../src/lib/daily-rhythm.ts');
const TODAY = '2026-10-20';
const row = (kind = 'workout', status, mark = {}) => ({ plan: { id: 'synthetic-plan', version: 3, kind }, index: 0, date: TODAY, item: { label: 'Synthetic plan item', minutes: 10 },
  progress: status ? { plan_id: 'synthetic-plan', plan_version: 3, item_index: 0, local_date: TODAY, status, ...mark } : undefined });

test('hero completion uses only exact plan, version, item and local-day receipts', () => {
  for (const mismatch of [{ plan_id: 'other' }, { plan_version: 2 }, { item_index: 1 }, { local_date: '2026-10-19' }]) {
    const result = dailyRhythm([row('workout', 'done', mismatch)], TODAY, true);
    assert.equal(result.done, 0); assert.equal(result.complete, false); assert.equal(result.next, 'workout');
  }
  const result = dailyRhythm([row('workout', 'done')], TODAY, true);
  assert.equal(result.done, 1); assert.equal(result.total, 1); assert.equal(result.complete, true); assert.equal(result.next, 'review');
});

test('the next action resumes active work, then movement, then meals, without counting skipped or partial as done', () => {
  const workout = row('workout'); const meal = row('meal');
  assert.equal(dailyRhythm([workout, meal], TODAY, true, true).next, 'resume');
  assert.equal(dailyRhythm([meal, workout], TODAY, true).next, 'workout');
  const remainingMeal = dailyRhythm([row('workout', 'skipped'), meal], TODAY, true);
  assert.equal(remainingMeal.next, 'meal'); assert.equal(remainingMeal.meal, meal); assert.equal(remainingMeal.done, 0);
  const partial = dailyRhythm([row('workout', 'partial')], TODAY, true);
  assert.equal(partial.next, 'workout'); assert.equal(partial.done, 0);
  const skipped = dailyRhythm([row('workout', 'skipped')], TODAY, true);
  assert.equal(skipped.next, 'review'); assert.equal(skipped.complete, false);
});

test('loading, future and removed plans do not invent a daily total or mutate source rows', () => {
  const source = [row('workout', 'done'), { ...row(), date: '2026-10-21' }, { ...row(), plan: { ...row().plan, deleted_at: '2026-10-20T12:00:00Z' } }];
  const before = JSON.stringify(source);
  const loading = dailyRhythm(source, TODAY, false);
  assert.equal(loading.next, 'loading'); assert.equal(loading.total, 0); assert.equal(loading.done, 0);
  assert.equal(dailyRhythm(source, TODAY, true).total, 1);
  assert.equal(dailyRhythm([], TODAY, true).next, 'plan');
  assert.equal(JSON.stringify(source), before);
});

const flatten = node => Array.isArray(node) ? node.flatMap(flatten) : node && typeof node === 'object' ? [node, ...flatten(node.props?.children)] : [];
const textOf = node => Array.isArray(node) ? node.map(textOf).join('') : node && typeof node === 'object' ? textOf(node.props?.children) : node == null || typeof node === 'boolean' ? '' : String(node);
const options = evaluate('../src/lib/onboarding-options.ts');
function hero(language = 'en') {
  return evaluate('../src/components/DailyRhythmHero.tsx', {
    react: { __esModule: true, default: { createElement: (type, props, ...children) => ({ type, props: { ...props, children } }) } },
    'react-native': { Pressable: 'Pressable', Text: 'Text', View: 'View', StyleSheet: { create: value => value } },
    'react-native-svg': { __esModule: true, default: 'Svg', Circle: 'Circle', Path: 'Path' },
    '../lib/i18n': { useI18n: () => ({ language, t: (en, zh) => language === 'zh' ? zh : en }) },
    '../lib/onboarding-options': options, '../theme': { typography: { display: 'Georgia' }, useAppTheme: () => ({colors:{}}), useThemeStyles: factory => factory({}, 48) },
    './MotionPressable': { MotionPressable: 'MotionPressable' },
  }).DailyRhythmHero;
}

test('the hero localizes the stored goal and exposes one main action without a lighter-day prompt', () => {
  const calls = []; const Hero = hero('zh');
  const tree = Hero({ rhythm: dailyRhythm([row()], TODAY, true), goal: 'build strength and fitness', disabled: false, onPrimary: () => calls.push('start'), onSmallerStep: () => calls.push('smaller'), onGoal: () => calls.push('goal') });
  assert.match(textOf(tree), /变得更强壮/); assert.deepEqual(calls, []);
  const primary = flatten(tree).filter(node => node.props?.accessibilityLabel === '开始今天的训练');
  assert.equal(primary.length, 1); primary[0].props.onPress();
  assert(!flatten(tree).some(node => node.props?.onPress && textOf(node).includes('选一个小步骤')));
  assert.deepEqual(calls, ['start']);
  const progress = flatten(tree).find(node => node.props?.accessibilityRole === 'progressbar').props.accessibilityValue;
  assert.equal(progress.now, 0); assert.equal(progress.max, 1);
});

test('a completed day welcomes rest, retains earned progress and offers review without another training push', () => {
  const tree = hero()({ rhythm: dailyRhythm([row('workout', 'done')], TODAY, true), goal: 'Synthetic personal focus', disabled: false, onPrimary() {}, onSmallerStep() {} });
  assert.match(textOf(tree), /Make room\s+to rest/); assert.match(textOf(tree), /Synthetic personal focus/);
  assert(!textOf(tree).includes('Choose a smaller step'));
  assert(flatten(tree).some(node => node.props?.accessibilityLabel === 'Review my day'));
});

test('an unplanned day offers a fresh start without a zero-of-zero count or invented progress semantics', () => {
  for (const language of ['en', 'zh']) {
    const tree = hero(language)({ rhythm: dailyRhythm([], TODAY, true), disabled: false, onPrimary() {}, onGoal() {} });
    assert.match(textOf(tree), language === 'en' ? /A day that\s+fits you/ : /按你的节奏/);
    assert(!textOf(tree).includes('00'));
    assert(!flatten(tree).some(node => node.props?.accessibilityRole === 'progressbar' || node.props?.accessibilityValue));
    const primary = flatten(tree).find(node => node.props?.accessibilityLabel === (language === 'en' ? 'Plan today with coach' : '和教练安排今天'));
    assert.equal(primary.type, 'MotionPressable');
    const goal = flatten(tree).find(node => node.props?.accessibilityLabel === (language === 'en' ? 'Set your goal' : '设定你的目标'));
    assert(goal.props.style.minHeight >= 48);
  }
  const tree = hero()({ rhythm: dailyRhythm([row()], TODAY, true), disabled: false, onPrimary() {} });
  assert.match(textOf(tree), /1 movement/);
  assert(!textOf(tree).includes('1 movements'));
});

test('the rhythm rail uses exact completed shares, including zero and large plans', () => {
  for (const [total, done] of [[4, 0], [4, 2], [4, 4], [24, 3]]) {
    const rows = Array.from({ length: total }, (_, index) => ({ ...row('workout', index < done ? 'done' : undefined), index, progress: index < done ? { ...row('workout', 'done').progress, item_index: index } : undefined }));
    const tree = hero()({ rhythm: dailyRhythm(rows, TODAY, true), disabled: false, onPrimary() {} });
    const progress = flatten(tree).find(node => node.props?.accessibilityRole === 'progressbar');
    assert.equal(progress.props.accessibilityValue.now, done);
    assert.equal(progress.props.accessibilityValue.max, total);
    const shares = flatten(progress).flatMap(node => Array.isArray(node.props?.style) ? node.props.style.filter(style => style?.width).map(style => style.width) : []);
    assert.equal(shares.length, total > 12 ? 1 : total);
    assert.equal(shares.filter(value => value === '100%').length, total > 12 ? 0 : done);
    if (total > 12) assert.deepEqual(shares, ['12.5%']);
  }
});

test('an embedded empty-day hero retains planning and goal actions without another page title', () => {
  const calls = [];
  const tree = hero()({ rhythm: dailyRhythm([], TODAY, true), hideTitle: true, disabled: false, onPrimary: () => calls.push('plan'), onGoal: () => calls.push('goal') });
  assert(!flatten(tree).some(node => node.props.accessibilityRole === 'header'));
  assert(!textOf(tree).includes('A day that'));
  assert(textOf(tree).includes('Start with one small commitment.'));
  flatten(tree).find(node => node.props.accessibilityLabel === 'Plan today with coach').props.onPress();
  flatten(tree).find(node => node.props.accessibilityLabel === 'Set your goal').props.onPress();
  assert.deepEqual(calls, ['plan', 'goal']);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function workoutScreen({ applied = false, analytics = async () => {} } = {}) {
  const calls = [], owner = '10000000-0000-4000-8000-000000000001';
  const workout = { draft: { id: '20000000-0000-4000-8000-000000000002', userId: owner, exercises: [], activeMs: 0 },
    confirmLoadAdjustment: proposal => { calls.push(['engine', proposal]); return applied; }, pendingFeedback: [] };
  const react = { createElement: (type, props, ...children) => ({ type, props: { ...props, children } }), useCallback: fn => fn, useState: value => [value, () => {}] };
  const modules = {
    react, 'react-native': { Platform: { OS: 'android' } }, 'react-native-safe-area-context': {},
    'expo-router': { router: {}, useFocusEffect: () => {} }, 'expo-crypto': {}, '../../../../shared/workout': { summarizeWorkout: () => ({ kcal: null }) },
    '../../lib/workout-context': { useWorkout: () => workout }, '../../lib/session': { useSession: () => ({ session: { user: { id: owner } } }) }, '../../lib/workout-engine': {},
    '../../lib/product-analytics': { recordAnalyticsEvent: (event, expectedOwner) => { calls.push(['analytics', event, expectedOwner]); return analytics(); } },
    '../../lib/workouts-api': {}, '../../components/RoutineEditor': {}, '../../components/WorkoutPreparation': {}, '../../components/WorkoutSessionScreen': { WorkoutSessionScreen: 'workout-session-screen' },
    '../../components/ui': {}, '../../lib/i18n': { useI18n: () => ({ t: value => value }) }, '../../theme': { useAppTheme: () => ({ styles: {}, colors: {} }) }, '../../lib/workout-defaults': {},
  };
  const module = { exports: {} };
  const source = fs.readFileSync(new URL('../src/features/workout/WorkoutScreen.tsx', import.meta.url), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: { jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  vm.runInNewContext(code, { module, exports: module.exports, require: name => { assert(name in modules, name); return modules[name]; }, console });
  const tree = module.exports.default();
  function find(node) {
    if (!node || typeof node !== 'object') return null;
    if (node.type === 'workout-session-screen') return node;
    return node.props?.children?.map(find).find(Boolean) ?? null;
  }
  return { onConfirm: find(tree).props.onConfirmLoadAdjustment, calls, owner };
}

test('actual screen emits nothing for rejected/no-op confirmation and never sends the proposal', () => {
  const app = workoutScreen(), proposal = { userId: app.owner, weightKg: 5, exerciseId: 'private-exercise', sessionId: 'private-session' };
  assert.equal(app.onConfirm(proposal), false);
  assert.equal(app.calls.length, 1); assert.equal(app.calls[0][0], 'engine');
});
test('actual screen emits only after success, pins original owner, and does not await analytics', () => {
  const app = workoutScreen({ applied: true, analytics: () => new Promise(() => {}) });
  const proposal = { userId: app.owner, weightKg: 5, exerciseId: 'private-exercise', sessionId: 'private-session' };
  assert.equal(app.onConfirm(proposal), true);
  assert.equal(app.calls[0][0], 'engine');
  assert.deepEqual(app.calls[1], ['analytics', 'form_workout_load_adjustment_confirmed', app.owner]);
});

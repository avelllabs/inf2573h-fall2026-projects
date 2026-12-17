import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { mobileModule } from './helpers/workout-modules.mjs';
const milestoneModule = await import(mobileModule('src/lib/workout-milestones.ts'));

const flatten = node => Array.isArray(node) ? node.flatMap(flatten) : node && typeof node === 'object' ? [node, ...flatten(node.props?.children)] : [];
function harness(component, reducedMotion = false) {
  const cells = []; let cursor = 0;
  const react = { __esModule: true, default: { createElement: (type, props, ...children) => ({ type, props: { ...props, children } }) },
    useState(value) { const i = cursor++; if (!(i in cells)) cells[i] = value; return [cells[i], next => { cells[i] = typeof next === 'function' ? next(cells[i]) : next; }]; } };
  const dependencies = {
    '../lib/workout-milestones': milestoneModule,
    react, 'react-native': { View: 'View', Text: 'Text', ScrollView: 'ScrollView', Modal: 'Modal', StyleSheet: { create: x => x } },
    'react-native-svg': { __esModule: true, default: 'Svg', Circle: 'Circle', Path: 'Path' }, 'react-native-reanimated': {},
    '../theme': { typography: { display: 'Georgia' }, useAppTheme: () => ({ colors: {}, styles: {} }) },
    '../lib/apple-design': { useAppleDesign: () => ({ reducedMotion }) }, './MotionPressable': { MotionPressable: 'MotionPressable' }, './ui': { Button: 'Button' },
    './MilestoneArt': { BadgeArt: 'BadgeArt', TreasureChest: 'TreasureChest' },
  };
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(new URL('../src/components/WorkoutMilestones.tsx', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true } }).outputText;
  vm.runInNewContext(code, { module, exports: module.exports, require: name => { assert(name in dependencies, name); return dependencies[name]; } });
  return { render(props) { cursor = 0; return flatten(module.exports[component](props)); } };
}
function progress(reps = 24) {
  const badges = [
    { id: 'first_session', name: 'First session', goal: 1, metric: 'sessions', earnedAt: '2026-12-02T10:00:00Z' },
    { id: 'squat_30', name: 'Squat starter', goal: 30, metric: 'squats', earnedAt: reps >= 30 ? '2026-12-02T10:01:00Z' : null },
    { id: 'squat_50', name: 'Finding rhythm', goal: 50, metric: 'squats', earnedAt: reps >= 50 ? '2026-12-02T10:02:00Z' : null },
    { id: 'squat_100', name: 'Growing stronger', goal: 100, metric: 'squats', earnedAt: reps >= 100 ? '2026-12-02T10:03:00Z' : null },
  ].map(Object.freeze);
  return Object.freeze({ squatReps: reps, sessions: 1, badges: Object.freeze(badges), next: badges.find(b => b.metric === 'squats' && !b.earnedAt) ?? null });
}
const state = () => ({ progress: progress(), loading: false, error: false, retry() {}, onClose() {} });
const button = (nodes, pattern) => nodes.find(node => node.type === 'MotionPressable' && pattern.test(node.props.accessibilityLabel ?? ''));

test('next small win opens the journey and honors reduced motion, while custom open remains supported', () => {
  for (const reduced of [false, true]) {
    const app = harness('NextMilestoneCard', reduced), props = state();
    assert.equal(app.render(props).find(n => n.type === 'Modal').props.visible, false);
    button(app.render(props), /View milestone path/).props.onPress();
    const modal = app.render(props).find(n => n.type === 'Modal');
    assert.equal(modal.props.visible, true); assert.equal(modal.props.animationType, reduced ? 'none' : 'fade');
    assert.ok(app.render(props).find(n => n.type?.name === 'MilestoneJourney'));
    modal.props.onRequestClose(); assert.equal(app.render(props).find(n => n.type === 'Modal').props.visible, false);
  }
  let opens = 0; const app = harness('NextMilestoneCard'), props = { ...state(), onOpen: () => opens++ };
  button(app.render(props), /View milestone path/).props.onPress(); assert.equal(opens, 1);
  assert.equal(app.render(props).find(n => n.type === 'Modal').props.visible, false);
});

test('earned, current and locked chests reveal exact criteria without mutating reward progress', () => {
  const app = harness('MilestoneJourney'), props = state(), original = JSON.stringify(props.progress);
  let nodes = app.render(props);
  assert.ok(!button(nodes, /First session/),'journey only shows the selected series');
  assert.ok(button(nodes, /Squat starter\. Next small win\. 30 squat reps\. 6 squat reps remaining/));
  assert.ok(button(nodes, /Growing stronger\. Locked\. 100 squat reps\. 76 squat reps remaining/));
  button(nodes, /Growing stronger/).props.onPress();
  let inspector = app.render(props).find(n => n.type?.name === 'BadgeInspector');
  assert.equal(inspector.props.badge.id, 'squat_100'); assert.equal(inspector.props.badge.earnedAt, null); assert.equal(inspector.props.progressValue, 24);
  inspector.props.onClose(); app.render(props).find(n=>n.type?.name==='SeriesPicker').props.onChange('sessions'); button(app.render(props), /First session/).props.onPress();
  inspector = app.render(props).find(n => n.type?.name === 'BadgeInspector'); assert.ok(inspector.props.badge.earnedAt);
  assert.equal(JSON.stringify(props.progress), original);
});

test('an open badge follows new authoritative receipts and unavailable progress removes stale details', () => {
  const app = harness('MilestoneJourney'), props = state(); button(app.render(props), /Squat starter/).props.onPress();
  const updated = { ...props, progress: progress(30) };
  const inspector = app.render(updated).find(n => n.type?.name === 'BadgeInspector');
  assert.equal(inspector.props.progressValue, 30); assert.ok(inspector.props.badge.earnedAt);
  assert.equal(app.render({ ...updated, progress: null, loading: true }).some(n => n.type?.name === 'BadgeInspector'), false);
  inspector.props.onClose();
  assert.ok(button(app.render(updated), /Finding rhythm\. Next small win\. 50 squat reps\. 20 squat reps remaining/));
});

test('collection navigation and retry are available without granting a chest reward', () => {
  let retries = 0; const app = harness('MilestoneJourney'), props = { ...state(), progress: null, error: true, retry: () => retries++ };
  app.render(props).find(n => n.type === 'Button' && n.props.title === 'Retry progress').props.onPress(); assert.equal(retries, 1);
  const available = state();
  app.render(available).find(n => n.type === 'MotionPressable' && flatten(n).some(c => c.type === 'Text' && c.props.children.includes('View collection'))).props.onPress();
  assert.ok(app.render(available).find(n => n.type?.name === 'BadgeCollection'));
  app.render(available).find(n => n.type === 'Button' && n.props.title === 'Back to path').props.onPress();
  assert.equal(app.render(available).filter(n => n.type === 'TreasureChest').length, 3);
});

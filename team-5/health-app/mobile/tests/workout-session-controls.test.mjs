import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import { readMobile, catalog, exercisesModule, workoutModule, mobileModule } from './helpers/workout-modules.mjs';
const exercises = await import(exercisesModule), workouts = await import(workoutModule);
const engine = await import(mobileModule('src/lib/workout-engine.ts'));
const defaults = await import(mobileModule('src/lib/workout-defaults.ts'));
const movement = catalog.exercises.find(row => row.id === 'dumbbell_goblet_squat');
const element = (type, props, ...children) => ({ type, props: { ...props, children } });
const nodes = value => Array.isArray(value) ? value.flatMap(nodes) : value && typeof value === 'object' ? [value, ...nodes(value.props?.children)] : [];
const set = (id, completed = false) => ({ id, completed, reps: 10, weightKg: 8, durationSeconds: null, kind: 'working', restSeconds: 60 });
const exercise = { id: 'row-a', exerciseId: movement.id, catalogVersion: catalog.catalogVersion, name: movement.nameEn, trainingMode: movement.trainingMode, note: '', activeSeconds: 0, energyReferenceId: null, sets: [set('complete', true), set('todo-a'), set('todo-b')] };
function harness(file, extra = '') {
  const cells = []; let cursor = 0;
  const react = { __esModule: true, default: { createElement: element }, useCallback: value => value, useEffect() {},
    useState(initial) { const at = cursor++; if (!(at in cells)) cells[at] = typeof initial === 'function' ? initial() : initial; return [cells[at], value => { cells[at] = typeof value === 'function' ? value(cells[at]) : value; }]; } };
  const dependencies = {
    react, 'react-native': { StyleSheet: { create: value => value }, Text: 'Text', View: 'View', ScrollView: 'ScrollView', Modal: 'Modal', TextInput: 'TextInput', KeyboardAvoidingView: 'KeyboardAvoidingView', Platform: { OS: 'web' }, Animated: { Value: class {} } },
    'react-native-svg': { __esModule: true, default: 'Svg', Path: 'Path' }, 'expo-crypto': {},
    '../../../shared/exercises': exercises, '../../../shared/workout': workouts,
    '../lib/workout-engine': engine, '../lib/workout-context': { useOptionalWorkout: () => null },
    '../lib/training-types': { exerciseMets: () => [], energyRange: () => null },
    '../lib/apple-design': { useAppleDesign: () => ({ reducedMotion: true }) },
    '../lib/i18n': { useI18n: () => ({ t: en => en, language: 'en' }) },
    '../theme': { typography: { display: 'Georgia' }, useAppTheme: () => ({ styles: {}, colors: {} }), useThemeStyles: factory => factory({}, 48) },
    '../lib/workout-defaults': defaults, '../lib/workout-load-presentation': {},
    './MotionPressable': { MotionPressable: 'Pressable' }, './ExerciseCatalog': { ExerciseCatalog: 'ExerciseCatalog' },
    './ExerciseThumbnail': { ExerciseThumbnail: 'ExerciseThumbnail' }, './MovementGuideModal': { MovementGuideModal: 'MovementGuideModal' },
    './ExerciseMotionPlayer': { ExerciseMotionPlayer: 'ExerciseMotionPlayer' }, './ui': { Button: 'Button', Card: 'Card', Message: 'Message' }, './WorkoutLoadSetup': {},
  };
  const exports = {};
  const code = ts.transpileModule(readMobile(file), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, esModuleInterop: true } }).outputText;
  new Function('exports', 'require', code + extra)(exports, name => { assert(name in dependencies, name); return dependencies[name]; });
  return { exports, render(name, props) { cursor = 0; return exports[name](props); } };
}
function cardHarness() {
  const app = harness('src/components/WorkoutSessionScreen.tsx', '\nexports.TestCard = ExerciseCard;');
  const calls = [];
  const props = { exercise, unit: 'kg', index: 0, props: { session: { selectedExerciseId: exercise.id, exercises: [exercise], status: 'active', bodyMassKg: null }, busy: false, restRemainingSeconds: 0, onAddSet: (...args) => calls.push(['add', ...args]) }, validation: { invalidKeys: {} }, onRemoveSet: (...args) => calls.push(['remove', ...args]), onSwap: value => calls.push(['swap', value.id]) };
  return { calls, props, render: () => app.render('TestCard', props) };
}
test('movement heading opens the exact read-only demo and closes without invoking a workout mutation', () => {
  const app = cardHarness(); let tree = app.render();
  nodes(tree).find(node => node.props?.accessibilityLabel === `View demo for ${movement.nameEn}`).props.onPress();
  tree = app.render(); const modal = nodes(tree).find(node => node.type === 'MovementGuideModal');
  assert.equal(modal.props.exercise.id, movement.id); assert.deepEqual(app.calls, []);
  modal.props.onClose(); assert(!nodes(app.render()).some(node => node.type === 'MovementGuideModal'));
});
test('session minus removes the last unfinished row and plus requests one new working set', () => {
  const app = cardHarness(), tree = app.render();
  const minus = nodes(tree).find(node => node.props?.label === 'Remove last unfinished set').props;
  assert.equal(minus.disabled, false); minus.onPress();
  assert.equal(app.calls[0][1].id, 'todo-b'); assert.equal(app.calls[0][2], 2);
  nodes(tree).find(node => node.props?.title === '+ Working set').props.onPress();
  assert.deepEqual(app.calls[1], ['add', exercise.id, 'working']);
  app.props.exercise = { ...exercise, sets: [set('done', true)] };
  assert.equal(nodes(app.render()).find(node => node.props?.label === 'Remove last unfinished set').props.disabled, true);
});
test('changing movement keeps completed sets eligible for preservation and excludes existing movement identities', () => {
  const app = cardHarness(); let tree = app.render();
  const change = nodes(tree).find(node => node.props?.title === 'Change movement').props;
  assert.equal(change.disabled, false); change.onPress(); tree = app.render();
  const picker = nodes(tree).find(node => node.type === 'ExerciseCatalog').props;
  assert.deepEqual(picker.excludeIds, [movement.id]); assert.deepEqual(app.calls, []);
  picker.onAdd({ id: 'front_plank' }); assert.deepEqual(app.calls, [['swap', 'front_plank']]);
  assert.equal(nodes(app.render()).find(node => node.type === 'Modal').props.visible, false);
});

test('a replacement with no note does not render a raw empty text node inside its native card', () => {
  const app = cardHarness();
  const containers = nodes(app.render()).filter(node => node.type === 'View');
  for (const view of containers) {
    assert(!view.props.children.flat(Infinity).some(child => typeof child === 'string'), 'native View children must wrap text in Text, including an empty note');
  }
});
test('demo resets when shown, stops when scrolled away and always selects the automatic-loop player', () => {
  const app = harness('src/components/MovementGuideModal.tsx');
  const props = { exercise: movement, onClose() {} };
  let tree = app.render('MovementGuideModal', props);
  const player = () => nodes(tree).find(node => node.type === 'ExerciseMotionPlayer').props;
  assert.equal(player().autoLoop, true); assert.equal(player().visible, true);
  nodes(tree).find(node => node.type === 'ScrollView').props.onScroll({ nativeEvent: { contentOffset: { y: 400 } } });
  tree = app.render('MovementGuideModal', props); assert.equal(player().visible, false);
  nodes(tree).find(node => node.type === 'Modal').props.onShow();
  tree = app.render('MovementGuideModal', props); assert.equal(player().visible, true);
});
test('preparation does not start a workout until explicit action and routes incomplete targets back to editing', () => {
  const app = harness('src/components/WorkoutPreparation.tsx'), calls = [];
  const props = { routine: { title: 'Synthetic session', exercises: [{ ...exercise, sets: exercise.sets.map(row => ({ ...row, completed: false })) }] }, onStart: () => calls.push('start'), onEdit: () => calls.push('edit'), onCancel() {} };
  let tree = app.render('WorkoutPreparation', props); assert.deepEqual(calls, []);
  nodes(tree).find(node => node.props?.title === 'Start workout').props.onPress(); assert.deepEqual(calls, ['start']);
  props.routine = { ...props.routine, exercises: [{ ...exercise, sets: [{ ...set('empty'), reps: null, weightKg: null }] }] };
  tree = app.render('WorkoutPreparation', props);
  assert(!nodes(tree).some(node => node.props?.title === 'Start workout'));
  nodes(tree).find(node => node.props?.title === 'Finish session setup').props.onPress(); assert.deepEqual(calls, ['start', 'edit']);
});

test('preparation offers watch handoff only for a complete session and keeps phone timers untouched', () => {
  const app = harness('src/components/WorkoutPreparation.tsx'), calls = [];
  const props = { routine: { title: 'Synthetic session', exercises: [{ ...exercise, sets: [set('target')] }] }, onStart: () => calls.push('start'), onEdit() {}, onCancel() {}, onSendToWatch: () => calls.push('watch') };
  nodes(app.render('WorkoutPreparation', props)).find(node => node.props?.title === 'Send to watch').props.onPress();
  assert.deepEqual(calls, ['watch']);
  assert.equal(nodes(app.render('WorkoutPreparation', { ...props, busy: true })).find(node => node.props?.title === 'Send to watch').props.disabled, true);
  assert(!nodes(app.render('WorkoutPreparation', { ...props, onSendToWatch: undefined })).some(node => node.props?.title === 'Send to watch'));
  props.routine.exercises[0].sets[0].reps = null;
  assert(!nodes(app.render('WorkoutPreparation', props)).some(node => node.props?.title === 'Send to watch'));
});

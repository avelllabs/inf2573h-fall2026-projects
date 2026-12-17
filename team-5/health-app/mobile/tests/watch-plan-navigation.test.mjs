import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import { readMobile, workoutModule, catalog } from './helpers/workout-modules.mjs';

const workouts = await import(workoutModule);
const element = (type, props, ...children) => ({ type, props: { ...props, children } });
const nodes = value => Array.isArray(value) ? value.flatMap(nodes) : value && typeof value === 'object' ? [value, ...nodes(value.props?.children)] : [];
const settle = async () => { for (let i = 0; i < 4; i++) await new Promise(resolve => setImmediate(resolve)); };
const owner = '11111111-1111-4111-8111-111111111111';
const move = catalog.exercises.find(row => row.id === 'dumbbell_goblet_squat');
const routine = { id: '44444444-4444-4444-8444-444444444444', user_id: owner, title: 'TEST current plan', version: 0, note: '', deleted_at: null, created_at: '', updated_at: '',
  exercises: [{ id: 'row-a', exerciseId: move.id, catalogVersion: catalog.catalogVersion, name: move.nameEn, trainingMode: move.trainingMode, note: '', activeSeconds: 0, energyReferenceId: null,
    sets: [{ id: 'set-a', kind: 'working', reps: 10, weightKg: 8, durationSeconds: null, completed: false, restSeconds: 60 }] }] };
const preparation = () => ({ routine: structuredClone(routine), source: { planId: '66666666-6666-4666-8666-666666666666', planVersion: 3, planItemMap: { 'row-a': 5 }, localDate: '2026-12-03' }, startAfterEdit: true });
function harness({ prepared = preparation(), draft = null, saved = [], failAfterWrite = false } = {}) {
  const calls = [], cells = []; let cursor = 0, focus, effects = [];
  let phone = { pairingId: null, dispatch: null, savedSessionId: null };
  const native = { supported: true, activated: true, reachable: true, paired: true, bindingPairingId: null, pendingResults: [] };
  const workout = { preparation: prepared, draft, prepare: value => { calls.push(['prepare', value]); workout.preparation = value; } };
  const react = { __esModule: true, default: { createElement: element }, useEffect: effect => effects.push(effect), useCallback: callback => callback,
    useState(initial) { const at = cursor++; if (!(at in cells)) cells[at] = typeof initial === 'function' ? initial() : initial; return [cells[at], value => { cells[at] = typeof value === 'function' ? value(cells[at]) : value; }]; },
    useRef(initial) { const at = cursor++; if (!(at in cells)) cells[at] = { current: initial }; return cells[at]; } };
  const dependencies = {
    react, 'react-native': { ActivityIndicator: 'ActivityIndicator', Platform: { OS: 'ios' }, Text: 'Text', View: 'View' },
    'expo-router': { router: { navigate: path => calls.push(['navigate', path]) }, useFocusEffect: effect => { focus = effect; } },
    'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView' },
    '../components/ui': { Button: 'Button', Card: 'Card', Message: 'Message', Page: 'Page', errorText: error => error.message },
    '../lib/session': {}, '../theme': { useAppTheme: () => ({ colors: {}, styles: {} }) },
    '../lib/workouts-api': { loadRoutines: async () => saved }, '../lib/workout-context': { useWorkout: () => workout },
    '../lib/workout-load-presentation': {}, '../../../shared/workout': workouts,
    '../lib/watch-native': { setWatchActiveOwner: async id => calls.push(['owner', id]), getWatchNativeState: async () => native, subscribeWatchMessages: () => () => {}, subscribeWatchStatus: () => () => {} },
    '../lib/watch-sync': { loadWatchState: async () => phone, dispatchRoutineToWatch: async (...args) => {
      calls.push(['dispatch', ...args]); phone = { pairingId: 'pair', dispatch: { sessionId: 'session', title: args[1].title, preparationId: args[1].id }, savedSessionId: null }; native.bindingPairingId = 'pair';
      if (failAfterWrite) throw new Error('TEST connection interrupted'); return phone;
    } },
  };
  const exports = {};
  const code = ts.transpileModule(readMobile('src/features/WatchScreen.tsx'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, esModuleInterop: true } }).outputText;
  new Function('exports', 'require', code + '\nexports.Owner = WatchOwnerScreen;')(exports, name => { assert(name in dependencies, name); return dependencies[name]; });
  const render = () => { cursor = 0; effects = []; const tree = exports.Owner({ ownerId: owner }); effects.forEach(effect => effect()); return tree; };
  return { calls, workout, render, async ready() { render(); focus(); await settle(); return render(); } };
}
const button = (tree, title) => nodes(tree).find(node => node.type === 'Button' && node.props.title === title)?.props;

test('current prepared AI/day plan is the main watch choice and carries its exact trusted source', async () => {
  const app = harness(), source = structuredClone(app.workout.preparation.source);
  const tree = await app.ready();
  assert.equal(button(tree, 'Send this workout to watch').disabled, false);
  assert.equal(app.calls.filter(call => call[0] === 'dispatch').length, 0);
  button(tree, 'Send this workout to watch').onPress(); await settle();
  const sent = app.calls.find(call => call[0] === 'dispatch');
  assert.equal(sent[1], owner); assert.equal(sent[2].id, routine.id); assert.deepEqual(sent[3], source);
  assert.equal(app.workout.preparation, null);
  assert(button(app.render(), 'Resend same workout'));
});

test('a persisted dispatch survives native-send failure and consumes only its matching phone preparation', async () => {
  const app = harness({ failAfterWrite: true });
  button(await app.ready(), 'Send this workout to watch').onPress(); await settle();
  assert.equal(app.workout.preparation, null);
  const tree = app.render(); assert(button(tree, 'Resend same workout'));
  assert(nodes(tree).some(node => node.type === 'Message' && node.props.error && /interrupted/.test(node.props.text)));
});

test('an old send response cannot erase a different preparation opened during the request', async () => {
  const app = harness(); button(await app.ready(), 'Send this workout to watch').onPress();
  const next = preparation(); next.routine.id = '55555555-5555-4555-8555-555555555555';
  app.workout.preparation = next; app.render(); await settle();
  assert.equal(app.workout.preparation, next);
  assert.equal(app.calls.filter(call => call[0] === 'prepare').length, 0);
});

test('empty watch entry goes to Train and keeps legacy workouts behind a separate card', async () => {
  const app = harness({ prepared: null, saved: [{ ...routine, version: 1 }] });
  let tree = await app.ready(); assert(button(tree, 'Open training'));
  assert(!button(tree, 'Open routines')); assert(!button(tree, 'Send to watch'));
  button(tree, 'Open training').onPress(); assert.deepEqual(app.calls.at(-1), ['navigate', '/train']);
  button(tree, 'Previously saved workouts').onPress(); tree = app.render();
  assert(button(tree, 'Send to watch')); assert.equal(button(tree, 'Send to watch').disabled, false);
});

test('an active phone workout prevents watch dispatch without losing its prepared source', async () => {
  const app = harness({ draft: { id: 'active-phone-session' }, saved: [{ ...routine, version: 1 }] });
  let tree = await app.ready(); assert(button(tree, 'Resume phone workout')); assert(!button(tree, 'Send this workout to watch'));
  button(tree, 'Previously saved workouts').onPress(); tree = app.render();
  assert.equal(button(tree, 'Send to watch').disabled, true);
  assert.deepEqual(app.workout.preparation.source, preparation().source);
});

test('incomplete preparation links back to setup instead of sending invalid targets', async () => {
  const prepared = preparation(); prepared.routine.exercises[0].sets[0].reps = null;
  const app = harness({ prepared }), tree = await app.ready();
  assert(!button(tree, 'Send this workout to watch')); button(tree, 'Finish session setup').onPress();
  assert.deepEqual(app.calls.at(-1), ['navigate', '/workout']);
});

test('the actual workout route hands the existing preparation to Watch without starting or clearing it', () => {
  const prepared = preparation(), calls = [];
  const dependencies = {
    react: { __esModule: true, default: { createElement: element }, useState: initial => [initial, () => {}] },
    'react-native': { Platform: { OS: 'ios' }, View: 'View', Text: 'Text', ScrollView: 'ScrollView', KeyboardAvoidingView: 'KeyboardAvoidingView' },
    'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView' }, 'expo-router': { router: { push: path => calls.push(['push', path]) } }, 'expo-crypto': {},
    '../../../../shared/workout': workouts,
    '../../lib/workout-context': { useWorkout: () => ({ ready: true, preparation: prepared, prepare: value => calls.push(['prepare', value]), begin: () => calls.push(['begin']) }) },
    '../../lib/workout-engine': {}, '../../lib/product-analytics': {}, '../../lib/workout-defaults': {},
    '../../components/RoutineEditor': { RoutineEditor: 'RoutineEditor' }, '../../components/WorkoutPreparation': { WorkoutPreparation: 'WorkoutPreparation' },
    '../../components/WorkoutSessionScreen': { WorkoutSessionScreen: 'WorkoutSessionScreen' }, '../../components/ui': { Button: 'Button', Card: 'Card', Message: 'Message' },
    '../../lib/i18n': { useI18n: () => ({ t: en => en }) }, '../../theme': { useAppTheme: () => ({ colors: {}, styles: {} }) },
  };
  const exports = {};
  const code = ts.transpileModule(readMobile('src/features/workout/WorkoutScreen.tsx'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, esModuleInterop: true } }).outputText;
  new Function('exports', 'require', code)(exports, name => { assert(name in dependencies, name); return dependencies[name]; });
  const card = nodes(exports.default()).find(node => node.type === 'WorkoutPreparation').props;
  assert.equal(card.routine, prepared.routine); assert.deepEqual(calls, []);
  card.onSendToWatch(); assert.deepEqual(calls, [['push', '/watch']]);
});

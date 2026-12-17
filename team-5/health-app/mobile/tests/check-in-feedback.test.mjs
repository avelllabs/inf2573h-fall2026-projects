import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const element = (type, props, ...children) => ({ type, props: { ...props, children } });
const flatten = node => Array.isArray(node) ? node.flatMap(flatten) : node && typeof node === 'object' ? [node, ...flatten(node.props?.children)] : [];
const text = node => Array.isArray(node) ? node.map(text).join('') : node && typeof node === 'object' ? text(node.props?.children) : typeof node === 'string' ? node : '';
const press = (tree, label) => {
  const node = flatten(tree).find(node => node.props.onPress && (node.props.title === label || node.props.accessibilityLabel === label));
  assert(node, label); node.props.onPress();
};
const tick = () => new Promise(resolve => setImmediate(resolve));

function harness({ reducedMotion = false, ...initial } = {}) {
  const cells = [], effects = [], pendingEffects = [], sequences = [], announcements = [];
  let cursor = 0, effectCursor = 0;
  const react = { __esModule: true, default: { createElement: element },
    useState(initial) { const index = cursor++; if (!(index in cells)) cells[index] = typeof initial === 'function' ? initial() : initial; return [cells[index], value => { cells[index] = typeof value === 'function' ? value(cells[index]) : value; }]; },
    useRef(initial) { const index = cursor++; if (!(index in cells)) cells[index] = { current: initial }; return cells[index]; },
    useEffect(callback, deps) { const index = effectCursor++, old = effects[index]; if (!old || deps.some((value, i) => !Object.is(value, old.deps[i]))) pendingEffects.push(() => { old?.cleanup?.(); effects[index] = { deps, cleanup: callback() }; }); },
  };
  class Value { constructor(value) { this.value = value; } setValue(value) { this.value = value; } interpolate() { return this; } }
  const dependencies = {
    react, 'react-native': { Text: 'Text', View: 'View', StyleSheet: { create: value => value }, AccessibilityInfo: { announceForAccessibility: value => announcements.push(value) },
      Animated: { Value, View: 'Animated.View', timing: (value, config) => ({ value, ...config }), delay: duration => ({ delay: duration }), sequence: steps => { const sequence = { steps, start(callback) { sequence.callback = callback; }, stop() { sequence.stopped = true; } }; sequences.push(sequence); return sequence; } } },
    'react-native-svg': { __esModule: true, default: 'Svg', Path: 'Path', Rect: 'Rect' },
    '../lib/i18n': { useI18n: () => ({ t: en => en }) }, '../lib/apple-design': { useAppleDesign: () => ({ reducedMotion }) },
    '../theme': { useThemeStyles: factory => factory({}, 48), useAppTheme: () => ({ colors: {}, styles: {} }) },
    '../lib/today-deck': { ENERGY_OPTIONS: [1, 2, 3, 4, 5].map(value => ({ value, label: [`Energy ${value}`, ''] })), TRAINING_WISHES: [], validEnergy: value => Number.isInteger(value) && value >= 1 && value <= 5, checkInResponse: () => ({ draft: null }) },
    './ui': { Button: 'Button' }, './MotionPressable': { MotionPressable: 'Pressable' }, './navigation/NavigationSymbol': { NavigationSymbol: 'Symbol' },
  };
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(new URL('../src/components/CheckInCard.tsx', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true } }).outputText;
  vm.runInNewContext(code, { module, exports: module.exports, require: name => { assert(name in dependencies, name); return dependencies[name]; } });
  let props = { checkedInToday: false, todayEnergy: null, hideAfterSuccess: true, onAskCoach() {}, ...initial };
  return {
    render(changes = {}) { props = { ...props, ...changes }; cursor = 0; effectCursor = 0; const tree = module.exports.CheckInCard(props); while (pendingEffects.length) pendingEffects.shift()(); return tree; },
    complete() { const sequence = sequences.at(-1); assert(sequence); if (!sequence.stopped) sequence.callback({ finished: true }); },
    unmount() { effects.forEach(effect => effect.cleanup?.()); }, sequences, announcements,
  };
}

test('history opens without changing a check-in and remains available while today is loading', () => {
  let opens=0,writes=0;const app=harness({compact:true,onHistory:()=>{opens++;},onCheckIn:()=>{writes++;}});
  press(app.render(),'View check-in history');assert.equal(opens,1);assert.equal(writes,0);
  press(app.render({ready:false}),'View check-in history');assert.equal(opens,2);
  press(app.render({ready:true,checkedInToday:true,todayEnergy:4}),'View check-in history');assert.equal(opens,3);assert.equal(writes,0);
  assert.match(text(app.render()),/Checked in/);
});

test('Today energy choices remain retryable on failure and disappear only after confirmed feedback finishes', async () => {
  const calls = []; let resolve;
  const app = harness({ onCheckIn: energy => { calls.push(energy); return new Promise(done => { resolve = done; }); } });
  press(app.render(), 'Energy 3, energy 3 of 5');
  const selected = app.render(); press(selected, 'Check in'); press(selected, 'Check in');
  assert.deepEqual(calls, [3]); assert.equal(app.sequences.length, 0);
  assert(text(app.render({ checkedInToday: true })).includes('How’s your energy?'), 'an incoming refresh cannot remove pending confirmation');
  app.render({ checkedInToday: false }); resolve(false); await tick();
  let failed = app.render(); assert(text(failed).includes('Check-in wasn’t saved'));
  assert(flatten(failed).find(node => node.props.accessibilityRole === 'radio' && node.props.accessibilityState.checked));
  press(failed, 'Check in'); resolve(true); await tick();
  assert(text(app.render()).includes('Check-in saved')); assert.deepEqual(calls, [3, 3]);
  assert.equal(app.sequences.length, 1); assert.deepEqual(Array.from(app.sequences[0].steps, step => step.duration ?? step.delay), [220, 900, 180]);
  assert.deepEqual(app.announcements, ['Check-in saved.']);
  app.complete(); assert.equal(app.render(), null);
});

test('reduced motion keeps a readable confirmation without movement and remembered saves stay hidden', async () => {
  const remembered = harness({ checkedInToday: true, todayEnergy: 4, onCheckIn() { assert.fail('no save on render'); } });
  assert.equal(remembered.render(), null); assert.equal(remembered.sequences.length, 0);
  const app = harness({ reducedMotion: true, onCheckIn: async () => true });
  press(app.render(), 'Energy 4, energy 4 of 5'); press(app.render(), 'Check in'); await tick();
  assert(text(app.render()).includes('Check-in saved'));
  assert.deepEqual(Array.from(app.sequences[0].steps, step => step.duration ?? step.delay), [0, 900, 0]);
  app.complete(); assert.equal(app.render(), null);
});

test('a late save after unmount cannot start feedback or mutate the next screen', async () => {
  let resolve; const app = harness({ onCheckIn: () => new Promise(done => { resolve = done; }) });
  press(app.render(), 'Energy 2, energy 2 of 5'); press(app.render(), 'Check in');
  app.unmount(); resolve(true); await tick();
  assert.equal(app.sequences.length, 0); assert.deepEqual(app.announcements, []);
});

test('compact daily check-in stays discoverable and requires opening, choosing and saving', async () => {
  const calls = [];
  const app = harness({ compact: true, onCheckIn: async energy => { calls.push(energy); return true; } });
  let tree = app.render();
  assert(text(tree).includes('Daily check-in'));
  assert(!flatten(tree).some(node => node.props.accessibilityRole === 'radio'));
  press(tree, 'Open daily check-in');
  tree = app.render();
  assert(flatten(tree).some(node => node.props.title === 'Check in' && node.props.disabled));
  press(tree, 'Energy 3, energy 3 of 5');
  assert.deepEqual(calls, [], 'selecting energy is not a save');
  press(app.render(), 'Check in'); await tick();
  tree = app.render({ checkedInToday: true, todayEnergy: 3 });
  assert(text(tree).includes('Daily check-in'));
  assert(text(tree).includes('Checked in'));
  assert.equal(app.sequences.length, 0, 'compact mode never starts the hide-after-success animation');
  assert.deepEqual(calls, [3]);
  press(tree, 'Update today’s check-in');
  tree = app.render();
  assert(flatten(tree).some(node => node.props.accessibilityRole === 'radio' && node.props.accessibilityState.checked));
  press(tree, 'Cancel');
  assert(text(app.render()).includes('Checked in'));
  assert.deepEqual(calls, [3], 'opening and cancelling an update does not grant another save');
});

test('remembered compact check-ins remain visible; loading and failed saves never look complete', async () => {
  const remembered = harness({ compact: true, checkedInToday: true, todayEnergy: 4, onCheckIn() { assert.fail('render is not a save'); } });
  assert(text(remembered.render()).includes('Daily check-in'));
  assert(text(remembered.render()).includes('Energy 4'));
  const app = harness({ compact: true, ready: false, onCheckIn: async () => false });
  assert(text(app.render()).includes('Loading'));
  press(app.render({ready: true}), 'Open daily check-in');
  press(app.render(), 'Energy 2, energy 2 of 5'); press(app.render(), 'Check in'); await tick();
  const failed = app.render();
  assert(text(failed).includes('Check-in wasn’t saved'));
  assert(flatten(failed).some(node => node.props.accessibilityRole === 'radio' && node.props.accessibilityState.checked));
  assert(!text(failed).includes('Checked in'));
});

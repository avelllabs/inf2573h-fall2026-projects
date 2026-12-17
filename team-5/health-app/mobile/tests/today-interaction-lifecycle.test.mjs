import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const flatten = node => Array.isArray(node) ? node.flatMap(flatten) : node && typeof node === 'object' ? [node, ...flatten(node.props?.children)] : [];
const textOf = node => Array.isArray(node) ? node.map(textOf).join('') : node && typeof node === 'object' ? textOf(node.props?.children) : node == null || typeof node === 'boolean' ? '' : String(node);
const press = (tree, label) => {
  const node = flatten(tree).find(node => node.props?.onPress && (node.props.title === label || node.props.accessibilityLabel === label));
  assert(node, `Missing action: ${label}`); return node.props.onPress;
};
const gesture = tree => flatten(tree).find(node => node.props?.onResponderRelease).props;
const touch = (x, y = 0) => ({ nativeEvent: { pageX: x, pageY: y, identifier: 'one', touches: [{ pageX: x, pageY: y, identifier: 'one' }], changedTouches: [{ pageX: x, pageY: y, identifier: 'one' }] } });

/** Stateful hooks, effect cleanup, platform events and clock are controlled; component code is real. */
function harness(platform = 'android') {
  const cells = []; const pending = []; const timers = new Map(); const intervals = new Map(); const listeners = new Map(); const animations = []; const values = [];
  let cursor = 0; let dirty = false; let id = 0; let focused = true;
  const clock = { now: Date.parse('2026-10-15T15:00:00Z') };
  const preference = { reducedMotion: false };
  class Clock extends Date { constructor(...args) { super(...(args.length ? args : [clock.now])); } static now() { return clock.now; } }
  const sameDeps = (a, b) => a && b && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
  function effect(callback, deps, focus = false) {
    const index = cursor++; const previous = cells[index];
    if (!previous || !sameDeps(previous.deps, deps)) {
      pending.push(() => {
        previous?.cleanup?.();
        cells[index] = { deps, callback, focus, cleanup: !focus || focused ? callback() : undefined };
      });
    }
  }
  const react = { __esModule: true, default: { createElement: (type, props, ...children) => ({ type, props: { ...props, children } }), Fragment: 'Fragment' },
    useState(value) { const index = cursor++; if (!(index in cells)) cells[index] = typeof value === 'function' ? value() : value; return [cells[index], next => { const value = typeof next === 'function' ? next(cells[index]) : next; if (!Object.is(value, cells[index])) { cells[index] = value; dirty = true; } }]; },
    useRef(value) { const index = cursor++; if (!(index in cells)) cells[index] = { current: value }; return cells[index]; },
    useCallback(callback, deps) { const index = cursor++; if (!cells[index] || !sameDeps(cells[index].deps, deps)) cells[index] = { deps, callback }; return cells[index].callback; },
    useEffect: effect,
  };
  class Value {
    constructor(value) { this.value = value; values.push(this); }
    setValue(value) { this.value = value; }
    stopAnimation() { this.current?.callback?.({ finished: false }); this.current = null; }
    interpolate() { return this; }
  }
  const animate = (value, config) => {
    const result = { value, config, start(callback) { result.callback = callback; value.current = result; animations.push(result); } };
    return result;
  };
  let sequences = 0;
  const native = { StyleSheet: { create: value => value, hairlineWidth: 1 }, Platform: { OS: platform },
    AppState: { addEventListener(type, callback) { assert(platform === 'android' || type === 'change', `Unsupported ${platform} AppState event: ${type}`); if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type).add(callback); return { remove: () => listeners.get(type).delete(callback) }; } },
    Animated: { Value, add: a => a, timing: animate, spring: animate, sequence: () => ({ start() { sequences++; } }), View: 'Animated.View', Text: 'Animated.Text' },
    ...Object.fromEntries(['Pressable', 'ScrollView', 'Text', 'View'].map(name => [name, name])),
  };
  const stubs = {
    react, 'react-native': native, 'expo-router': { useFocusEffect: callback => effect(callback, [callback], true) },
    '../lib/i18n': { useI18n: () => ({ t: value => value, locale: 'en-CA', language: 'en' }) },
    '../theme': { useThemeStyles: factory => factory({}, 48) }, '../lib/apple-design': { useAppleDesign: () => preference },
    '../lib/dish-images': { getDishImageId: () => null }, './DishImage': { DishImage: 'DishImage' }, './ui': { Button: 'Button' },
    './DailyRhythmHero': { DailyRhythmHero: 'DailyRhythmHero' }, './MotionPressable': { MotionPressable: 'MotionPressable' }, './navigation/NavigationSymbol': { NavigationSymbol: 'NavigationSymbol' },
  };
  const cache = new Map();
  function load(url) {
    if (cache.has(url.href)) return cache.get(url.href);
    const module = { exports: {} };
    const code = ts.transpileModule(fs.readFileSync(url, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true } }).outputText;
    vm.runInNewContext(code, { module, exports: module.exports, Date: Clock,
      setTimeout: callback => { timers.set(++id, callback); return id; }, clearTimeout: id => timers.delete(id),
      setInterval: callback => { intervals.set(++id, callback); return id; }, clearInterval: id => intervals.delete(id),
      require: name => {
        if (name in stubs) return stubs[name];
        assert(name.startsWith('.'), `Unexpected dependency ${name}`);
        if (name.endsWith('.json')) return JSON.parse(fs.readFileSync(new URL(name, url), 'utf8'));
        return load(new URL(name.endsWith('.ts') ? name : `${name}.ts`, url));
      },
    });
    cache.set(url.href, module.exports); return module.exports;
  }
  return {
    load: file => load(new URL(file, import.meta.url)), clock, preference, values, animations,
    render(component, props) { let tree; let count = 0; do { assert(count++ < 10, 'Render loop'); cursor = 0; dirty = false; tree = component(props); while (pending.length) pending.shift()(); } while (dirty); return tree; },
    event: (type, value) => [...(listeners.get(type) ?? [])].forEach(callback => callback(value)),
    fireTimers() { const callbacks = [...timers.values()]; timers.clear(); callbacks.forEach(callback => callback()); },
    tick: () => [...intervals.values()].forEach(callback => callback()),
    blur() { focused = false; for (const cell of cells) if (cell?.focus) { cell.cleanup?.(); cell.cleanup = undefined; } },
    get sequences() { return sequences; },
  };
}

function deckProps() {
  const plan = { id: 'synthetic-plan', version: 1, kind: 'workout', title: 'Synthetic workout', structured_payload: { items: [] } };
  return { items: [{ plan, index: 0, item: { label: 'Synthetic walk', minutes: 10, details: '', day: '2026-10-15' }, date: '2026-10-15', progress: null }], date: '2026-10-15', ready: true, busy: false, workoutReady: true,
    onItem() {}, onComplete() {}, onStart() {}, onPlan() {}, onAskCoach() {}, onLogMeal() {}, onUnplannedWorkout() {} };
}

test('the deck never starts an entrance animation while reading or touching the day', () => {
  const app = harness(); const { TodayDeck } = app.load('../src/components/TodayDeck.tsx'); const props = deckProps();
  const tree = app.render(TodayDeck, props);
  app.fireTimers(); assert.equal(app.sequences, 0);
  gesture(tree).onStartShouldSetResponderCapture(touch(100)); app.fireTimers();
  assert.equal(app.sequences, 0);
});

test('web and iOS mount, run and clean up without subscribing to Android-only AppState events', () => {
  for (const platform of ['web', 'ios']) {
    const deck = harness(platform); const { TodayDeck } = deck.load('../src/components/TodayDeck.tsx');
    assert.doesNotThrow(() => deck.render(TodayDeck, deckProps())); deck.blur();
    const app = harness(platform); const { MoveBreak } = app.load('../src/components/MoveBreak.tsx');
    const props = { onClose() {}, onSave: async () => true };
    let tree = app.render(MoveBreak, props); press(tree, 'Start')();
    assert.doesNotThrow(() => { tree = app.render(MoveBreak, props); });
    app.clock.now += 10_000; app.event('change', 'background');
    tree = app.render(MoveBreak, props); assert.match(textOf(tree), /PAUSED/); app.blur();
  }
});

test('resize, changed cards, reduced motion, blur and background invalidate outgoing deck animation callbacks', () => {
  for (const interrupt of ['resize', 'cards', 'reduced-motion', 'blur', 'background']) {
    const app = harness(); const { TodayDeck } = app.load('../src/components/TodayDeck.tsx'); let props = deckProps();
    let tree = app.render(TodayDeck, props); press(tree, 'Next card')();
    const outgoing = app.animations.at(-1); assert(outgoing);
    if (interrupt === 'resize') flatten(tree).find(node => node.props?.onLayout).props.onLayout({ nativeEvent: { layout: { width: 600 } } });
    if (interrupt === 'cards') props = { ...props, items: [] };
    if (interrupt === 'reduced-motion') app.preference.reducedMotion = true;
    if (interrupt === 'blur') app.blur();
    if (interrupt === 'background') app.event('change', 'background');
    tree = app.render(TodayDeck, props);
    outgoing.callback({ finished: true }); // A completion already queued by the native driver must be harmless.
    tree = app.render(TodayDeck, props);
    assert(!textOf(tree).includes('Workout · 2 / 2'), interrupt);
    assert.equal(app.values[0].value, 0, interrupt);
    if (interrupt !== 'cards') {
      app.preference.reducedMotion = true; tree = app.render(TodayDeck, props); press(tree, 'Next card')();
      assert.match(textOf(app.render(TodayDeck, props)), /Workout · 2 \/ 2/, `${interrupt}: navigation unlocks`);
    }
  }
});

test('vertical gestures and cancelled multi-touch do not change the card; deliberate horizontal swipes do', () => {
  const app = harness(); app.preference.reducedMotion = true;
  const { TodayDeck } = app.load('../src/components/TodayDeck.tsx'); const props = deckProps(); let tree = app.render(TodayDeck, props);
  let handlers = gesture(tree); handlers.onStartShouldSetResponderCapture(touch(200, 50));
  assert.equal(handlers.onMoveShouldSetResponderCapture(touch(180, 100)), false);
  assert.equal(handlers.onMoveShouldSetResponderCapture(touch(80, 110)), false, 'vertical axis stays with scrolling');
  handlers.onStartShouldSetResponderCapture(touch(200));
  assert.equal(handlers.onMoveShouldSetResponderCapture(touch(100)), true); handlers.onResponderGrant();
  handlers.onResponderStart({ nativeEvent: { touches: [{}, {}] } }); handlers.onResponderRelease(touch(20));
  tree = app.render(TodayDeck, props); assert(!textOf(tree).includes('Workout · 2 / 2'));
  handlers = gesture(tree); handlers.onStartShouldSetResponderCapture(touch(200));
  assert.equal(handlers.onMoveShouldSetResponderCapture(touch(100)), true); handlers.onResponderGrant(); handlers.onResponderRelease(touch(20));
  assert.match(textOf(app.render(TodayDeck, props)), /Workout · 2 \/ 2/);
});

test('a failed day presents a retry action instead of a permanent loading skeleton', () => {
  const app = harness(); const { TodayDeck } = app.load('../src/components/TodayDeck.tsx'); let retries = 0;
  const tree = app.render(TodayDeck, { ...deckProps(), ready: false, loadFailed: true, onRetry: () => retries++ });
  assert.match(textOf(tree), /Your day couldn’t load/); assert(!textOf(tree).includes('Loading your day'));
  press(tree, 'Try again')(); assert.equal(retries, 1);
});

test('background, Android interaction blur and route blur pause movement and never count time away', async () => {
  for (const interruption of ['background', 'android-blur', 'route-blur']) {
    const app = harness(); const { MoveBreak } = app.load('../src/components/MoveBreak.tsx'); const saved = [];
    const props = { onClose() {}, onSave: async minutes => { saved.push(minutes); return true; } };
    let tree = app.render(MoveBreak, props); press(tree, 'Start')(); tree = app.render(MoveBreak, props);
    app.clock.now += 65_000;
    if (interruption === 'background') app.event('change', 'background');
    if (interruption === 'android-blur') app.event('blur');
    if (interruption === 'route-blur') app.blur();
    tree = app.render(MoveBreak, props); assert.match(textOf(tree), /PAUSED/, interruption);
    app.clock.now += 600_000; app.tick(); tree = app.render(MoveBreak, props);
    assert.match(textOf(tree), /PAUSED/, interruption);
    press(tree, 'End early')(); tree = app.render(MoveBreak, props); press(tree, 'Save as activity')();
    await new Promise(resolve => setImmediate(resolve)); assert.deepEqual(saved, [1], interruption);
  }
});

test('duplicate Start and Resume events do not reset elapsed movement before React renders', async () => {
  const app = harness(); const { MoveBreak } = app.load('../src/components/MoveBreak.tsx'); const saved = [];
  const props = { onClose() {}, onSave: async minutes => { saved.push(minutes); return true; } };
  let tree = app.render(MoveBreak, props); const start = press(tree, 'Start'); start(); app.clock.now += 30_000; start();
  tree = app.render(MoveBreak, props); app.clock.now += 30_000; press(tree, 'Pause')(); tree = app.render(MoveBreak, props);
  const resume = press(tree, 'Resume'); resume(); app.clock.now += 35_000; resume(); app.clock.now += 35_000;
  tree = app.render(MoveBreak, props); press(tree, 'End early')(); tree = app.render(MoveBreak, props); press(tree, 'Save as activity')();
  await new Promise(resolve => setImmediate(resolve)); assert.deepEqual(saved, [2], '130 running seconds includes 10 seconds of rest');
});

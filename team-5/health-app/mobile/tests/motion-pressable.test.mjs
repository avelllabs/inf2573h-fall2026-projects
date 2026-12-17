import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function evaluate(relative, dependencies) {
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(new URL(relative, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true },
  }).outputText;
  vm.runInNewContext(code, { module, exports: module.exports, require: name => {
    assert.ok(name in dependencies, `Unexpected dependency: ${name}`);
    return dependencies[name];
  } });
  return module.exports;
}
const flattenStyle = style => Array.isArray(style) ? Object.assign({}, ...style.map(flattenStyle)) : style || {};
const flattenTree = tree => Array.isArray(tree) ? tree.flatMap(flattenTree) : tree && typeof tree === 'object' ? [tree, ...flattenTree(tree.props?.children)] : [];
const motion = Object.freeze({ pressScale: 0.98, pressMs: 110, navigationMs: 180 });

// Stateful effects run with dependency changes and cleanup, including rerenders from effects.
function hooks() {
  const cells = [], effects = [];
  let cursor = 0, dirty = false, pending = [];
  const element = (type, props, ...children) => ({ type, props: { ...props, ...(children.length ? { children } : {}) } });
  const react = {
    __esModule: true, default: { createElement: element },
    forwardRef: render => props => render(props, props.ref),
    useState(initial) {
      const index = cursor++;
      if (!(index in cells)) cells[index] = typeof initial === 'function' ? initial() : initial;
      return [cells[index], next => { const value = typeof next === 'function' ? next(cells[index]) : next; if (!Object.is(cells[index], value)) { cells[index] = value; dirty = true; } }];
    },
    useRef(initial) { const index = cursor++; return cells[index] ??= { current: initial }; },
    useImperativeHandle() {},
    useEffect(effect, deps) {
      const index = cursor++, previous = effects[index];
      if (!previous || deps.some((value, i) => !Object.is(value, previous.deps[i]))) {
        pending.push(() => { previous?.cleanup?.(); effects[index] = { deps, cleanup: effect() }; });
      }
    },
  };
  return {
    react,
    render(component, props) {
      let result;
      for (let attempt = 0; attempt < 10; attempt++) {
        cursor = 0; dirty = false; pending = [];
        result = component(props); pending.forEach(effect => effect());
        if (!dirty) return result;
      }
      throw Error('Provider did not settle after effects');
    },
    unmount() { effects.forEach(effect => effect?.cleanup?.()); },
  };
}

function harness({ os = 'web', reducedMotion = false, props = {} } = {}) {
  const state = hooks(), commands = [], values = [], preference = { reducedMotion }, environment = {motionEnabled:true};
  const native = {
    Platform: { OS: os }, Pressable: 'Pressable', StyleSheet: { flatten: flattenStyle },
  };
  const reanimated={__esModule:true,default:{createAnimatedComponent:type=>`Animated(${type})`},
   useSharedValue:initial=>state.react.useState(()=>{const shared={value:initial};values.push(shared);return shared;})[0],
   useAnimatedStyle:factory=>factory(),cancelAnimation:()=>commands.push({kind:'stop'}),
   withTiming:(value,options)=>{commands.push({kind:'timing',toValue:value,...options});return value;},
   Easing:{out:value=>value,cubic:'cubic'},
  };
  const { MotionPressable } = evaluate('../src/components/MotionPressable.tsx', {
    react: state.react, 'react-native': native, 'react-native-reanimated':reanimated,
    '../lib/apple-design': { useAppleDesign: () => preference },
    '../theme': { motion, useAppTheme: () => ({ colors: { accent: '#335544' },...environment }) },
  });
  let currentProps = props;
  const render = patch => { currentProps = { ...currentProps, ...patch }; return state.render(MotionPressable, currentProps); };
  const current = () => render().props;
  const style = () => flattenStyle(current().style);
  render();
  return { current, render, style, state, preference, environment, commands, values };
}

test('web controls expose native checked, selected, expanded and busy states to assistive technology', () => {
  const accessibilityState = { checked: true, selected: true, expanded: false, busy: true, disabled: true };
  const app = harness({ props: { accessibilityState } });
  assert.equal(app.current()['aria-checked'], true);
  assert.equal(app.current()['aria-selected'], true);
  assert.equal(app.current()['aria-expanded'], false);
  assert.equal(app.current()['aria-busy'], true);
  assert.equal(app.current()['aria-disabled'], true);
  assert.equal(app.current().accessibilityState, accessibilityState);
  app.render({ disabled: false, accessibilityState: { checked: false, selected: false, expanded: true } });
  assert.equal(app.current()['aria-disabled'], false);
  assert.equal(app.current()['aria-checked'], false);
  assert.equal(app.current()['aria-selected'], false);
  assert.equal(app.current()['aria-expanded'], true);
  const native = harness({ os: 'android', props: { accessibilityState } });
  assert.equal(native.current()['aria-checked'], undefined);
  assert.equal(native.current().accessibilityState, accessibilityState);
});

test('press feedback preserves caller transforms, style callbacks and event payloads', () => {
  const events = [], observedPresses = [];
  const app = harness({ props: {
    style: state => { observedPresses.push(state.pressed); return [{ transform: [{ translateX: 3 }], opacity: 0.9 }, state.pressed && { backgroundColor: 'pressed' }]; },
    onPressIn: event => events.push(['in', event]), onPressOut: event => events.push(['out', event]),
  } });
  const down = { nativeEvent: { timestamp: 1 } }, up = { nativeEvent: { timestamp: 2 } };
  app.current().onPressIn(down);
  assert.equal(app.style().opacity, 0.94); assert.equal(app.style().backgroundColor, 'pressed');
  assert.equal(app.values[0].value, motion.pressScale); assert.equal(app.values.length, 1);
  const pressTiming = app.commands.filter(command => command.kind === 'timing').at(-1);
  assert.equal(pressTiming.duration,110); assert.equal(pressTiming.toValue,motion.pressScale);
  assert.deepEqual(app.style().transform[0], { translateX: 3 }); assert.equal(app.style().transform.at(-1).scale, app.values[0].value);
  app.current().onPressOut(up);
  assert.equal(app.style().opacity, 0.9); assert.equal(app.values[0].value, 1);
  assert.equal(observedPresses.includes(true), true); assert.deepEqual(events, [['in', down], ['out', up]]);
  app.state.unmount();
});

test('enabling reduced motion during a press stops scaling immediately and keeps static feedback', () => {
  const app = harness(); app.current().onPressIn({}); app.render();
  assert.equal(app.values[0].value, motion.pressScale);
  const animations = app.commands.filter(command => command.kind === 'timing').length;
  app.preference.reducedMotion = true; app.render();
  assert.equal(app.values[0].value, 1); assert.equal(app.style().opacity, 0.94);
  app.current().onPressOut({}); app.render();
  assert.equal(app.values[0].value, 1); assert.equal(app.style().opacity, 1);
  assert.equal(app.commands.filter(command => command.kind === 'timing').length, animations);
  app.state.unmount();
});

test('a disabled interruption clears the press before re-enabling even without onPressOut', () => {
  const app = harness(); app.current().onPressIn({}); app.render();
  assert.equal(app.values[0].value, motion.pressScale);
  app.render({ disabled: true }); assert.equal(app.values[0].value, 1); assert.equal(app.style().opacity, 0.45);
  app.render({ disabled: false }); assert.equal(app.values[0].value, 1); assert.equal(app.style().opacity, 1);
  app.state.unmount();
});

test('keyboard focus is visible on web and blur clears both focus and interrupted press feedback', () => {
  const events = [], app = harness({ props: { onFocus: event => events.push(['focus', event]), onBlur: event => events.push(['blur', event]) } });
  const queries = [];
  const focus = { type: 'focus', target: { matches: selector => { queries.push(selector); return true; } } }, blur = { type: 'blur' };
  app.current().onFocus(focus);
  assert.equal(app.style().outlineColor, '#335544'); assert.equal(app.style().outlineWidth, 2);
  assert.deepEqual(queries, [':focus-visible']);
  app.current().onPressIn({}); app.render(); app.current().onBlur(blur);
  assert.equal(app.style().outlineWidth, undefined); assert.equal(app.style().opacity, 1); assert.equal(app.values[0].value, 1);
  assert.deepEqual(events, [['focus', focus], ['blur', blur]]); app.state.unmount();
});

test('pointer focus leaves the web button ring-free while later keyboard focus stays visible', () => {
  const events = [], app = harness({ props: { onFocus: event => events.push(event) } });
  const pointerFocus = { target: { matches: selector => { assert.equal(selector, ':focus-visible'); return false; } } };
  app.current().onPressIn({}); app.render();
  app.current().onFocus(pointerFocus);
  assert.equal(app.style().outlineWidth, undefined);
  assert.equal(app.style().opacity, 0.94);
  app.current().onPressOut({}); app.render();
  assert.equal(app.style().outlineWidth, undefined);
  const keyboardFocus = { target: { matches: () => true } };
  app.current().onFocus(keyboardFocus);
  assert.equal(app.style().outlineWidth, 2);
  app.current().onFocus(pointerFocus);
  assert.equal(app.style().outlineWidth, undefined);
  assert.deepEqual(events, [pointerFocus, keyboardFocus, pointerFocus]);
  app.state.unmount();
});

test('web focus with a non-DOM target falls back to no ring and still forwards the event', () => {
  const events = [], app = harness({ props: { onFocus: event => events.push(event) } });
  const focus = { target: {} };
  app.current().onFocus(focus);
  assert.equal(app.style().outlineWidth, undefined);
  assert.deepEqual(events, [focus]);
  app.state.unmount();
});

test('hover styling and callbacks stay independent of press state and are suppressed when disabled', () => {
  const events = [], app = harness({ props: {
    style: state => ({ backgroundColor: state.hovered ? 'hovered' : 'idle' }),
    onHoverIn: event => events.push(['in', event]), onHoverOut: event => events.push(['out', event]),
  } });
  const enter = { type: 'pointerenter' }, leave = { type: 'pointerleave' };
  app.current().onHoverIn(enter);
  assert.equal(app.style().backgroundColor, 'hovered');
  assert.equal(app.values[0].value, 1);
  app.render({ disabled: true });
  assert.equal(app.style().backgroundColor, 'idle');
  app.render({ disabled: false });
  assert.equal(app.style().backgroundColor, 'hovered');
  app.current().onHoverOut(leave);
  assert.equal(app.style().backgroundColor, 'idle');
  assert.deepEqual(events, [['in', enter], ['out', leave]]);
  app.state.unmount();
});

test('pressable forwards routing refs, onPress and accessibility props unchanged', () => {
  const ref = { current: null }, events = [], onPress = event => events.push(event), children = () => 'link child';
  const accessibilityState = { selected: true }, app = harness({ props: { ref, onPress, children, accessibilityRole: 'link', accessibilityLabel: 'Synthetic destination', accessibilityState, href: '/today', testID: 'synthetic-link' } });
  const output = app.current();
  assert.equal(output.ref, ref); assert.equal(output.onPress, onPress); assert.equal(output.children, children);
  assert.equal(output.accessibilityRole, 'link'); assert.equal(output.accessibilityLabel, 'Synthetic destination');
  assert.equal(output.accessibilityState, accessibilityState); assert.equal(output.href, '/today'); assert.equal(output.testID, 'synthetic-link');
  const event = { defaultPrevented: false }; output.onPress(event); assert.deepEqual(events, [event]); app.state.unmount();
});

test('all platforms request the same interruptible timing and native controls omit web outlines', () => {
  for (const os of ['ios', 'android']) {
    const app = harness({ os }); app.current().onFocus({}); app.current().onPressIn({}); app.render();
    assert.equal(app.style().outlineWidth, undefined);
    assert.equal(app.commands.filter(command => command.kind === 'timing').at(-1).duration,110);
    assert.equal(app.values[0].value,motion.pressScale);
    app.state.unmount();
  }
  const web = harness(); assert.equal(web.commands.find(command => command.kind === 'timing').duration,110); web.state.unmount();
});

test('rapid press changes stop the previous animation and unmount stops the remaining one', () => {
  const app = harness();
  for (const event of ['onPressIn', 'onPressOut', 'onPressIn']) { app.current()[event]({}); app.render(); }
  app.commands.forEach((command, index) => { if (command.kind === 'timing') assert.equal(app.commands[index - 1]?.kind, 'stop'); });
  const before = app.commands.length; app.state.unmount();
  assert.equal(app.commands.length, before + 1); assert.equal(app.commands.at(-1).kind, 'stop');
});

test('buttons already using reduced motion never start motion, including presses and releases', () => {
  const app = harness({ reducedMotion: true });
  app.current().onPressIn({}); assert.equal(app.style().opacity, 0.94);
  app.current().onPressOut({}); assert.equal(app.style().opacity, 1);
  assert.equal(app.values[0].value, 1); assert.equal(app.commands.some(command => command.kind === 'timing'), false); app.state.unmount();
});

test('manual pause or background suspension stops a pressed control without disabling its action',()=>{
 const app=harness();app.current().onPressIn({});app.render();assert.equal(app.values[0].value,motion.pressScale);
 app.environment.motionEnabled=false;app.render();assert.equal(app.values[0].value,1);
 const count=app.commands.filter(command=>command.kind==='timing').length;
 app.current().onPressOut({});app.render();assert.equal(app.commands.filter(command=>command.kind==='timing').length,count);
 assert.equal(app.current().disabled,undefined);app.state.unmount();
});

test('the composer full-screen editor respects reduced motion on every presentation platform', () => {
  for (const os of ['ios', 'android', 'web']) for (const reducedMotion of [true, false]) {
    const state = hooks();
    const { CoachComposer } = evaluate('../src/components/CoachComposer.tsx', {
      react: state.react,
      'react-native': { Platform: { OS: os }, ...Object.fromEntries(['ActivityIndicator', 'KeyboardAvoidingView', 'Modal', 'Pressable', 'Text', 'TextInput', 'View'].map(name => [name, name])), useWindowDimensions: () => ({ fontScale: 1, height: 844 }) },
      'react-native-safe-area-context': { SafeAreaProvider: 'SafeAreaProvider', SafeAreaView: 'SafeAreaView' },
      'react-native-svg': { __esModule:true, default:'Svg', Path:'Path' },
      '../lib/i18n': { useI18n: () => ({ t: en => en }) },
      '../lib/apple-design': { useAppleDesign: () => ({ isAppleDesign: os === 'ios', reducedMotion, highContrast: false }) },
      './LiquidGlassSurface': { LiquidGlassSurface: 'LiquidGlassSurface' },
      './MotionPressable': { MotionPressable: 'MotionPressable' },
      '../theme': { useAppTheme: () => ({ colors: {} }), useThemeStyles: factory => factory({},48) },
      '../lib/use-chat-text-size': { useChatTextSize: () => ({ scale: 1 }) },
    });
    const tree = state.render(CoachComposer, { value: 'Synthetic unsent message', editable: true, canSend: true, busy: false, retry: false, onChangeText() {}, onSend() {} });
    const modal = flattenTree(tree).find(node => node.type === 'Modal');
    assert.ok(modal); assert.equal(modal.props.animationType, reducedMotion ? 'none' : 'slide', `${os}, reducedMotion=${reducedMotion}`); state.unmount();
  }
});

test('composer grows, caps and scrolls, then shrinks after deleting text on web and native', () => {
  for (const os of ['web', 'ios', 'android']) {
    const state = hooks();
    const { CoachComposer } = evaluate('../src/components/CoachComposer.tsx', {
      react: state.react,
      'react-native': { Platform: { OS: os }, ...Object.fromEntries(['ActivityIndicator', 'KeyboardAvoidingView', 'Modal', 'Text', 'TextInput', 'View'].map(name => [name, name])), useWindowDimensions: () => ({ fontScale: 1, height: 844 }) },
      'react-native-safe-area-context': { SafeAreaProvider: 'SafeAreaProvider', SafeAreaView: 'SafeAreaView' },
      'react-native-svg': { __esModule: true, default: 'Svg', Path: 'Path' },
      '../lib/i18n': { useI18n: () => ({ t: en => en }) },
      '../lib/apple-design': { useAppleDesign: () => ({ reducedMotion: true }) },
      './MotionPressable': { MotionPressable: 'MotionPressable' },
      '../theme': { useAppTheme: () => ({ colors: {} }), useThemeStyles: factory => factory({}, 48) },
      '../lib/use-chat-text-size': { useChatTextSize: () => ({ scale: 1 }) },
    });
    let value = 'One line';
    const render = () => flattenTree(state.render(CoachComposer, { value, onChangeText: next => { value = next; }, onSend() {}, editable: true, canSend: true, busy: false, retry: false }));
    const input = () => render().find(node => node.type === 'TextInput');
    const measure = height => {
      if (os === 'web') render().find(node => node.type === 'Text' && node.props.onLayout).props.onLayout({ nativeEvent: { layout: { height } } });
      else input().props.onContentSizeChange({ nativeEvent: { contentSize: { height } } });
    };
    assert.equal(flattenStyle(input().props.style).height, 28);
    value = 'Three\nvisible\nlines'; measure(76);
    assert.equal(flattenStyle(input().props.style).height, 76);
    value = 'Long message\n'.repeat(30); measure(724);
    assert.equal(flattenStyle(input().props.style).height, 148);
    assert.equal(input().props.scrollEnabled, true);
    if (os === 'web') assert.equal(flattenStyle(input().props.style).overflowY, 'auto');
    const expand = render().find(node => node.props.accessibilityLabel === 'Open full-screen input');
    expand.props.onPress();
    assert.equal(render().find(node => node.type === 'Modal').props.visible, true);
    assert(render().filter(node => node.type === 'TextInput').every(node => node.props.value === value));
    value = 'Short again'; measure(28);
    assert.equal(flattenStyle(input().props.style).height, 28);
    assert.equal(input().props.scrollEnabled, false);
    if (os === 'web') assert.equal(flattenStyle(input().props.style).overflowY, 'hidden');
    value = ''; measure(500);
    assert.equal(flattenStyle(input().props.style).height, 28, 'clearing the draft returns to its minimum immediately');
    state.unmount();
  }
});

test('composer keeps expansion reachable after blur and preserves the shared draft and selection', () => {
  const state = hooks();
  const { CoachComposer } = evaluate('../src/components/CoachComposer.tsx', {
    react: state.react,
    'react-native': { Platform: { OS: 'ios' }, ...Object.fromEntries(['ActivityIndicator', 'KeyboardAvoidingView', 'Modal', 'Text', 'TextInput', 'View'].map(name => [name, name])), useWindowDimensions: () => ({ fontScale: 1, height: 844 }) },
    'react-native-safe-area-context': { SafeAreaProvider: 'SafeAreaProvider', SafeAreaView: 'SafeAreaView' },
    'react-native-svg': { __esModule: true, default: 'Svg', Path: 'Path' },
    '../lib/i18n': { useI18n: () => ({ t: en => en }) },
    '../lib/apple-design': { useAppleDesign: () => ({ reducedMotion: true }) },
    './MotionPressable': { MotionPressable: 'MotionPressable' },
    '../theme': { useAppTheme: () => ({ colors: {} }), useThemeStyles: factory => factory({}, 44) },
    '../lib/use-chat-text-size': { useChatTextSize: () => ({ scale: 1 }) },
  });
  let value = '', sent = 0, focused = 0;
  const leading = { type: 'Attachment', props: {} }, trailing = { type: 'Microphone', props: {} };
  const render = () => flattenTree(state.render(CoachComposer, { value, onChangeText: next => { value = next; }, onSend: () => { sent++; }, editable: true, canSend: Boolean(value), busy: false, retry: false, leadingAccessory: leading, trailingAccessory: trailing }));
  const byLabel = label => render().find(node => node.props.accessibilityLabel === label);
  assert.equal(byLabel('Open full-screen input'), undefined);
  const compact = render().find(node => node.type === 'TextInput');
  compact.props.ref.current = { focus: () => { focused++; } };
  compact.props.onFocus(); render(); compact.props.onBlur();
  byLabel('Open full-screen input').props.onPress();
  assert.equal(render().find(node => node.type === 'Modal').props.visible, true);
  const full = render().filter(node => node.type === 'TextInput').at(-1);
  assert.equal(full.props.maxLength, 4000);
  full.props.onChangeText('A synthetic editable draft');
  full.props.onSelectionChange({ nativeEvent: { selection: { start: 2, end: 11 } } });
  byLabel('Close full-screen input and keep draft').props.onPress();
  const closed = render();
  assert.equal(closed.find(node => node.type === 'Modal').props.visible, false);
  assert.equal(value, 'A synthetic editable draft');
  assert.equal(sent, 0);
  assert.deepEqual({ ...closed.find(node => node.type === 'TextInput').props.selection }, { start: 2, end: 11 });
  closed.find(node => node.type === 'Modal').props.onDismiss();
  assert.equal(focused, 1);
  assert(closed.some(node => node.type === 'Attachment'));
  assert(closed.some(node => node.type === 'Microphone'));
  state.unmount();
});

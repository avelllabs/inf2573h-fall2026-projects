import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const flatten = tree => Array.isArray(tree) ? tree.flatMap(flatten) : tree && typeof tree === 'object' ? [tree, ...flatten(tree.props?.children)] : [];

// Render the accessory contract without starting native media or provider requests.
function render(children, disabled = false) {
  const element = (type, props, ...content) => ({ type, props: { ...props, children: content } });
  const react = { __esModule: true, default: { createElement: element }, useState: value => [value, () => {}], useRef: value => ({ current: value }), useEffect() {}, useMemo: create => create(), useCallback: callback => callback };
  const native = { Platform: { OS: 'ios' }, ...Object.fromEntries(['ActivityIndicator', 'Image', 'Modal', 'ScrollView', 'Text', 'TextInput', 'View'].map(name => [name, name])), Keyboard: { dismiss() {} } };
  const dependencies = {
    react, 'react-native': native,
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ bottom: 0 }) },
    'expo-router': { router: {}, useFocusEffect() {} },
    'expo-audio': { AudioModule: {}, RecordingPresets: { HIGH_QUALITY: {} }, setAudioModeAsync() {}, useAudioRecorder: () => ({}), useAudioRecorderState: () => ({ durationMillis: 0 }) },
    'expo-crypto': {}, 'expo-file-system': {}, 'expo-image-picker': {}, 'expo-image-manipulator': {}, 'expo-speech': {},
    'react-native-svg': { __esModule: true, default: 'Svg', Circle: 'Circle', Path: 'Path', Rect: 'Rect' },
    '../../../shared/chat-media': {}, '../lib/chat-media': {},
    '../lib/i18n': { useI18n: () => ({ t: en => en, locale: 'en' }) },
    '../lib/session': { useSession: () => ({ session: { user: { id: 'synthetic-account' } } }) },
    '../lib/use-chat-text-size': { useChatTextSize: () => ({ scale: 1 }) },
    '../lib/apple-design': { useAppleDesign: () => ({ isAppleDesign: true, reducedMotion: true }) },
    '../theme': { useAppTheme: () => ({ colors: {}, styles: {} }) },
    './ui': { Button: 'Button', Message: 'Message' }, './MotionPressable': { MotionPressable: 'Pressable' },
  };
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(new URL('../src/components/ChatMediaComposer.tsx', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true } }).outputText;
  vm.runInNewContext(code, { module, exports: module.exports, require: name => { assert.ok(name in dependencies, name); return dependencies[name]; } });
  return module.exports.ChatMediaComposer({ disabled, onTranscript() {}, onImageReply() {}, onBodyUpdate() {}, children });
}

test('two-argument media renderers receive separate attachment and voice controls', () => {
  let leading, trailing;
  render((accessory, voiceAccessory) => { leading = accessory; trailing = voiceAccessory; return null; });
  assert.equal(leading.props.accessibilityLabel, 'Photo and more');
  assert.equal(trailing.props.accessibilityLabel, 'Record a voice message');
  assert.equal(leading.props.style.width, 44);
  assert.equal(trailing.props.style.height, 44);
  assert.equal(leading.props.disabled, false);
  assert.equal(trailing.props.disabled, false);
});

test('legacy one-argument media renderers keep both controls and their disabled state', () => {
  let combined;
  render(accessory => { combined = accessory; return null; }, true);
  const controls = flatten(combined).filter(node => node.type === 'Pressable');
  assert.deepEqual(controls.map(node => node.props.accessibilityLabel), ['Photo and more', 'Record a voice message']);
  assert(controls.every(node => node.props.disabled && node.props.accessibilityState.disabled));
});

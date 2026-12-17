import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
const tick = () => new Promise(resolve => setImmediate(resolve));
function evaluate(path, dependencies = {}) {
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(new URL(path, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true } }).outputText;
  vm.runInNewContext(code, { module, exports: module.exports, Date, require: name => { assert(name in dependencies, `Unexpected dependency ${name}`); return dependencies[name]; } });
  return module.exports;
}
const privacy = evaluate('../../shared/health-privacy.ts');
const drafts = evaluate('../src/lib/onboarding-draft.ts', { 'react-native': { Platform: { OS: 'web' } }, 'expo-secure-store': {} });
const profiles = evaluate('../src/lib/onboarding-profile.ts', { './onboarding-draft': drafts, './onboarding-options': evaluate('../src/lib/onboarding-options.ts') });
const profileWith = (storage, ai) => profiles.profileDraftFromAnswers({ ...profiles.freshAnswers(), terms_version: privacy.HEALTH_PRIVACY_VERSION, health_storage_consent: storage ? 'Yes' : 'No', health_ai_consent: ai ? 'Yes' : 'No', goal: 'Build strength', health_details: 'Synthetic earlier health context' }, drafts.emptyDraft);
const flatten = node => Array.isArray(node) ? node.flatMap(flatten) : node && typeof node === 'object' ? [node, ...flatten(node.props?.children)] : [];
const createElement = (type, props, ...children) => ({ type, props: { ...props, children } });
function hooks() { const cells = []; let cursor = 0; return { reset() { cursor = 0; }, react: { __esModule: true, default: { createElement, Fragment: 'Fragment' }, useState(initial) { const i = cursor++; if (!(i in cells)) cells[i] = typeof initial === 'function' ? initial() : initial; return [cells[i], next => { cells[i] = typeof next === 'function' ? next(cells[i]) : next; }]; }, useRef(initial) { const i = cursor++; if (!(i in cells)) cells[i] = { current: initial }; return cells[i]; }, useCallback: value => value } }; }
const theme = { useAppTheme: () => ({ colors: {}, styles: {} }) };
function harness({ profile = null, ready = true, loadError = '', fail = false } = {}) {
  const state = hooks(), writes = []; let gate, failed = fail;
  const hook = { useProfile: () => ({ profile, ready, error: loadError, save: async patch => { writes.push(patch); await gate; if (failed) throw Error('offline'); profile = { ...profile, ...patch }; } }) };
  const components = evaluate('../src/components/HealthPrivacyPreferences.tsx', { react: state.react, 'react-native': { Switch: 'Switch', Text: 'Text', View: 'View' }, '../../../shared/health-privacy': privacy, '../lib/profile': hook, '../lib/onboarding-draft': drafts, '../lib/onboarding-profile': profiles, '../theme': theme, './ui': { Button: 'Button', Message: 'Message' }, './PrivacyNotice': { PrivacyNotice: 'PrivacyNotice' } });
  return { writes, get profile() { return profile; }, render() { state.reset(); return components.HealthPrivacyPreferences(); }, gate(props) { return components.HealthCollectionGate(props); }, setFailure(value) { failed = value; }, hold() { let done; gate = new Promise(resolve => { done = resolve; }); return () => { gate = undefined; done(); }; } };
}
const storageSwitch = tree => flatten(tree).find(node => node.type === 'Switch' && node.props.accessibilityLabel === 'Save optional body and health details').props;
const aiSwitch = tree => flatten(tree).find(node => node.type === 'Switch' && node.props.accessibilityLabel === 'Use saved health context with AI').props;
test('missing and legacy acknowledgement stay off; AI cannot be opted in through default settings', () => {
  for (const profile of [null, { considerations: 'Earlier acknowledgement: Yes' }]) {
    const app = harness({ profile }), tree = app.render();
    assert.equal(storageSwitch(tree).value, false); assert.equal(aiSwitch(tree).value, false); assert.equal(aiSwitch(tree).disabled, true); assert.deepEqual(app.writes, []);
    assert(flatten(tree).some(node => node.type === 'PrivacyNotice'));
  }
});
test('same-frame taps coalesce and switches show only confirmed server consent', async () => {
  const app = harness({ profile: profileWith(false, false) }), release = app.hold();
  const toggle = storageSwitch(app.render()); toggle.onValueChange(true); toggle.onValueChange(true);
  assert.equal(app.writes.length, 1); assert.equal(storageSwitch(app.render()).value, false); assert.equal(storageSwitch(app.render()).disabled, true);
  release(); await tick(); assert.equal(storageSwitch(app.render()).value, true); assert.equal(aiSwitch(app.render()).value, false);
  assert.deepEqual(Object.keys(app.writes[0]), ['considerations']); assert.equal(app.profile.goal, 'Build strength');
});
test('failed consent save keeps prior server setting and permits an explicit retry', async () => {
  const app = harness({ profile: profileWith(false, false), fail: true });
  storageSwitch(app.render()).onValueChange(true); await tick();
  const failed = app.render(); assert.equal(storageSwitch(failed).value, false); assert.equal(aiSwitch(failed).value, false);
  assert(flatten(failed).some(node => node.type === 'Message' && /previous setting/.test(node.props.text)));
  app.setFailure(false); storageSwitch(failed).onValueChange(true); await tick(); assert.equal(storageSwitch(app.render()).value, true);
});
test('withdrawing storage also revokes AI, retaining prior records and unrelated preferences', async () => {
  const app = harness({ profile: profileWith(true, true) });
  storageSwitch(app.render()).onValueChange(false); await tick();
  const result = privacy.healthPrivacy(app.profile); assert.equal(result.healthStorage, false); assert.equal(result.healthAI, false);
  assert.equal(profiles.answersFromProfile(app.profile).health_details, 'Synthetic earlier health context');
  assert.equal(app.profile.goal, 'Build strength'); assert.deepEqual(Object.keys(app.writes[0]), ['considerations']);
});
test('unready or failed profile cannot accept a stale switch callback', async () => {
  for (const condition of [{ ready: false }, { loadError: 'unavailable' }]) {
    const app = harness(condition), toggle = storageSwitch(app.render()); assert.equal(toggle.disabled, true); toggle.onValueChange(true); await tick(); assert.deepEqual(app.writes, []);
  }
});
test('health gate blocks new optional entry while non-sensitive goal editing remains available', () => {
  const app = harness({ profile: profileWith(false, false) });
  const child = createElement('Editor', {});
  assert(!flatten(app.gate({ children: child })).some(node => node.type === 'Editor'));
  assert(flatten(app.gate({ children: child, required: false })).some(node => node.type === 'Editor'));
  const consented = harness({ profile: profileWith(true, false) });
  assert(flatten(consented.gate({ children: child })).some(node => node.type === 'Editor'));
});
test('body history and explicit deletion remain reachable without mounting new-entry consent', async () => {
  const state = hooks(); let focus; const deleted = [];
  const row = { id: 'synthetic-body', user_id: 'alice', local_date: '2026-12-01', weight_kg: 70, height_cm: null, waist_cm: null, hip_cm: null, chest_cm: null, upper_arm_cm: null, thigh_cm: null, bmi: null, note: '', source: 'manual' };
  const body = evaluate('../src/features/BodyScreen.tsx', {
    react: state.react, 'react-native': { ...Object.fromEntries(['ActivityIndicator', 'KeyboardAvoidingView', 'ScrollView', 'Text', 'View'].map(name => [name, name])), Platform: { OS: 'web' }, Linking: {} },
    'react-native-safe-area-context': { SafeAreaView: 'SafeAreaView' }, 'expo-router': { router: {}, useLocalSearchParams: () => ({}), useFocusEffect: callback => { focus = callback; } }, 'expo-crypto': {},
    'react-native-svg': { __esModule: true, default: 'Svg', Circle: 'Circle', Polyline: 'Polyline' }, '../../../shared/body': evaluate('../../shared/body.ts'),
    '../lib/body-api': { loadBodyRecords: async () => [row], deleteBodyRecord: async id => deleted.push(id) }, '../lib/body-advice': {}, '../lib/journal-data': evaluate('../src/lib/journal-data.ts'),
    '../lib/session': { useSession: () => ({ session: { user: { id: 'alice' } } }) }, '../lib/i18n': { useI18n: () => ({ t: value => value }) }, '../theme': theme,
    '../components/ui': { Button: 'Button', Card: 'Card', Field: 'Field', Message: 'Message', errorText: error => error.message }, '../components/HealthPrivacyPreferences': { HealthCollectionGate: 'HealthCollectionGate' },
    '../components/CoachActivity': { CoachActivity: 'CoachActivity' }, '../components/MotionPressable': { MotionPressable: 'Pressable' }, '../components/navigation/NavigationSymbol': { NavigationSymbol: 'NavigationSymbol' },
  }).default;
  const render = () => { state.reset(); return body(); };
  render(); focus(); await tick(); let tree = render();
  assert(!flatten(tree).some(node => node.type === 'HealthCollectionGate'));
  assert(flatten(tree).some(node => node.type === 'Text' && node.props.children.includes('Measurement history')));
  const button = title => { const value = flatten(tree).find(node => node.type === 'Button' && node.props.title === title); assert(value, title); return value.props; };
  button('Remove this record').onPress(); tree = render(); button('Confirm removal').onPress(); await tick();
  assert.deepEqual(deleted, ['synthetic-body']); tree = render(); assert(!flatten(tree).some(node => node.type === 'Button' && node.props.title === 'Remove this record'));
});

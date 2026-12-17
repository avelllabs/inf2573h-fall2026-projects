import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import ts from 'typescript';
import { catalog, readMobile, mobileModule, exercisesModule, loadModule, presentationModule } from './helpers/workout-modules.mjs';

const exercises = await import(exercisesModule);
const loads = await import(loadModule);
const defaults = await import(mobileModule('src/lib/workout-defaults.ts'));
const presentation = await import(presentationModule);
const lunge = catalog.exercises.find(entry => entry.id === 'reverse_lunge');
const metadata = { basis: 'per_dumbbell', source: 'coach_estimate', equipmentId: 'dumbbells', equipmentInstance: null, historySessionId: null, guidance: 'Use 3 kg per dumbbell only if comfortable today.' };

function setupHarness(props) {
  const cells = []; let cursor = 0;
  const react = {
    createElement: (type, props, ...children) => ({ type, props: props ?? {}, children: children.flat(Infinity) }),
    useState(initial) {
      const index = cursor++;
      if (!(index in cells)) cells[index] = typeof initial === 'function' ? initial() : initial;
      return [cells[index], value => { cells[index] = typeof value === 'function' ? value(cells[index]) : value; }];
    },
  };
  const dependencies = { react, 'react-native': { Text: 'Text', TextInput: 'TextInput', View: 'View' },
    '../../../shared/exercises': exercises, '../../../shared/workout-load': loads,
    '../lib/workout-defaults': defaults, '../lib/workout-load-presentation': presentation,
    '../lib/i18n': { useI18n: () => ({ language: 'en', t: value => value }) },
    '../theme': { useAppTheme: () => ({ styles: {}, colors: {} }) },
    './MotionPressable': { MotionPressable: 'Pressable' }, './ui': { Button: 'Button' } };
  const module = { exports: {} };
  const code = ts.transpileModule(readMobile('src/components/WorkoutLoadSetup.tsx'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true },
  }).outputText;
  vm.runInNewContext(code, { module, exports: module.exports, require(name) {
    if (!(name in dependencies)) throw new Error(`Unexpected dependency: ${name}`);
    return dependencies[name];
  } });
  return { render(next = {}) { props = { ...props, ...next }; cursor = 0; return module.exports.WorkoutLoadSetup(props); } };
}
const nodes = tree => !tree || typeof tree !== 'object' ? [] : [tree, ...(tree.children ?? []).flatMap(nodes)];
const button = (tree, title) => nodes(tree).find(node => node.type === 'Button' && node.props.title === title)?.props;
const radio = (tree, label) => nodes(tree).find(node => node.props.accessibilityRole === 'radio' && node.props.accessibilityLabel === label)?.props;

test('reverse-lunge setup offers explicit optional dumbbells and confirms the selected per-dumbbell meaning', () => {
  const confirmed = [];
  const app = setupHarness({ weightKg: 3, load: null, equipmentIds: [], entry: lunge, onConfirm: value => confirmed.push(value) });
  button(app.render(), 'Confirm weight & equipment').onPress();
  let tree = app.render();
  assert.ok(radio(tree, catalog.equipment.find(entry => entry.id === 'dumbbells').nameEn));
  assert.equal(button(tree, 'Confirm this weight setup').disabled, true, 'a number does not imply per-hand meaning');
  radio(tree, 'per dumbbell').onPress();
  tree = app.render();
  assert.equal(button(tree, 'Confirm this weight setup').disabled, false);
  button(tree, 'Confirm this weight setup').onPress();
  assert.equal(confirmed.length, 1);
  assert.equal(confirmed[0].basis, 'per_dumbbell');
  assert.equal(confirmed[0].equipmentId, 'dumbbells');
  assert.equal(confirmed[0].source, 'user');
  assert.equal(confirmed[0].historySessionId, null);
  assert.deepEqual(lunge.equipmentIds, [], 'optional load support must not mutate catalog requirements');
});

test('metadata cannot add arbitrary equipment or keep a stale unsupported confirmation enabled', () => {
  const forged = { ...metadata, basis: 'total_external', equipmentId: 'barbell' };
  const app = setupHarness({ weightKg: 3, load: forged, equipmentIds: ['barbell'], entry: lunge, onConfirm() { assert.fail('incompatible equipment confirmed'); } });
  button(app.render(), 'Confirm weight & equipment').onPress();
  let tree = app.render();
  assert.equal(radio(tree, catalog.equipment.find(entry => entry.id === 'barbell').nameEn), undefined);
  assert.equal(button(tree, 'Confirm this weight setup').disabled, true);
  radio(tree, 'per dumbbell').onPress();
  radio(app.render(), catalog.equipment.find(entry => entry.id === 'dumbbells').nameEn).onPress();
  tree = app.render({ entry: catalog.exercises.find(entry => entry.id === 'bodyweight_squat') });
  assert.equal(button(tree, 'Confirm this weight setup').disabled, true, 'changing exercise cannot retain optional-lunge eligibility');
  button(tree, 'Confirm this weight setup').onPress();
});

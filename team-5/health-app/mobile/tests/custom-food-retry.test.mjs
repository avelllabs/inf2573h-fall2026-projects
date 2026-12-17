import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function evaluate(source, dependencies, clock = Date) {
  const module = { exports: {} };
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true } }).outputText;
  vm.runInNewContext(code, { module, exports: module.exports, require: name => {
    if (!(name in dependencies)) throw new Error(`Unexpected dependency: ${name}`);
    return dependencies[name];
  }, Date: clock });
  return module.exports;
}
const nutrition = evaluate(fs.readFileSync(new URL('../../shared/nutrition.ts', import.meta.url), 'utf8'), {});
const initial = { schemaVersion: 1, foodId: 'cnf:123', name: 'Synthetic oats', brand: null, barcode: null, serving: { amount: 100, unit: 'g', household: null }, state: 'raw', nutrients: { ...nutrition.emptyNutrients(), kcal: 370, proteinG: 13, carbsG: 60, fatG: 7 }, source: { kind: 'cnf', reference: 'Synthetic package', retrievedAt: null }, notes: null };
const copy = value => JSON.parse(JSON.stringify(value));

test('custom food keeps its exact timestamp and label through an uncertain save and blocks duplicate presses', async () => {
  const cells = []; let cursor = 0, now = 0, saved = null; const submissions = [];
  class Clock extends Date { constructor(...args) { super(args.length ? args[0] : 1780000000000 + now); } }
  const hooks = {
    useState(value) { const index = cursor++; if (!(index in cells)) cells[index] = typeof value === 'function' ? value() : value; return [cells[index], next => { cells[index] = typeof next === 'function' ? next(cells[index]) : next; }]; },
    useRef(value) { const index = cursor++; if (!(index in cells)) cells[index] = { current: value }; return cells[index]; },
  };
  const element = (type, props, ...children) => ({ type, props: { ...props, children } });
  const { CustomFoodEditor } = evaluate(fs.readFileSync(new URL('../src/components/CustomFoodEditor.tsx', import.meta.url), 'utf8'), {
    react: { __esModule: true, default: { createElement: element }, ...hooks }, 'react-native': { Text: 'Text', View: 'View' },
    'expo-crypto': { randomUUID: () => '71111111-1111-4111-8111-111111111111' }, '../../../shared/nutrition': nutrition,
    '../lib/nutrition-api': { saveCustomFood: async submission => { submissions.push(copy(submission)); if (submissions.length === 1) throw new Error('Receipt lost after commit'); return copy(submission); } },
    '../lib/i18n': { useI18n: () => ({ t: english => english }) }, '../theme': { useAppTheme: () => ({ styles: {} }) },
    './ui': { Button: 'Button', Field: 'Field', Message: 'Message', errorText: error => error.message },
  }, Clock);
  const render = () => { cursor = 0; return CustomFoodEditor({ initial: copy(initial), onSaved: facts => { saved = copy(facts); }, onCancel() {} }); };
  const flatten = node => Array.isArray(node) ? node.flatMap(flatten) : node && typeof node === 'object' ? [node, ...flatten(node.props?.children)] : [];
  const button = (tree, title) => { const value = flatten(tree).find(node => node.type === 'Button' && node.props.title === title); assert(value, `Button missing: ${title}`); return value.props; };
  let tree = render(); const first = button(tree, 'Save food to my library'); first.onPress(); first.onPress();
  await new Promise(resolve => setImmediate(resolve)); assert.equal(submissions.length, 1);
  now += 60000; tree = render(); assert(flatten(tree).filter(node => node.type === 'Field').every(node => node.props.disabled));
  button(tree, 'Retry this same label').onPress(); await new Promise(resolve => setImmediate(resolve));
  assert.equal(submissions.length, 2); assert.deepEqual(submissions[1], submissions[0]); assert.equal(submissions[1].facts.source.retrievedAt, submissions[0].facts.source.retrievedAt); assert.deepEqual(saved, submissions[0].facts);
});

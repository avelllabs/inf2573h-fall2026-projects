import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import ts from 'typescript';
const source = name => fs.readFileSync(new URL('../../shared/' + name + '.ts', import.meta.url), 'utf8');
const transpile = value => ts.transpileModule(value, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const url = value => 'data:text/javascript;base64,' + Buffer.from(value).toString('base64');
const body = url(transpile(source('body')));
const advice = url(transpile(source('body-advice')).replace('./body.ts', body));
const { parseBodyAdviceInput, normalizeBodyExtraction, parseBodyAdviceResult } = await import(advice);
const request = message => ({ request_id: '71111111-1111-4111-8111-111111111111', message, local_date: '2026-10-12', locale: 'en' });
const extract = (measurements, extra = {}) => ({ status: 'draft', measurements, ageYears: null, ageEvidence: null, localDate: null, dateEvidence: null, question: null, ...extra });
const measurement = (field, value, unit, evidence) => ({ field, value, unit, evidence });
test('body updates require a bounded explicit message, date, locale and request identity', () => {
  assert.equal(parseBodyAdviceInput(request(' weight 70 kg ')).message, 'weight 70 kg');
  for (const patch of [{ request_id: 'bad' }, { message: '' }, { message: 'x'.repeat(4001) }, { local_date: '2026-02-30' }, { locale: 'xx' }, { user_id: 'injected' }]) assert.throws(() => parseBodyAdviceInput({ ...request('weight 70 kg'), ...patch }));
});
test('canonical conversions only use explicit measurements and never borrow a previous height or infer BMI', () => {
  const input = request('Weight 180 lb; height 1.8 m; waist 32 in.');
  const result = normalizeBodyExtraction(extract([measurement('weightKg', 180, 'lb', 'Weight 180 lb'), measurement('heightCm', 1.8, 'm', 'height 1.8 m'), measurement('waistCm', 32, 'in', 'waist 32 in')]), input);
  assert.equal(result.measurements.weightKg, 81.65); assert.equal(result.measurements.heightCm, 180); assert.equal(result.measurements.waistCm, 81.28);
  assert.equal(result.measurements.hipCm, null); assert.equal(result.ageYears, null); assert.equal(result.note, ''); assert.ok(!('bmi' in result));
  assert.deepEqual(parseBodyAdviceResult(result), result);
});
test('Chinese body labels and explicit unit aliases are accepted with their original evidence', () => {
  const result = normalizeBodyExtraction(extract([measurement('weightKg', 70, 'kg', '体重70公斤'), measurement('heightCm', 175, 'cm', '身高175厘米'), measurement('upperArmCm', 30, 'cm', '上臂围30公分')]), request('体重70公斤，身高175厘米，上臂围30公分'));
  assert.equal(result.measurements.weightKg, 70); assert.equal(result.measurements.heightCm, 175); assert.equal(result.measurements.upperArmCm, 30);
});
test('invented or mismatched numbers, units, labels, duplicates and unsupported states fail closed', () => {
  const input = request('Weight 70 kg; height 175 cm.');
  for (const rows of [
    [measurement('weightKg', 80, 'kg', 'Weight 70 kg')], [measurement('weightKg', 70, 'lb', 'Weight 70 kg')],
    [measurement('weightKg', 70, 'kg', 'Weight 70')], [measurement('weightKg', 70, 'kg', 'Weight 70 kilograms')],
    [measurement('waistCm', 175, 'cm', 'height 175 cm')], [measurement('heightCm', 70, 'kg', 'Weight 70 kg')],
    [measurement('weightKg', 70, 'jin', 'Weight 70 kg')], [measurement('weightKg', 70, 'kg', 'Weight 70 kg'), measurement('weightKg', 70, 'kg', 'Weight 70 kg')],
    [measurement('unknown', 70, 'kg', 'Weight 70 kg')], [],
  ]) assert.throws(() => normalizeBodyExtraction(extract(rows), input));
  assert.throws(() => normalizeBodyExtraction(extract([measurement('weightKg', 70, 'kg', 'weight -70 kg')]), request('weight -70 kg')));
  assert.throws(() => normalizeBodyExtraction(extract([measurement('waistCm', 90, 'cm', 'waist 80 cm; hips 90 cm')]), request('waist 80 cm; hips 90 cm')));
});
test('dates and age remain explicit; unavailable fields stay null and relative dates are not guessed', () => {
  const input = request('2026-10-10: weight 70 kg, age 30 years old.');
  const result = normalizeBodyExtraction(extract([measurement('weightKg', 70, 'kg', 'weight 70 kg')], { localDate: '2026-10-10', dateEvidence: '2026-10-10', ageYears: 30, ageEvidence: 'age 30 years old' }), input);
  assert.equal(result.localDate, '2026-10-10'); assert.equal(result.ageYears, 30);
  assert.throws(() => normalizeBodyExtraction(extract([measurement('weightKg', 70, 'kg', 'weight 70 kg')], { ageYears: 30, ageEvidence: null }), input));
  assert.throws(() => normalizeBodyExtraction(extract([measurement('weightKg', 70, 'kg', 'weight 70 kg')]), request('Yesterday weight 70 kg')));
  assert.throws(() => normalizeBodyExtraction(extract([measurement('weightKg', 70, 'kg', 'weight 70 kg')], { ageYears: 70, ageEvidence: 'weight 70 kg, age 30 years old' }), input));
});
test('clarification returns no measurement data or hidden mutation', () => {
  const result = normalizeBodyExtraction(extract([], { status: 'clarify', question: 'What unit did you measure in?' }), request('weight 70'));
  assert.equal(result.status, 'clarify'); assert.ok(Object.values(result.measurements).every(value => value === null)); assert.equal(result.note, '');
  assert.deepEqual(parseBodyAdviceResult(result), result);
  assert.throws(() => parseBodyAdviceResult({ ...result, measurements: { ...result.measurements, weightKg: 70 } }));
});

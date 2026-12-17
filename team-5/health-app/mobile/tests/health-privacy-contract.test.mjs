import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const module = { exports: {} };
const source = fs.readFileSync(new URL('../../shared/health-privacy.ts', import.meta.url), 'utf8');
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
  { module, exports: module.exports });
const { healthPrivacy, HEALTH_PRIVACY_VERSION } = module.exports;
const start = '--- Forme onboarding v1 ---', end = '--- End Forme onboarding ---';
const entries = `Terms version: "${HEALTH_PRIVACY_VERSION}"\nOptional health storage: "Yes"\nOptional health AI context: "Yes"`;
const valid = `${start}\n${entries}\n${end}`;
const read = considerations => JSON.parse(JSON.stringify(healthPrivacy({ considerations })));
const denied = { healthStorage: false, healthAI: false, termsVersion: null };

test('normal versioned carriers, CRLF, text prefix/suffix and empty lines remain compatible', () => {
  const allowed = { healthStorage: true, healthAI: true, termsVersion: HEALTH_PRIVACY_VERSION };
  for (const raw of [valid, valid.replaceAll('\n', '\r\n'), `Earlier context\n${valid}\nAdditional context`, valid.replace(entries, `\n${entries}\n`),
    valid.replace(entries, `${entries}\nUnknown future label: "A string"`)]) assert.deepEqual(read(raw), allowed);
  assert.deepEqual(read(valid.replace('Optional health storage: "Yes"', 'Optional health storage: "No"')),
    { healthStorage: false, healthAI: false, termsVersion: HEALTH_PRIVACY_VERSION });
  assert.deepEqual(read(valid.replace('Optional health AI context: "Yes"', 'Optional health AI context: "No"')),
    { healthStorage: true, healthAI: false, termsVersion: HEALTH_PRIVACY_VERSION });
});

test('any duplicate field, including a third Yes after an invalidated duplicate, fails closed', () => {
  for (const key of ['Terms version', 'Optional health storage', 'Optional health AI context', 'Unrelated field']) {
    const value = key === 'Terms version' ? HEALTH_PRIVACY_VERSION : 'Yes';
    for (const repeats of [2, 3]) {
      const body = entries.split('\n').filter(line => !line.startsWith(`${key}: `)).join('\n');
      const duplicated = Array.from({ length: repeats }, (_, index) => `${key}: ${JSON.stringify(index === 1 ? 'No' : value)}`).join('\n');
      assert.deepEqual(read(`${start}\n${body}\n${duplicated}\n${end}`), denied, `${key}/${repeats}`);
    }
  }
});

test('additional, missing, misordered and incomplete marker boundaries cannot grant consent', () => {
  for (const raw of [null, '', 'Profile use acknowledged: Yes', valid + '\n' + valid, start + '\n' + valid,
    valid + '\n' + start, end + '\n' + valid, valid + '\n' + end, valid.replace(end, ''), valid.replace(start, ''),
    valid + '\n--- Forme onboarding v1', '--- End Forme onboarding\n' + valid,
    `${end}\n${entries}\n${start}`, valid.replace(`${start}\n`, `${start} `), valid.replace(`\n${end}`, ` ${end}`)]) {
    assert.deepEqual(read(raw), denied);
  }
});

test('malformed lines and non-string JSON values anywhere in the section fail closed', () => {
  for (const invalid of ['broken line', ': "Yes"', 'Optional health storage:"Yes"', 'Unknown: invalid',
    'Unknown: true', 'Unknown: false', 'Unknown: null', 'Unknown: 1', 'Unknown: []', 'Unknown: {}', 'Unknown: "unterminated']) {
    assert.deepEqual(read(valid.replace(`\n${end}`, `\n${invalid}\n${end}`)), denied, invalid);
  }
  assert.deepEqual(read(valid.replace(HEALTH_PRIVACY_VERSION, '2026-01-01')), denied);
});

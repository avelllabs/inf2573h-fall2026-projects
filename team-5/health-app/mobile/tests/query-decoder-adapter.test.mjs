import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const routerRequire = createRequire(require.resolve('expo-router/package.json'));
const query = routerRequire('query-string');
const { adaptQueryString } = require('../scripts/patch-query-string-decoder.cjs');
const installed = fs.readFileSync(routerRequire.resolve('query-string'), 'utf8');
const original = installed.replace("require('decode-uri-component').default", "require('decode-uri-component')");

test('decoder import adapter accepts only the reviewed source and is idempotent', () => {
  const patched = adaptQueryString(original, '7.1.3', '0.5.1');
  assert.equal(patched, installed);
  assert.equal(adaptQueryString(patched, '7.1.3', '0.5.1'), installed);
  for (const changed of [original + '\n', original.replace('function', 'function changed'), original.replace("require('decode-uri-component')", 'differentImport')]) {
    assert.throws(() => adaptQueryString(changed, '7.1.3', '0.5.1'), /unrecognized source/);
  }
  assert.throws(() => adaptQueryString(original, '7.1.4', '0.5.1'), /unexpected dependency versions/);
  assert.throws(() => adaptQueryString(original, '7.1.3', '0.2.2'), /unexpected dependency versions/);
});

test('real CommonJS query parser preserves UTF-8, repeated keys, flags and encoded delimiters', () => {
  assert.deepEqual({ ...query.parse('code=synthetic-code&state=a%2Bb&next=%2Fplans%3Fday%3D2026-12-03&label=%E5%81%A5%E5%BA%B7&label=fitness&flag&empty=') }, {
    code: 'synthetic-code', state: 'a+b', next: '/plans?day=2026-12-03',
    label: ['健康', 'fitness'], flag: null, empty: '',
  });
  assert.deepEqual({ ...query.parse('value=%E4%BD%A0%ZZ%E5%A5%BD&plus=a+b&literal=%252F') }, {
    value: '你%ZZ好', plus: 'a b', literal: '%2F',
  });
  const values = { text: '健康 & fitness', repeated: ['one', 'two'], flag: null, empty: '' };
  assert.deepEqual({ ...query.parse(query.stringify(values)) }, values);
});

test('Expo Router 57 actually parses and serializes paths using the adapted dependency', () => {
  const { getStateFromPath } = require('expo-router/build/react-navigation/core/getStateFromPath');
  const { getPathFromState } = require('expo-router/build/react-navigation/core/getPathFromState');
  const config = { screens: { Plan: { path: 'plans/:id', parse: { id: Number } } } };
  const state = getStateFromPath('/plans/42?note=%E5%81%A5%E5%BA%B7%20%26%20fitness&bad=%ZZ', config);
  assert.equal(state.routes[0].name, 'Plan');
  assert.deepEqual(state.routes[0].params, { id: 42, bad: '%ZZ', note: '健康 & fitness' });
  assert.equal(getPathFromState(state, config), '/plans/42?bad=%25ZZ&note=%E5%81%A5%E5%BA%B7%20%26%20fitness');
});

test('fixed decoder handles long malformed input in a bounded separate process', () => {
  const result = spawnSync(process.execPath, ['-e', `
    const assert = require('node:assert/strict');
    const query = require('query-string');
    const runs = Array.from({length: 32000}, (_, index) => '%' + Math.floor(index / 256).toString(16).padStart(2, '0') + '%' + (index % 256).toString(16).padStart(2, '0') + 'x').join('');
    const output = query.parse('value=' + runs + '%zz');
    assert.equal(typeof output.value, 'string');
    assert(output.value.endsWith('%zz'));
    assert.equal(query.parse('value=' + '%E0%A4'.repeat(10000)).value.length > 0, true);
  `], { cwd: fileURLToPath(new URL('..', import.meta.url)), encoding: 'utf8', timeout: 10000 });
  assert.equal(result.error, undefined, result.error?.message);
  assert.equal(result.status, 0, result.stderr);
});

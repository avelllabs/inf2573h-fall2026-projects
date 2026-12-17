import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
async function source(name) { const code = readFileSync(new URL(`../src/lib/${name}.ts`, import.meta.url), 'utf8'); const output = ts.transpileModule(code, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText; return import('data:text/javascript;base64,' + Buffer.from(output).toString('base64')); }
const { parseCoachMessage, parseCoachInline } = await source('coach-message');
const { createAppearanceStore, decodeAppearance, appearanceKey, defaultAppearance } = await source('coach-appearance');
const value = (shape = 'spark', palette = 'sage') => ({ shape, palette });
const persisted = appearance => JSON.stringify({ version: 1, ...appearance });

test('readable message blocks preserve paragraphs, ordered markers and Chinese text', () => {
  assert.deepEqual(parseCoachMessage('# 今天的安排\r\n\r\n先热身。\r\n按自己的节奏。\r\n\r\n1. 深蹲\r\n2. 放松\r\n\r\n## 明天\r\n休息。'), [
    { kind: 'heading', text: '今天的安排' }, { kind: 'paragraph', text: '先热身。\n按自己的节奏。' }, { kind: 'list', items: [{ marker: '1.', text: '深蹲' }, { marker: '2.', text: '放松' }] }, { kind: 'heading', text: '明天' }, { kind: 'paragraph', text: '休息。' },
  ]);
});
test('HTML, unsafe links and unsupported formatting remain text, never executable markup', () => {
  const raw = '<script>alert(1)</script>\n[open](javascript:alert(1))\n![remote](https://example.test/tracker)';
  assert.deepEqual(parseCoachMessage(raw), [{ kind: 'paragraph', text: raw }]);
  assert.deepEqual(parseCoachInline(raw), [{ kind: 'text', text: raw }]);
});
test('code fences preserve literal list markers and incomplete fences retain their content', () => {
  assert.deepEqual(parseCoachMessage('```txt\n# literal\n- literal\n```\n\nAfter'), [{ kind: 'code', text: '# literal\n- literal' }, { kind: 'paragraph', text: 'After' }]);
  assert.deepEqual(parseCoachMessage('```\nunfinished'), [{ kind: 'code', text: 'unfinished' }]);
  assert.deepEqual(parseCoachMessage(''), []);
});
test('inline emphasis does not lose unmatched delimiters or trailing text', () => {
  assert.deepEqual(parseCoachInline('Keep **steady** at `RPE 6`, then **unfinished'), [{kind:'text',text:'Keep '},{kind:'strong',text:'steady'},{kind:'text',text:' at '},{kind:'code',text:'RPE 6'},{kind:'text',text:', then **unfinished'}]);
});
test('corrupt, future and unknown appearance values fall back to allowlisted local choices', () => {
  for (const raw of [null, '{bad', 'null', '[]', '{"version":2,"shape":"spark"}']) assert.deepEqual(decodeAppearance(raw), defaultAppearance);
  assert.deepEqual(decodeAppearance('{"version":1,"shape":"<img>","palette":"sage","url":"https://tracker"}'), value('pebble','sage'));
  assert.throws(() => appearanceKey('   '));
  assert.notEqual(appearanceKey('account/a'), appearanceKey('account%2Fa'));
});
test('account snapshots and stored appearance are isolated, including after a new store/reload', async () => {
  const db = new Map(); const storage = { getItem: async key => db.get(key) ?? null, setItem: async (key, value) => { db.set(key, value); } };
  const first = createAppearanceStore(storage); let updates = 0; const stop = first.subscribe('a', () => updates++);
  await first.load('a'); await first.save('a', value()); await first.load('b');
  assert.deepEqual(first.snapshot('b').appearance, defaultAppearance); assert.deepEqual(first.snapshot('a').appearance, value()); assert.equal(updates,2); stop();
  const second = createAppearanceStore(storage); await second.load('a'); assert.deepEqual(second.snapshot('a').appearance, value());
  assert.equal(db.size,1); assert.equal(db.get(appearanceKey('a')), persisted(value()));
});
test('an older load cannot overwrite a confirmed appearance save', async () => {
  let resolveRead; const store = createAppearanceStore({ getItem: () => new Promise(resolve => { resolveRead = resolve; }), setItem: async () => {} });
  const loading = store.load('a'); await store.save('a', value()); resolveRead(persisted(value('sprout','lilac'))); await loading;
  assert.deepEqual(store.snapshot('a').appearance, value()); assert.equal(store.snapshot('a').ready,true);
});
test('writes are serialized, failed writes keep the confirmed value and later retries work', async () => {
  let fail = false; let hold; const writes = []; const store = createAppearanceStore({ getItem: async () => null, setItem: async (_, raw) => { writes.push(JSON.parse(raw).shape); if (fail) throw new Error('storage full'); if (writes.length === 1) await new Promise(resolve => { hold = resolve; }); } });
  const first = store.save('a', value('sprout')); const second = store.save('a', value('spark')); await Promise.resolve(); assert.deepEqual(writes,['sprout']); hold(); await Promise.all([first,second]); assert.deepEqual(writes,['sprout','spark']);
  fail = true; await assert.rejects(store.save('a', value('pebble'))); assert.deepEqual(store.snapshot('a').appearance,value('spark')); assert.equal(store.snapshot('a').error,'save');
  fail = false; await store.save('a',value('pebble')); assert.deepEqual(store.snapshot('a').appearance,value('pebble')); assert.equal(store.snapshot('a').error,null);
});
test('storage read failure is visible and does not prevent an explicit repair save', async () => {
  const store = createAppearanceStore({ getItem: async () => { throw new Error('storage offline'); }, setItem: async () => {} }); await store.load('a');
  assert.equal(store.snapshot('a').ready,true); assert.equal(store.snapshot('a').error,'load'); await store.save('a',value()); assert.equal(store.snapshot('a').error,null);
});

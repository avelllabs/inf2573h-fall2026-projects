import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function load(path, dependencies = {}) {
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(new URL(path, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInNewContext(code, { module, exports: module.exports, require: name => { assert(name in dependencies, name); return dependencies[name]; } });
  return module.exports;
}
const core = load('../src/lib/sensitive-storage.ts');
function backing() {
  const values = new Map(), state = { rejectWrite: () => false, rejectRemove: () => false, writes: [] };
  return { values, state,
    async getItem(key) { return values.get(key) ?? null; },
    async setItem(key, value) { if (state.rejectWrite(key, value)) throw new Error('synthetic write failure'); state.writes.push([key, value]); values.set(key, value); },
    async removeItem(key) { if (state.rejectRemove(key)) throw new Error('synthetic delete failure'); values.delete(key); },
  };
}
function secure(back) { let revision = 0; return core.createChunkedPrivateStorage(back, () => 'revision-' + ++revision); }
const key = 'form.workout.feedback.v1.synthetic-owner';
const valid = raw => { if (JSON.parse(raw).userId !== 'synthetic-owner') throw new Error('foreign owner'); };
const payload = JSON.stringify({ userId: 'synthetic-owner', feedback: 'pain', note: 'Synthetic test only' });

test('large Unicode recovery payloads use small encrypted items and round-trip exactly', async () => {
  const back = backing(), store = secure(back), text = '🌿中文'.repeat(20000);
  await store.setItem(key, text);
  assert.equal(await store.getItem(key), text);
  assert(back.state.writes.every(([, value]) => Buffer.byteLength(value, 'utf8') <= 2048));
  await store.removeItem(key); assert.equal(back.values.size, 0);
});

test('interrupted replacement keeps the last complete generation and all failed chunks are discoverable after restart', async () => {
  const back = backing(), store = secure(back);
  await store.setItem(key, 'old complete recovery');
  back.state.rejectWrite = name => name.endsWith('revision-2.1');
  await assert.rejects(store.setItem(key, 'new synthetic'.repeat(100)), /write failure/);
  assert.equal(await store.getItem(key), 'old complete recovery');
  assert(back.values.has(key + '.revision-2.0'));
  const restarted = core.createChunkedPrivateStorage(back, () => 'restarted');
  await restarted.removeItem(key); assert.equal(back.values.size, 0);
});

test('failure at commit cannot replace the old recovery snapshot', async () => {
  const back = backing(), store = secure(back);
  await store.setItem(key, 'last complete');
  back.state.rejectWrite = (name, raw) => name === key && JSON.parse(raw).current?.revision === 'revision-2';
  await assert.rejects(store.setItem(key, 'next complete'), /write failure/);
  assert.equal(await store.getItem(key), 'last complete');
  await store.removeItem(key); assert.equal(back.values.size, 0);
});

test('post-commit cleanup failure preserves the new payload and a retryable pointer to older ciphertext', async () => {
  const back = backing(), store = secure(back);
  await store.setItem(key, 'old'); back.state.rejectRemove = name => name.endsWith('revision-1.0');
  await store.setItem(key, 'new'); assert.equal(await store.getItem(key), 'new');
  await assert.rejects(store.removeItem(key), /delete failure/); assert(back.values.has(key));
  back.state.rejectRemove = () => false;
  await store.removeItem(key); assert.equal(back.values.size, 0);
});

test('queued deletion drains an in-flight encrypted write and leaves no orphan chunks', async () => {
  const back = backing(); let unblock, signal;
  const started = new Promise(resolve => { signal = resolve; }), wait = new Promise(resolve => { unblock = resolve; });
  const write = back.setItem;
  back.setItem = async (name, value) => { if (name.endsWith('.0')) { signal(); await wait; } await write(name, value); };
  const store = secure(back), writing = store.setItem(key, payload); await started;
  const clearing = store.removeItem(key); unblock(); await Promise.all([writing, clearing]);
  assert.equal(back.values.size, 0);
});

test('owned legacy recovery migrates only after encrypted commit and exact readback', async () => {
  const back = backing(), store = secure(back), legacy = backing(); legacy.values.set(key, payload);
  assert.equal(await core.migratePrivateItem(key, store, legacy, valid), payload);
  assert.equal(legacy.values.size, 0); assert.equal(await store.getItem(key + '.secure.v1'), payload);
  assert.equal(legacy.state.writes.length, 0);
});

test('owner mismatch, encrypted-storage failure and readback failure preserve pending plaintext recovery', async () => {
  for (const failure of ['owner', 'write', 'verify']) {
    const back = backing(), store = secure(back), legacy = backing();
    legacy.values.set(key, failure === 'owner' ? JSON.stringify({ userId: 'other' }) : payload);
    if (failure === 'write') back.state.rejectWrite = () => true;
    if (failure === 'verify') { let reads = 0; const read = store.getItem; store.getItem = async name => ++reads === 2 ? null : read(name); }
    await assert.rejects(core.migratePrivateItem(key, store, legacy, valid));
    assert(legacy.values.has(key));
    if (failure === 'owner') assert.equal(back.values.size, 0);
  }
});

test('legacy cleanup failure retains a verified encrypted copy and retries without losing feedback', async () => {
  const store = secure(backing()), legacy = backing(); legacy.values.set(key, payload); legacy.state.rejectRemove = () => true;
  await assert.rejects(core.migratePrivateItem(key, store, legacy, valid), /delete failure/);
  assert.equal(await store.getItem(key + '.secure.v1'), payload); assert(legacy.values.has(key));
  legacy.state.rejectRemove = () => false;
  assert.equal(await core.migratePrivateItem(key, store, legacy, valid), payload); assert.equal(legacy.values.size, 0);
});

test('web adapter is memory-only; native adapter applies device-only Keychain accessibility to every write', async () => {
  for (const OS of ['web', 'ios', 'android']) {
    const back = backing(), options = []; let id = 0;
    const api = load('../src/lib/private-device-storage.ts', {
      'react-native': { Platform: { OS } }, 'expo-crypto': { randomUUID: () => 'test-' + ++id }, './sensitive-storage': core,
      'expo-secure-store': { WHEN_UNLOCKED_THIS_DEVICE_ONLY: 7, getItemAsync: back.getItem, deleteItemAsync: back.removeItem,
        setItemAsync: async (key, value, option) => { options.push(option); await back.setItem(key, value); } },
    }).privateDeviceStorage;
    await api.setItem(key, payload); assert.equal(await api.getItem(key), payload);
    if (OS === 'web') assert.equal(back.values.size, 0);
    else assert(options.length > 0 && options.every(value => value.keychainAccessible === 7));
    await api.removeItem(key); assert.equal(back.values.size, 0);
  }
});

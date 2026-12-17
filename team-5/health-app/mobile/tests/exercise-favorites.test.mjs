import test from 'node:test';
import assert from 'node:assert/strict';
import { mobileModule } from './helpers/workout-modules.mjs';
const { createExerciseFavoritesStore } = await import(mobileModule('src/lib/exercise-favorites.ts'));
const allowed = new Set(['bodyweight_squat', 'dumbbell_goblet_squat', 'plank']);
const key = owner => `forme.exercise-favorites.v1.${encodeURIComponent(owner)}`;
function setup(overrides = {}) {
  const values = new Map(), writes = [];
  const storage = { getItem: async key => values.get(key) ?? null, setItem: async (key, value) => { writes.push(key); values.set(key, value); }, removeItem: async key => { values.delete(key); }, ...overrides };
  return { values, writes, storage, store: createExerciseFavoritesStore(storage, allowed) };
}
test('favorites stay private to owner and restore without touching plans', async () => {
  const { store, values, storage } = setup();
  await store.toggle('alice', 'bodyweight_squat');
  await store.load('bob');
  assert.deepEqual(store.snapshot('alice').ids, ['bodyweight_squat']);
  assert.deepEqual(store.snapshot('bob').ids, []);
  assert.deepEqual([...values.keys()], [key('alice')]);
  const restarted = createExerciseFavoritesStore(storage, allowed);
  await restarted.load('alice');
  assert.deepEqual(restarted.snapshot('alice').ids, ['bodyweight_squat']);
});
test('queued changes compose and double toggles cancel without lost favorites', async () => {
  const { store } = setup();
  await store.load('alice');
  await Promise.all([store.toggle('alice', 'bodyweight_squat'), store.toggle('alice', 'plank'), store.toggle('alice', 'bodyweight_squat')]);
  assert.deepEqual(store.snapshot('alice').ids, ['plank']);
  assert.equal(store.snapshot('alice').busy, false);
});
test('unknown exercise and anonymous owner never write', async () => {
  const { store, writes } = setup();
  await assert.rejects(store.toggle('', 'plank'), /ACCOUNT_REQUIRED/);
  await assert.rejects(store.toggle('alice', 'unknown'), /UNKNOWN_EXERCISE/);
  assert.deepEqual(writes, []);
});
test('failed persistence leaves the previously saved favorite state and supports explicit retry', async () => {
  let fail = false;
  const { store } = setup({ setItem: async () => { if (fail) throw new Error('offline device storage'); } });
  await store.toggle('alice', 'plank'); fail = true;
  await assert.rejects(store.toggle('alice', 'bodyweight_squat'));
  assert.deepEqual(store.snapshot('alice').ids, ['plank']);
  assert.equal(store.snapshot('alice').error, 'save'); assert.equal(store.snapshot('alice').busy, false);
  fail = false; await store.toggle('alice', 'bodyweight_squat');
  assert.deepEqual(store.snapshot('alice').ids, ['plank', 'bodyweight_squat']);
  assert.equal(store.snapshot('alice').error, null);
});
test('wrong-owner or corrupt storage is retained and cannot be silently overwritten', async () => {
  for (const raw of ['broken', JSON.stringify({ version: 1, owner: 'bob', ids: ['plank'] }), JSON.stringify({ version: 1, owner: 'alice', ids: [4] })]) {
    const { store, values, writes } = setup(); values.set(key('alice'), raw);
    await store.load('alice');
    assert.equal(store.snapshot('alice').error, 'load');
    await assert.rejects(store.toggle('alice', 'plank'), /FAVORITES_NOT_LOADED/);
    assert.equal(values.get(key('alice')), raw); assert.deepEqual(writes, []);
  }
});
test('late hydration cannot revive deleted-account preferences', async () => {
  let release;
  const { store } = setup({ getItem: () => new Promise(resolve => { release = resolve; }) });
  const loading = store.load('alice');
  await store.clear('alice');
  release(JSON.stringify({ version: 1, owner: 'alice', ids: ['plank'] })); await loading;
  assert.deepEqual(store.snapshot('alice').ids, []);
  await assert.rejects(store.toggle('alice', 'plank'), /ACCOUNT_DELETED/);
});
test('account deletion drains an in-flight write then removes its copy', async () => {
  let release;
  const values = new Map();
  const { store } = setup({ setItem: (name, value) => new Promise(resolve => { release = () => { values.set(name, value); resolve(); }; }), removeItem: async name => values.delete(name) });
  await store.load('alice');
  const saving = store.toggle('alice', 'plank');
  await new Promise(resolve => setImmediate(resolve));
  const clearing = store.clear('alice'); release();
  await Promise.all([saving, clearing]);
  assert.equal(values.has(key('alice')), false); assert.deepEqual(store.snapshot('alice').ids, []);
});

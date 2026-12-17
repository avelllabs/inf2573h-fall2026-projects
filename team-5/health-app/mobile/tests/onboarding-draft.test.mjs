import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

const cardKeys = ['goal', 'available_minutes', 'considerations', 'experience', 'equipment', 'plan_period', 'diet_preferences', 'cuisine_preferences', 'meals_per_day', 'allergies', 'sleep_target_hours', 'usual_bedtime', 'usual_wake_time'];

async function loadDraftModule(os) {
  const source = fs.readFileSync(new URL('../src/lib/onboarding-draft.ts', import.meta.url), 'utf8')
    .replace("import {Platform} from 'react-native';", `const Platform={OS:'${os}'};`)
    .replace("import * as SecureStore from 'expo-secure-store';", 'const SecureStore={getItemAsync:async key=>globalThis.__draftStorage.getItem(key),setItemAsync:async (key,value)=>globalThis.__draftStorage.setItem(key,value),deleteItemAsync:async key=>globalThis.__draftStorage.removeItem(key)};');
  assert.doesNotMatch(source, /from 'react-native'|from 'expo-secure-store'/);
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  return import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
}

test('new people start with every optional answer empty', async () => {
  const api = await loadDraftModule('ios');
  assert.deepEqual(Object.keys(api.emptyDraft), cardKeys);
  assert.ok(Object.values(api.emptyDraft).every(value => value === ''));
  assert.ok(Object.isFrozen(api.emptyDraft));
  assert.deepEqual(api.draftFromProfile(null), api.emptyDraft);
  assert.deepEqual(api.draftFromProfile(undefined), api.emptyDraft);
  assert.notEqual(api.draftFromProfile(null), api.emptyDraft);
});

test('editing pre-fills all supported preferences and leaves account metadata out of the draft', async () => {
  const api = await loadDraftModule('android');
  const profile = {
    user_id: 'TEST-user', goal: 'restart gently', experience: null, available_minutes: 35, equipment: 'exercise mat\ngym access',
    considerations: 'careful with knees\nNotes: TEST synthetic note', diet_preferences: 'vegetarian', cuisine_preferences: 'Chinese',
    meals_per_day: 3, allergies: 'peanut allergy', plan_period: '1 week', assistant_name: 'TEST Coach', sleep_target_hours: 7.5,
    usual_bedtime: '23:30', usual_wake_time: '07:00', onboarding_completed_at: '2026-10-09T15:00:00Z', updated_at: '2026-10-09T15:00:00Z',
  };
  const draft = api.draftFromProfile(profile);
  assert.deepEqual(draft, {
    goal: 'restart gently', available_minutes: '35', considerations: 'careful with knees\nNotes: TEST synthetic note',
    experience: '', equipment: 'exercise mat\ngym access',
    plan_period: '1 week', diet_preferences: 'vegetarian', cuisine_preferences: 'Chinese', meals_per_day: '3', allergies: 'peanut allergy', sleep_target_hours: '7.5', usual_bedtime: '23:30', usual_wake_time: '07:00',
  });
  assert.equal(api.draftFromProfile({ available_minutes: Number.NaN }).available_minutes, '');
});

test('guest drafts keep only card answers on web and native storage', async () => {
  for (const os of ['web', 'android']) {
    const stored = new Map();
    const storage = { getItem: key => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value), removeItem: key => stored.delete(key) };
    globalThis.__draftStorage = storage;
    globalThis.sessionStorage = storage;
    const api = await loadDraftModule(os);
    try {
      // Drafts from both the earlier broad flow and the recent four-card flow retain their answers.
      const legacy = { goal: 'TEST custom goal', available_minutes: '35', allergies: 'TEST unknown allergy', sleep_target_hours: '7.25', cuisine_preferences: 'Chinese', usual_bedtime: '23:45' };
      stored.set('form.onboarding.guest.v1', JSON.stringify(legacy));
      const draft = await api.readDraft();
      assert.deepEqual(Object.keys(draft), cardKeys);
      assert.equal(draft.goal, 'TEST custom goal');
      assert.equal(draft.available_minutes, '35');
      assert.equal(draft.considerations, '');
      for (const field of ['allergies', 'sleep_target_hours', 'cuisine_preferences', 'usual_bedtime']) assert.equal(draft[field], legacy[field]);
      assert.equal(draft.usual_wake_time, '', 'missing clock endpoints never become an example time');
      const updated = { ...draft, considerations: 'diabetes\nNotes: TEST synthetic', equipment: 'dumbbells\nresistance bands' };
      await api.writeDraft({ ...updated, assistant_name: 'TEST should not be written' });
      assert.deepEqual(await api.readDraft(), updated);
      if(os==='web')assert.equal(stored.size,0,'browser health answers live in memory only');
      else assert.equal(JSON.parse(stored.get('form.onboarding.guest.v1')).format,'chunks-v1');
      await api.clearDraft();
      assert.equal(await api.readDraft(), null);
      for (const broken of ['not-json', 'null', '[]', '"text"']) {
        await api.clearDraft();
        stored.set('form.onboarding.guest.v1', broken);
        assert.equal(await api.readDraft(), null, broken);
      }
      await api.clearDraft();
      stored.set('form.onboarding.guest.v1', JSON.stringify({ available_minutes: 30, goal: null, equipment: 'x'.repeat(2500) }));
      const coerced = await api.readDraft();
      assert.equal(coerced.available_minutes, '');
      assert.equal(coerced.goal, '');
      assert.equal(coerced.equipment.length, 2000);
      await api.clearDraft();
    } finally { delete globalThis.__draftStorage; delete globalThis.sessionStorage; }
  }
});

test('account deletion drains native draft writes and cannot erase another owner', async () => {
  const stored = new Map(); let release, waiting = false;
  const wait = new Promise(resolve => { release = resolve; });
  globalThis.__draftStorage = {
    getItem: key => stored.get(key) ?? null,
    async setItem(key, value) { if (waiting) await wait; stored.set(key, value); },
    removeItem: key => stored.delete(key),
  };
  try {
    const api = await loadDraftModule('android');
    const progress = { draft: { ...api.emptyDraft, goal: 'TEST synthetic draft' }, base: api.emptyDraft, step: 3 };
    await api.writeOnboardingProgress(progress, 'synthetic-retained-owner');
    waiting = true;
    const writing = api.writeOnboardingProgress(progress, 'synthetic-deleted-owner');
    await new Promise(resolve => setImmediate(resolve));
    const clearing = api.clearOnboardingForDeletedAccount('synthetic-deleted-owner');
    release(); await Promise.all([writing, clearing]);
    assert.equal(await api.readOnboardingProgress('synthetic-deleted-owner'), null);
    assert.deepEqual(await api.readOnboardingProgress('synthetic-retained-owner'), progress);
    await assert.rejects(api.writeOnboardingProgress(progress, 'synthetic-deleted-owner'), /ACCOUNT_DELETED/);
    await api.clearOnboardingForDeletedAccount('synthetic-retained-owner'); assert.equal(stored.size, 0);
  } finally { delete globalThis.__draftStorage; }
});

test('failed native deletion retains its chunk manifest for an exact cleanup retry', async () => {
  const stored = new Map(); let fail = false;
  globalThis.__draftStorage = {
    getItem: key => stored.get(key) ?? null,
    setItem: (key, value) => stored.set(key, value),
    removeItem(key) { if (fail && /\.0$/.test(key)) throw Error('synthetic device failure'); stored.delete(key); },
  };
  try {
    const api = await loadDraftModule('ios'), account = 'synthetic-failed-cleanup';
    await api.writeOnboardingProgress({ draft: api.emptyDraft, base: api.emptyDraft, step: 0 }, account);
    fail = true; await assert.rejects(api.clearOnboardingForDeletedAccount(account));
    assert([...stored.values()].some(value => value.includes('chunks-v1')));
    fail = false; await api.clearOnboardingForDeletedAccount(account); assert.equal(stored.size, 0);
  } finally { delete globalThis.__draftStorage; }
});

test('native guest drafts support large health answers and retain interrupted cleanup identities', async () => {
  const stored = new Map(); let rejectChunk = false, rejectCleanup = false;
  globalThis.__draftStorage = {
    getItem: key => stored.get(key) ?? null,
    setItem(key, value) { assert(Buffer.byteLength(value, 'utf8') <= 2048); if (rejectChunk && key.endsWith('.1')) throw Error('synthetic write failure'); stored.set(key, value); },
    removeItem(key) { if (rejectCleanup && key.endsWith('.0')) throw Error('synthetic delete failure'); stored.delete(key); },
  };
  try {
    const api = await loadDraftModule('ios'), first = { ...api.emptyDraft, considerations: '🌿'.repeat(900) };
    await api.writeDraft(first); assert.deepEqual(await api.readDraft(), first);
    rejectChunk = true; rejectCleanup = true;
    await assert.rejects(api.writeDraft({ ...first, goal: 'Synthetic replacement' }), /write failure/);
    assert.deepEqual(await api.readDraft(), first); assert(stored.has('form.onboarding.guest.v1.pending'));
    rejectChunk = false; rejectCleanup = false; await api.clearDraft(); assert.equal(stored.size, 0);
  } finally { delete globalThis.__draftStorage; }
});

test('web progress and guest answers never write browser storage and clear removes old copies', async () => {
  const stored = new Map();
  const storage = { getItem: key => stored.get(key) ?? null, setItem: () => assert.fail('sensitive browser persistence'), removeItem: key => stored.delete(key) };
  globalThis.sessionStorage = storage; globalThis.localStorage = storage;
  try {
    const api = await loadDraftModule('web'), draft = { ...api.emptyDraft, considerations: 'Synthetic health context' };
    await api.writeDraft(draft); await api.writeOnboardingProgress({ draft, base: api.emptyDraft, step: 3 }, 'synthetic-web-owner');
    assert.deepEqual(await api.readDraft(), draft); assert.equal((await api.readOnboardingProgress('synthetic-web-owner')).draft.considerations, draft.considerations);
    assert.equal(stored.size, 0);
    await api.clearOnboardingForDeletedAccount('synthetic-web-owner'); await api.clearDraft();
    assert.equal(await api.readDraft(), null); assert.equal(await api.readOnboardingProgress('synthetic-web-owner'), null);
  } finally { delete globalThis.sessionStorage; delete globalThis.localStorage; }
});

import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function evaluate(path, dependencies = {}) {
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(new URL(path, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true } }).outputText;
  vm.runInNewContext(code, { module, Error, exports: module.exports, require(name) { assert(name in dependencies, `Unexpected dependency ${name}`); return dependencies[name]; } });
  return module.exports;
}
const tick = () => new Promise(resolve => setImmediate(resolve));
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };
const user = '10000000-0000-4000-8000-000000000001', other = '20000000-0000-4000-8000-000000000002';
const api = evaluate('../src/lib/account-deletion.ts', { '@supabase/supabase-js': { FunctionsHttpError: class extends Error {} }, './account-request': {}, './deleted-account-cleanup': {} });

function operation({ outcome, cleanup } = {}) {
  let current = user, calls = 0, captured = 0; const cleaned = [], tokens = [];
  const op = api.createAccountDeletionOperation(user, {
    capture: async () => { captured++; return { userId: user, authorization: 'Bearer synthetic-original' }; },
    currentAccount: async () => current,
    remove: async account => { calls++; tokens.push(account.authorization); return outcome ? outcome(calls) : { deleted: true, user_id: user }; },
    cleanup: async owner => { cleaned.push(owner); await cleanup?.(cleaned.length); },
  });
  return { op, cleaned, tokens, switchAccount: value => { current = value; }, get calls() { return calls; }, get captured() { return captured; } };
}
test('deletion requires exact confirmation and coalesces repeated presses before any await', async () => {
  const wait = deferred(), app = operation({ outcome: async () => { await wait.promise; return { deleted: true, user_id: user }; } });
  await assert.rejects(app.op.run('delete'), /Type DELETE/); assert.equal(app.calls, 0);
  const first = app.op.run('DELETE'), repeated = app.op.run('DELETE'); assert.equal(first, repeated);
  await tick(); assert.equal(app.calls, 1); wait.resolve(); await first;
  assert.equal(app.op.deleted, true); assert.deepEqual(app.cleaned, [user]);
});
test('a lost response retries the same captured token without claiming deletion before a receipt', async () => {
  const app = operation({ outcome: count => { if (count === 1) throw Error('synthetic connection lost'); return { deleted: true, user_id: user }; } });
  await assert.rejects(app.op.run('DELETE'), /may already have been deleted/); assert.equal(app.op.deleted, false); assert.deepEqual(app.cleaned, []);
  await app.op.run('DELETE'); assert.equal(app.captured, 1); assert.equal(app.calls, 2);
  assert.deepEqual(app.tokens, ['Bearer synthetic-original', 'Bearer synthetic-original']);
});
test('wrong-owner receipts and 401 are never deletion success', async () => {
  for (const outcome of [() => ({ deleted: true, user_id: other }), () => ({ deleted: false, user_id: user }), () => { throw new api.AccountDeletionError('SIGN_IN_REQUIRED', 'Sign in again'); }]) {
    const app = operation({ outcome }); await assert.rejects(app.op.run('DELETE')); assert.equal(app.op.deleted, false); assert.deepEqual(app.cleaned, []);
  }
});
test('account changes before a send or uncertain retry cannot delete another account', async () => {
  const app = operation(); app.switchAccount(other); await assert.rejects(app.op.run('DELETE'), /account changed/); assert.equal(app.calls, 0);
  const retry = operation({ outcome: () => { throw Error('lost'); } }); await assert.rejects(retry.op.run('DELETE')); retry.switchAccount(null);
  await assert.rejects(retry.op.run('DELETE'), /account changed/); assert.equal(retry.calls, 1);
});
test('verified deletion cleans its original owner even after switching, and cleanup retry never deletes again', async () => {
  const wait = deferred(), app = operation({ outcome: async () => { await wait.promise; return { deleted: true, user_id: user }; }, cleanup: count => { if (count === 1) throw Error('device full'); } });
  const request = app.op.run('DELETE'); await tick(); app.switchAccount(other); wait.resolve();
  await assert.rejects(request, /account has been deleted/); assert.equal(app.op.deleted, true);
  await app.op.run('DELETE'); assert.equal(app.calls, 1); assert.deepEqual(app.cleaned, [user, user]);
});

function cleanupHarness() {
  const stored = new Map(), calls = []; let current = user, failure = '', signOuts = 0;
  const storage = { getAllKeys: async () => [...stored.keys()], getItem: async key => stored.get(key) ?? null, setItem: async (key, value) => { stored.set(key, value); }, removeItem: async key => { stored.delete(key); } };
  const clean = name => async owner => { calls.push([name, owner]); if (failure === name) throw Error('synthetic cleanup failure'); };
  const cleanup = evaluate('../src/lib/deleted-account-cleanup.ts', {
    '@react-native-async-storage/async-storage': storage,
    './onboarding-draft': { clearOnboardingForDeletedAccount: clean('onboarding'), clearDraft: clean('guest') },
    './workout-context': { clearWorkoutForDeletedAccount: clean('workout') },
    './exercise-favorites-context': { clearExerciseFavoritesForDeletedAccount: clean('favorites') },
    './watch-sync': { clearWatchForDeletedAccount: clean('watch') },
    './use-chat-text-size': { clearChatTextForDeletedAccount: clean('text') },
    './use-coach-appearance': { clearAppearanceForDeletedAccount: clean('appearance') },
    './body-advice': { clearBodyReviewForAccount: owner => calls.push(['body', owner]) },
    './notifications': { clearRemindersAfterAccountDeletion: clean('reminders') },
    './supabase': { retireDeletedAccountSession: async (owner,beforeRemove) => { if(current===owner){await beforeRemove();signOuts++;current=null;} } },
  });
  return { cleanup, calls, stored, set current(value) { current = value; }, set failure(value) { failure = value; }, get signOuts() { return signOuts; } };
}
test('cleanup attempts every owned store and retains a nonhealth receipt for startup recovery', async () => {
  const app = cleanupHarness(); app.failure = 'workout';
  await assert.rejects(app.cleanup.finishDeletedAccountCleanup(user)); assert.equal(app.calls.length, 8); assert(app.calls.some(([name, owner]) => name === 'favorites' && owner === user)); assert(app.calls.some(([name, owner]) => name === 'watch' && owner === user)); assert.equal(app.signOuts, 0);
  assert.deepEqual([...app.stored.values()].map(JSON.parse), [{ version: 1, user_id: user }]);
  app.failure = ''; await app.cleanup.resumeDeletedAccountCleanup(); assert.equal(app.signOuts, 1); assert.equal(app.stored.size, 0);
});
test('old-account cleanup never signs out a switched user or erases that user guest draft', async () => {
  const app = cleanupHarness(); app.current = other; await app.cleanup.finishDeletedAccountCleanup(user);
  assert.equal(app.signOuts, 0); assert.equal(app.calls.some(([name]) => name === 'guest'), false);
  assert(app.calls.every(([, owner]) => owner === user)); assert.equal(app.stored.size, 0);
});
test('startup recovery ignores unrelated storage and malformed cleanup markers', async () => {
  const app = cleanupHarness(); app.stored.set('unrelated.health', 'synthetic'); app.stored.set('form.deleted-account.cleanup.v1.' + user, JSON.stringify({ version: 1, user_id: other }));
  await app.cleanup.resumeDeletedAccountCleanup(); assert.deepEqual(app.calls, []); assert.equal(app.stored.size, 2);
});

test('preference retirement drains a pending write and cannot restore deleted account values', async () => {
  for (const [file, factory, value, fallback] of [
    ['chat-text-size.ts', 'createChatTextStore', 'large', snapshot => snapshot.size === 'default'],
    ['coach-appearance.ts', 'createAppearanceStore', { shape: 'spark', palette: 'lilac' }, snapshot => snapshot.appearance.shape === 'pebble'],
  ]) {
    const wait = deferred(), stored = new Map();
    const storage = { getItem: async key => stored.get(key) ?? null, setItem: async (key, next) => { await wait.promise; stored.set(key, next); }, removeItem: async key => { stored.delete(key); } };
    const store = evaluate('../src/lib/' + file)[factory](storage);
    const writing = store.save(user, value); await tick(); const clearing = store.clear(user); wait.resolve(); await Promise.all([writing, clearing]);
    assert.equal(stored.size, 0); assert(fallback(store.snapshot(user))); await assert.rejects(store.save(user, value), /ACCOUNT_DELETED/);
    await store.save(other, value); assert.equal(stored.size, 1);
  }
});

const flatten = node => Array.isArray(node) ? node.flatMap(flatten) : node && typeof node === 'object' ? [node, ...flatten(node.props?.children)] : [];
function uiHarness() {
  const cells = []; let cursor = 0, runs = 0, reject = false; const wait = deferred();
  const element = (type, props, ...children) => ({ type, props: { ...props, children } });
  const react = { __esModule: true, default: { createElement: element, Fragment: 'Fragment' }, useEffect() {}, useState(initial) { const index = cursor++; if (!(index in cells)) cells[index] = initial; return [cells[index], value => { cells[index] = value; }]; }, useRef(initial) { const index = cursor++; if (!(index in cells)) cells[index] = { current: initial }; return cells[index]; } };
  const component = evaluate('../src/components/DeleteAccount.tsx', {
    react, 'react-native': { KeyboardAvoidingView: 'Keyboard', Modal: 'Modal', Platform: { OS: 'ios' }, ScrollView: 'Scroll', Text: 'Text', TextInput: 'Input', View: 'View' },
    'react-native-safe-area-context': { SafeAreaView: 'Safe' }, '../theme': { useAppTheme: () => ({ colors: {}, styles: {} }) }, '../lib/apple-design': { useAppleDesign: () => ({ reducedMotion: true }) }, '../lib/session': {},
    '../lib/account-deletion': { accountDeletionOperation: () => ({ deleted: false, run: async () => { runs++; await wait.promise; if (reject) throw Error('synthetic offline'); } }) }, './ui': { Button: 'Button', Message: 'Message' }, './MotionPressable': { MotionPressable: 'Press' },
  }).AccountDeletion;
  return { render() { cursor = 0; return component({ account: user, email: 'synthetic@example.invalid' }); }, get runs() { return runs; }, fail() { reject = true; wait.resolve(); }, finish() { wait.resolve(); } };
}
test('Delete account UI requires deliberate entry, preserves cancel, and locks duplicate destructive presses', async () => {
  const app = uiHarness(), find = (predicate) => flatten(app.render()).find(predicate).props;
  find(node => node.props?.accessibilityLabel === 'Delete account').onPress();
  assert.equal(find(node => node.type === 'Modal').visible, true);
  assert.equal(find(node => node.type === 'Modal').animationType, 'none');
  const remove = () => find(node => node.type === 'Press' && node.props.accessibilityState);
  assert.equal(remove().disabled, true); remove().onPress(); assert.equal(app.runs, 0);
  find(node => node.type === 'Input').onChangeText('DELETE'); assert.equal(remove().disabled, false);
  const press = remove().onPress; press(); press(); assert.equal(app.runs, 1); assert.equal(remove().disabled, true);
  find(node => node.type === 'Modal').onRequestClose(); assert.equal(find(node => node.type === 'Modal').visible, true);
  app.fail(); await tick(); assert.equal(remove().disabled, false); assert.equal(find(node => node.type === 'Input').value, 'DELETE');
  assert.equal(find(node => node.type === 'Message').text, 'synthetic offline');
  find(node => node.type === 'Button' && node.props.title === 'Close').onPress(); assert.equal(find(node => node.type === 'Modal').visible, false);
});

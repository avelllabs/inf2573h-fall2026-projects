import test from 'node:test';
import assert from 'node:assert/strict';
import { moduleUrl, readMobile, workoutModule, catalog } from './helpers/workout-modules.mjs';

const watchUrl = moduleUrl(readMobile('../shared/watch.ts').replace("from './workout'", `from '${workoutModule}'`));
const { makeWatchPlan, parseWatchPlan, parseWatchResult, watchJson } = await import(watchUrl);
const { createWatchSync } = await import(moduleUrl(readMobile('src/lib/watch-sync-engine.ts').replace("from '../../../shared/watch'", `from '${watchUrl}'`)));
const { createWatchStorage } = await import(moduleUrl(readMobile('src/lib/watch-storage.ts')));
const owner = '11111111-1111-4111-8111-111111111111';
const other = '99999999-9999-4999-8999-999999999999';
const pairing = '22222222-2222-4222-8222-222222222222';
const session = '33333333-3333-4333-8333-333333333333';
const epoch = Date.UTC(2026, 11, 3, 12);
const move = catalog.exercises.find(e => e.trainingMode === 'strength' && e.equipmentIds.includes('dumbbells'));
const routine = {
  id: '44444444-4444-4444-8444-444444444444', user_id: owner, title: 'TEST wrist session', note: 'private note', version: 2, deleted_at: null, created_at: '', updated_at: '',
  exercises: [{ id: 'move-1', exerciseId: move.id, catalogVersion: catalog.catalogVersion, name: move.nameEn, trainingMode: move.trainingMode,
    note: 'private health note', activeSeconds: 0, energyReferenceId: null,
    sets: [1, 2].map(i => ({ id: `set-${i}`, kind: 'working', reps: 8, weightKg: 5, durationSeconds: null, restSeconds: 30, completed: false,
      load: { basis: 'per_dumbbell', source: 'user', equipmentId: 'dumbbells', equipmentInstance: null, historySessionId: null, guidance: 'private guidance' } })) }],
};
const plan = () => makeWatchPlan(routine, owner, pairing, session);
function result(p = plan()) {
  const exercises = structuredClone(p.exercises); exercises[0].sets[0].completed = true; exercises[0].activeSeconds = 20;
  return { schemaVersion: 1, kind: 'result', ownerId: p.ownerId, pairingId: p.pairingId, sessionId: p.sessionId, startedAtMs: epoch, finishedAtMs: epoch + 60_000, activeMs: 45_000, exercises };
}
function harness(overrides = {}) {
  let saved = null, activeOwner = owner, idIndex = 0;
  const calls = [], ids = [pairing, session, '55555555-5555-4555-8555-555555555555'];
  const deps = {
    read: async () => structuredClone(saved), write: async (_, v) => { calls.push('write'); saved = structuredClone(v); },
    assertOwner: async id => { if (id !== activeOwner) throw new Error('account changed'); },
    uuid: () => ids[idIndex++], now: () => epoch + 90_000,
    sendPlan: async raw => calls.push(['plan', raw]), sendAck: async raw => calls.push(['ack', raw]), revoke: async raw => calls.push(['revoke', raw]), clearResult: async id => calls.push(['clear', id]),
    finish: async draft => { calls.push(['finish', structuredClone(draft)]); return { id: draft.id, activity_id: draft.id, user_id: owner }; }, ...overrides,
  };
  // Fixture dispatch must precede fixture start time.
  deps.now = () => epoch;
  const sync = createWatchSync(deps);
  return { sync, deps, calls, state: () => saved, setOwner: id => { activeOwner = id; }, start: async () => { await sync.dispatch(owner, routine); deps.now = () => epoch + 90_000; } };
}

test('plan copies minimal prescriptions without turning past confirmation into actual load evidence', () => {
  const p = plan(); assert.equal(p.exercises[0].note, '');
  assert.equal(p.exercises[0].sets[0].load.source, 'coach_estimate');
  assert.equal(p.exercises[0].sets[0].load.historySessionId, null);
  assert.ok(!watchJson(p).includes('private')); assert.equal(routine.exercises[0].sets[0].load.source, 'user');
  assert.throws(() => makeWatchPlan(routine, other, pairing, session));
});
test('wire bytes are bounded in UTF-8 and unknown envelope fields are rejected', () => {
  assert.throws(() => watchJson({ text: '界'.repeat(30_000) }));
  assert.throws(() => parseWatchPlan(JSON.stringify({ ...plan(), token: 'never' })));
  assert.throws(() => parseWatchResult(JSON.stringify({ ...result(), heartRate: 80 }), plan(), epoch + 90_000));
});
test('partial completion and edited actual loads preserve unfinished sets without fabricating load authority', () => {
  const r = result(); r.exercises[0].sets[0].weightKg = 7.5; r.exercises[0].sets[0].load = null;
  const parsed = parseWatchResult(watchJson(r), plan(), epoch + 90_000);
  assert.equal(parsed.exercises[0].sets[1].completed, false);
  assert.equal(parsed.exercises[0].sets[0].weightKg, 7.5);
});
test('results bind exact owner, pairing, session, row, set and movement identities', () => {
  const changes = [r => r.ownerId = other, r => r.pairingId = other, r => r.sessionId = other,
    r => r.exercises[0].id = 'other', r => r.exercises[0].name = 'different', r => r.exercises[0].sets.reverse(),
    r => r.exercises[0].sets[0].kind = 'warmup', r => r.exercises[0].sets[0].restSeconds = 45,
    r => r.exercises[0].sets[0].load.source = 'user', r => r.exercises[0].sets[0].weightKg = 8];
  for (const change of changes) { const r = result(); change(r); assert.throws(() => parseWatchResult(watchJson(r), plan(), epoch + 90_000)); }
});
test('no completion, excess movement, future clocks and excessive active/wall durations fail', () => {
  const changes = [r => r.exercises[0].sets[0].completed = false, r => r.exercises[0].activeSeconds = 46,
    r => r.activeMs = 0, r => r.activeMs = 60_001, r => r.finishedAtMs = epoch + 500_000,
    r => r.startedAtMs = epoch - 31 * 86_400_000];
  for (const change of changes) { const r = result(); change(r); assert.throws(() => parseWatchResult(watchJson(r), plan(), epoch + 90_000)); }
});
test('dispatch persists before transmission; a lost send retries the same session, not a new start', async () => {
  let fail = true;
  const h = harness({ sendPlan: async () => { if (fail) throw new Error('offline'); } });
  await assert.rejects(h.start()); const p = structuredClone(h.state().dispatch.plan);
  fail = false; await h.sync.retryDispatch(owner); assert.deepEqual(h.state().dispatch.plan, p);
  await assert.rejects(h.sync.dispatch(owner, routine));
});
test('failed local durability prevents any transmission', async () => {
  const h = harness({ write: async () => { throw new Error('disk'); } });
  await assert.rejects(h.start()); assert.equal(h.calls.filter(x => x[0] === 'plan').length, 0);
});
test('review makes no writes or uploads; explicit save freezes payload then verifies before ack', async () => {
  const h = harness(); await h.start(); h.calls.length = 0;
  const raw = watchJson(result()); const preview = await h.sync.review(owner, raw);
  assert.equal(preview.completedSets, 1); assert.equal(preview.activeSeconds, 45); assert.deepEqual(h.calls, []);
  const state = await h.sync.save(owner, raw); assert.equal(state.savedSessionId, session);
  const finishIndex = h.calls.findIndex(x => x[0] === 'finish'), ackIndex = h.calls.findIndex(x => x[0] === 'ack');
  assert.ok(finishIndex > h.calls.indexOf('write')); assert.ok(ackIndex > finishIndex);
  assert.equal(h.calls[finishIndex][1].bodyMassKg, null); assert.equal(h.calls[finishIndex][1].planId, null);
  assert.equal(h.calls[finishIndex][1].energyReferenceConfirmed, false);
  assert.equal(h.calls[finishIndex][1].routineId, routine.id);
});
test('concurrent result replay saves once, using only one immutable server session ID', async () => {
  const h = harness(); await h.start(); const raw = watchJson(result());
  await Promise.all([h.sync.save(owner, raw), h.sync.save(owner, raw)]);
  assert.equal(h.calls.filter(x => x[0] === 'finish').length, 1);
});
test('uncertain cloud save keeps exact payload for explicit retry and blocks modified result', async () => {
  let fail = true;
  const h = harness({ finish: async draft => { if (fail) throw new Error('lost response'); return { id: draft.id, activity_id: draft.id, user_id: owner }; } });
  await h.start(); await assert.rejects(h.sync.save(owner, watchJson(result())));
  const changed = result(); changed.exercises[0].sets[1].completed = true;
  fail = false; await assert.rejects(h.sync.save(owner, watchJson(changed)));
  assert.equal(h.calls.filter(x => x[0] === 'ack').length, 0);
  await h.sync.save(owner, watchJson(result())); assert.equal(h.state().dispatch.saved, true);
});
test('foreign cloud receipt and server rejection never acknowledge a workout', async () => {
  for (const override of [{ finish: async () => ({ id: session, activity_id: session, user_id: other }) }, { finish: async () => { throw new Error('server denied'); } }]) {
    const h = harness(override); await h.start(); await assert.rejects(h.sync.save(owner, watchJson(result())));
    assert.equal(h.calls.filter(x => x[0] === 'ack').length, 0); assert.equal(h.state().dispatch.saved, false);
  }
});
test('account switch after cloud response withholds ack and does not transfer ownership', async () => {
  const h = harness(); h.deps.finish = async draft => { h.setOwner(other); return { id: draft.id, activity_id: draft.id, user_id: owner }; };
  await h.start(); await assert.rejects(h.sync.save(owner, watchJson(result())));
  assert.equal(h.calls.filter(x => x[0] === 'ack').length, 0); assert.equal(h.state().ownerId, owner);
});
test('disconnect failure fences new dispatch and result saves until revoke retry finishes', async () => {
  let fail = true;
  const h = harness({ revoke: async () => { if (fail) throw new Error('unreachable'); } });
  await h.start(); await assert.rejects(h.sync.disconnect(owner)); assert.equal(h.state().revoking, true);
  await assert.rejects(h.sync.save(owner, watchJson(result()))); await assert.rejects(h.sync.dispatch(owner, routine));
  fail = false; await h.sync.disconnect(owner); assert.equal(h.state(), null);
});
test('ack delivery failure retries acknowledgement without resaving cloud workout', async () => {
  let fail = true;
  const h = harness({ sendAck: async () => { if (fail) throw new Error('offline'); } });
  await h.start(); await assert.rejects(h.sync.save(owner, watchJson(result()))); assert.equal(h.state().dispatch.saved, true);
  fail = false; await h.sync.save(owner, watchJson(result())); assert.equal(h.calls.filter(x => x[0] === 'finish').length, 1);
});
test('a queued cloud acknowledgement releases the phone to prepare the next session', async () => {
  const h = harness(); await h.start();
  const saved = await h.sync.save(owner, watchJson(result())); assert.equal(saved.dispatch, null);
  const next = await h.sync.dispatch(owner, routine); assert.notEqual(next.dispatch.sessionId, session);
});
test('account deletion fences in-flight saves, drains storage and prevents later resurrection', async () => {
  let release, entered;
  const ready = new Promise(resolve => { entered = resolve; });
  const h = harness({ finish: async draft => { entered(); await new Promise(resolve => { release = resolve; }); return { id: draft.id, activity_id: draft.id, user_id: owner }; } });
  await h.start(); const saving = h.sync.save(owner, watchJson(result())); await ready;
  const deleting = h.sync.retire(owner); release();
  await assert.rejects(saving); await deleting;
  assert.equal(h.state(), null); assert.equal(h.calls.filter(x => x[0] === 'ack').length, 0);
  await assert.rejects(h.sync.dispatch(owner, routine));
});
test('protected chunk store retains the previous generation at every interrupted precommit write', async () => {
  for (let failure = 1; failure <= 5; failure++) {
    const map = new Map(); let id = 0, writes = 0, failAt = Infinity;
    const store = createWatchStorage({ get: async k => map.get(k) ?? null, remove: async k => { map.delete(k); }, set: async (k, v) => { if (++writes === failAt) throw new Error('power cut'); map.set(k, v); } }, () => `${String(++id).padStart(8, '0')}-0000-4000-8000-000000000000`);
    await store.write(owner, 'original'); writes = 0; failAt = failure;
    await assert.rejects(store.write(owner, '界'.repeat(900))); assert.equal(await store.read(owner), 'original');
    failAt = Infinity; await store.write(owner, 'new'); assert.equal(await store.read(owner), 'new');
    await store.write(owner, null); assert.equal(await store.read(owner), null); assert.equal(map.size, 0);
  }
});

test('interrupted account erase leaves an absent record and retryable chunk cleanup', async () => {
  for (let failure = 1; failure <= 4; failure++) {
    const map = new Map(); let removals = 0, failAt = Infinity;
    const store = createWatchStorage({ get: async k => map.get(k) ?? null,
      set: async (k, v) => { map.set(k, v); },
      remove: async k => { if (++removals === failAt) throw new Error('interrupted erase'); map.delete(k); },
    }, () => '99999999-0000-4000-8000-000000000000');
    await store.write(owner, '界'.repeat(1000)); failAt = failure;
    await assert.rejects(store.write(owner, null));
    assert.equal(await store.read(owner), null);
    failAt = Infinity; await store.write(owner, null);
    assert.equal(map.size, 0);
  }
});

const planSource = () => ({ planId: '66666666-6666-4666-8666-666666666666', planVersion: 3, planItemMap: { 'move-1': 4 }, localDate: '2026-12-03' });

test('plan dispatch freezes phone-only provenance before async work and restores it after a process restart', async () => {
  const h = harness(), source = planSource(), input = { ...structuredClone(routine), version: 0 };
  const sending = h.sync.dispatch(owner, input, source);
  source.planVersion = 9; source.planItemMap['move-1'] = 2; input.title = 'Changed after press';
  await sending; h.deps.now = () => epoch + 90_000;
  assert.deepEqual(h.state().dispatch.planSource, planSource());
  const wire = JSON.parse(h.calls.find(call => call[0] === 'plan')[1]);
  for (const key of ['planSource', 'planId', 'planVersion', 'planItemMap', 'localDate', 'preparationId']) assert.equal(key in wire, false);
  assert.equal(wire.title, routine.title);
  const restarted = createWatchSync(h.deps);
  await restarted.save(owner, watchJson(result(wire)));
  const draft = h.calls.find(call => call[0] === 'finish')[1];
  assert.equal(draft.routineId, null); assert.equal(draft.planId, planSource().planId); assert.equal(draft.planVersion, 3);
  assert.deepEqual(draft.planItemMap, { 'move-1': 4 }); assert.equal(draft.planLocalDate, '2026-12-03');
});

test('bad or ambiguous phone source links stop before transmission and are never silently dropped', async () => {
  const mutations = [s => s.planId = 'not-a-plan', s => s.planVersion = 0, s => s.localDate = '2026-02-30',
    s => s.localDate = '2101-01-01', s => delete s.planItemMap, s => s.planItemMap = {},
    s => s.planItemMap = { unknown: 0 }, s => s.planItemMap['move-1'] = 30, s => s.planItemMap['move-1'] = 1.5,
    s => s.extraFromWatch = true];
  for (const mutate of mutations) {
    const h = harness(), source = planSource(); mutate(source);
    await assert.rejects(async () => h.sync.dispatch(owner, routine, source), /plan links/);
    assert.equal(h.state(), null); assert.equal(h.calls.length, 0);
  }
});

test('corrupted persisted source fails closed on retry and result save without ordinary-record fallback', async () => {
  const h = harness(); await h.sync.dispatch(owner, routine, planSource()); h.deps.now = () => epoch + 90_000;
  const stored = structuredClone(h.state()); stored.dispatch.planSource.planItemMap = { unknown: 0 };
  h.deps.read = async () => stored;
  await assert.rejects(h.sync.retryDispatch(owner), /plan links/);
  await assert.rejects(h.sync.save(owner, watchJson(result())), /plan links/);
  assert.equal(h.calls.filter(call => call[0] === 'finish' || call[0] === 'ack').length, 0);
});

test('two movement rows cannot claim the same original plan item', async () => {
  const h = harness(), input = structuredClone(routine), source = planSource();
  input.exercises.push({ ...structuredClone(input.exercises[0]), id: 'move-2' });
  source.planItemMap['move-2'] = source.planItemMap['move-1'];
  await assert.rejects(async () => h.sync.dispatch(owner, input, source), /plan links/);
  assert.equal(h.state(), null); assert.equal(h.calls.length, 0);
});

test('a watch cannot supply or override plan provenance even with a valid owner and session', async () => {
  const h = harness(); await h.sync.dispatch(owner, routine, planSource()); h.deps.now = () => epoch + 90_000;
  for (const injected of [{ planSource: planSource() }, { planId: other }, { planItemMap: { 'move-1': 0 } }]) {
    await assert.rejects(h.sync.save(owner, watchJson({ ...result(), ...injected })));
  }
  assert.equal(h.calls.filter(call => call[0] === 'finish' || call[0] === 'ack').length, 0);
});

test('uncertain linked saves retry exact original provenance and preserve a changed-source receipt', async () => {
  const attempts = []; let fail = true;
  const h = harness({ finish: async draft => {
    attempts.push(structuredClone(draft)); if (fail) throw new Error('lost response');
    return { id: draft.id, activity_id: draft.id, user_id: owner, plan_progress_sync: 'source_changed' };
  } });
  await h.sync.dispatch(owner, routine, planSource()); h.deps.now = () => epoch + 90_000;
  await assert.rejects(h.sync.save(owner, watchJson(result())));
  fail = false; const state = await createWatchSync(h.deps).save(owner, watchJson(result()));
  assert.deepEqual(attempts[1], attempts[0]); assert.equal(state.planProgressSync, 'source_changed');
  assert.equal(h.state().dispatch.planSource.planVersion, 3);
});

test('source-version rejection and account switch never acknowledge or reassign a linked workout', async () => {
  for (const switched of [false, true]) {
    const h = harness();
    h.deps.finish = async draft => {
      if (!switched) throw new Error('Workout plan version unavailable');
      h.setOwner(other); return { id: draft.id, activity_id: draft.id, user_id: owner };
    };
    await h.sync.dispatch(owner, routine, planSource()); h.deps.now = () => epoch + 90_000;
    await assert.rejects(h.sync.save(owner, watchJson(result())));
    assert.equal(h.state().ownerId, owner); assert.deepEqual(h.state().dispatch.planSource, planSource());
    assert.equal(h.state().dispatch.saved, false); assert.equal(h.calls.filter(call => call[0] === 'ack').length, 0);
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { catalog, workoutModule, feedbackModule, moduleUrl as asModule } from './helpers/workout-modules.mjs';
const { summarizeWorkout } = await import(workoutModule);
const privacyModule=asModule(readFileSync(new URL('../../shared/health-privacy.ts',import.meta.url),'utf8'));
const source = readFileSync(new URL('../src/lib/workouts-api.ts', import.meta.url), 'utf8').replace("from '../../../shared/workout'", `from '${workoutModule}'`).replace("from '../../../shared/workout-feedback'", `from '${feedbackModule}'`).replace("from '../../../shared/health-privacy'", `from '${privacyModule}'`);
const userA = '11111111-1111-4111-8111-111111111111';
const userB = '22222222-2222-4222-8222-222222222222';
const sessionId = '33333333-3333-4333-8333-333333333333';
const consentProfile={user_id:userA,considerations:'--- Forme onboarding v1 ---\nTerms version: "2026-12-02"\nOptional health storage: "Yes"\n--- End Forme onboarding ---'};
const entry = catalog.exercises.find(row => row.trainingMode === 'strength');
const exercises = [{ id: 'row-1', exerciseId: entry.id, catalogVersion: catalog.catalogVersion, name: entry.nameEn, trainingMode: entry.trainingMode, note: '', activeSeconds: 5, energyReferenceId: null,
  sets: [{ id: 'set-1', kind: 'working', reps: 8, weightKg: 10, durationSeconds: null, restSeconds: 60, completed: true }] }];
const draft = { schemaVersion: 1, id: sessionId, userId: userA, title: 'TEST workout', note: '', routineId: null, routineVersion: null, planId: null, planVersion: null, startedAt: '2026-10-11T12:00:00.000Z', finishedAt: '2026-10-11T12:00:05.000Z', status: 'review', activeMs: 5000, lastTick: Date.parse('2026-10-11T12:00:05.000Z'), selectedExerciseId: null, bodyMassKg: null, energyReferenceConfirmed: false, submissionPending: true, exercises, exerciseActiveMs: { 'row-1': 5000 }, rest: null };
const receipt = { id: sessionId, user_id: userA, routine_id: null, routine_version: null, plan_id: null, plan_version: null, title: draft.title, note: '', started_at: draft.startedAt, finished_at: draft.finishedAt, active_seconds: 5, body_mass_kg: null, energy_reference_confirmed: false, exercises, summary: summarizeWorkout(exercises, null, false), activity_id: sessionId, created_at: draft.finishedAt };
const routine = { id: '44444444-4444-4444-8444-444444444444', user_id: userA, title: 'TEST routine', note: '', version: 1, exercises: exercises.map(row => ({ ...row, activeSeconds: 0, sets: row.sets.map(set => ({ ...set, completed: false })) })), deleted_at: null, created_at: '', updated_at: '' };
let serial = 0;
async function load(client) {
  const name = `__formWorkoutApiFixture${++serial}`;
  globalThis[name] = client;
  try { return await import(asModule(source.replace("import { supabase } from './supabase';", `const supabase = globalThis['${name}'];`))); }
  finally { delete globalThis[name]; }
}
function mock(response = () => ({ data: receipt, error: null })) {
  const state = { user: userA, noSession: false, anonymous: false, switchBeforeDispatch: false, calls: [], authTokens: [], profile:consentProfile };
  const tokenFor = id => id === userA ? 'synthetic-token-a' : 'synthetic-token-b';
  const client = {
    auth: {
      getSession: async () => ({ data: { session: state.noSession ? null : { access_token: tokenFor(state.user), user: { id: state.user } } }, error: null }),
      getUser: async token => { state.authTokens.push(token); return { data: { user: { id: token === 'synthetic-token-a' ? userA : userB, is_anonymous: state.anonymous } }, error: null }; },
    },
    rpc: (name, payload) => builder(name, payload),
    from: name => builder(name, undefined),
  };
  function builder(name, payload) {
    const call = { name, payload: payload && structuredClone(payload), headers: {}, filters: [], orders: [], bounds: [], range: null, ownerAtDispatch: null };
    const query = {
      select: () => query, is: () => query, limit: () => query, maybeSingle:()=>query,
      order: (key, options) => { call.orders.push([key, options]); return query; },
      gte: (key, value) => { call.bounds.push(['gte', key, value]); return query; },
      lt: (key, value) => { call.bounds.push(['lt', key, value]); return query; },
      range: (from, to) => { call.range = [from, to]; return query; },
      eq: (key, value) => { call.filters.push([key, value]); return query; },
      setHeader: (key, value) => { call.headers[key] = value; return query; },
      then: async (resolve, reject) => {
        if (state.switchBeforeDispatch) state.user = userB;
        call.ownerAtDispatch = call.headers.Authorization === 'Bearer synthetic-token-a' ? userA : state.user;
        state.calls.push(call);
        try { return resolve(name==='wellness_profiles'?{data:state.profile,error:null}:await response(call, state.calls.length)); } catch (error) { return reject(error); }
      },
    };
    return query;
  }
  return { state, client };
}

test('saving binds the validated token and submits a stable, explicitly confirmed workout identity', async () => {
  const { state, client } = mock();
  const api = await load(client);
  const result = await api.finishWorkout(draft);
  assert.equal(result.id, sessionId);
  assert.deepEqual(state.authTokens, ['synthetic-token-a']);
  assert.equal(state.calls[0].headers.Authorization, 'Bearer synthetic-token-a');
  assert.equal(state.calls[0].payload.p_id, sessionId);
  assert.equal(state.calls[0].payload.p_confirmed, true);
  assert.equal(state.calls[0].payload.p_active_seconds, 5);
  assert.deepEqual(state.calls[0].payload.p_exercises, exercises);
});

test('linked sessions bind exact item identities and require a verified progress receipt', async () => {
  const linked = { ...draft, planId: routine.id, planVersion: 2, planItemMap: { 'row-1': 3 }, planLocalDate: '2026-10-21' };
  const linkedReceipt = { ...receipt, plan_id: routine.id, plan_version: 2, plan_item_map: linked.planItemMap, plan_local_date: linked.planLocalDate, plan_progress_sync: 'updated' };
  const { client, state } = mock(() => ({ data: linkedReceipt, error: null }));
  const api = await load(client);
  assert.equal((await api.finishWorkout(linked)).plan_progress_sync, 'updated');
  assert.equal(state.calls[0].name, 'finish_workout_session_with_progress');
  assert.deepEqual(state.calls[0].payload.p_plan_item_map, linked.planItemMap);
  assert.equal(state.calls[0].payload.p_plan_local_date, linked.planLocalDate);
  for (const patch of [{ plan_item_map: {} }, { plan_local_date: '2026-10-20' }, { plan_progress_sync: 'claimed' }]) {
    const bad = await load(mock(() => ({ data: { ...linkedReceipt, ...patch }, error: null })).client);
    await assert.rejects(bad.finishWorkout(linked), error => error.definitive === false);
  }
});

test('account switches cannot retarget reads or writes and old-account results never reach the new account UI', async () => {
  for (const action of ['loadRoutines', 'saveRoutine', 'deleteRoutine', 'finishWorkout', 'loadWorkoutHistory']) {
    const { state, client } = mock();
    state.switchBeforeDispatch = true;
    const api = await load(client);
    await assert.rejects(() => api[action](action === 'finishWorkout' ? draft : routine), /account changed/);
    assert.equal(state.calls.length, 1, action);
    assert.equal(state.calls[0].ownerAtDispatch, userA, action);
    if (action.startsWith('load')) assert.ok(state.calls[0].filters.some(([key, value]) => key === 'user_id' && value === userA));
  }
});

test('anonymous, signed-out and foreign-owner requests are stopped before a workout RPC', async () => {
  for (const mode of ['anonymous', 'noSession', 'foreign']) {
    const { state, client } = mock();
    if (mode === 'anonymous') state.anonymous = true;
    if (mode === 'noSession') state.noSession = true;
    const api = await load(client);
    await assert.rejects(() => api.finishWorkout(mode === 'foreign' ? { ...draft, userId: userB } : draft));
    assert.equal(state.calls.length, 0);
  }
});

test('malformed or mismatched success receipts retain an uncertain recovery copy', async () => {
  const invalidSummaries = [null, {}, [], true, { ...receipt.summary, completedSets: '1' }, { ...receipt.summary, completedSets: NaN }, { ...receipt.summary, workingVolumeKg: 999 }, { ...receipt.summary, kcal: 0 }, { ...receipt.summary, kcal: NaN }, { ...receipt.summary, energyStatus: 'estimated' }, { ...receipt.summary, extra: true }, { ...receipt.summary, energyReferences: [{ exerciseRowId: 'row-1', referenceId: 'made-up', sourceId: 'fake', met: 6, seconds: 5 }] }];
  for (const invalid of [null, {}, { ...receipt, id: routine.id }, { ...receipt, user_id: userB }, { ...receipt, activity_id: routine.id }, { ...receipt, exercises: [] }, { ...receipt, active_seconds: 5.5 }, { ...receipt, active_seconds: 999 }, { ...receipt, title: 'Someone else’s workout' }, { ...receipt, note: 'Changed notes' }, ...invalidSummaries.map(summary => ({ ...receipt, summary }))]) {
    const { client } = mock(() => ({ data: invalid, error: null }));
    const api = await load(client);
    await assert.rejects(() => api.finishWorkout(draft), error => error instanceof api.WorkoutSaveError && error.definitive === false);
  }
});

test('equivalent database timestamp/object formatting is accepted while submitted text is preserved verbatim', async () => {
  const submitted = { ...draft, title: ' TEST workout ', note: '  Original notes\n原备注  ' };
  const data = { ...receipt, title: submitted.title, note: submitted.note, started_at: '2026-10-11T12:00:00+00:00', finished_at: '2026-10-11T12:00:05+00:00', summary: Object.fromEntries(Object.entries(receipt.summary).reverse()), exercises: exercises.map(row => Object.fromEntries(Object.entries(row).reverse())) };
  const { client } = mock(() => ({ data, error: null }));
  const api = await load(client);
  const result = await api.finishWorkout(submitted);
  assert.equal(result.title, submitted.title);
  assert.equal(result.note, submitted.note);
});

test('receipt energy verification matches exact positive decimal SQL rounding at the half-tenth boundary', async () => {
  const reference = catalog.energyReferences.find(row => row.met === 3.8);
  const activity = catalog.exercises.find(row => row.energyReferenceIds.includes(reference.id));
  const rows = [{ ...exercises[0], exerciseId: activity.id, name: activity.nameEn, trainingMode: activity.trainingMode, activeSeconds: 25, energyReferenceId: reference.id, sets: [{ ...exercises[0].sets[0], reps: null, weightKg: null, durationSeconds: 25 }] }];
  const submitted = { ...draft, activeMs: 25000, bodyMassKg: 36, energyReferenceConfirmed: true, finishedAt: '2026-10-11T12:00:25.000Z', exercises: rows, exerciseActiveMs: { 'row-1': 25000 } };
  // PostgreSQL numeric: 3.8 × 36 × 25 / 3600 = 0.95, rounded to one decimal = 1.0.
  const summary = { ...summarizeWorkout(rows, 36, true), kcal: 1 };
  const data = { ...receipt, active_seconds: 25, body_mass_kg: 36, energy_reference_confirmed: true, finished_at: submitted.finishedAt, exercises: rows, summary };
  const { client } = mock(() => ({ data, error: null }));
  const api = await load(client);
  assert.equal((await api.finishWorkout(submitted)).summary.kcal, 1);
  const { client: invalidClient } = mock(() => ({ data: { ...data, summary: { ...summary, kcal: 0.9 } }, error: null }));
  const invalidApi = await load(invalidClient);
  await assert.rejects(() => invalidApi.finishWorkout(submitted), error => error instanceof invalidApi.WorkoutSaveError && !error.definitive);
});

test('retry after an unknown network outcome reuses the same UUID, finish time and exact payload', async () => {
  const before = structuredClone(draft);
  const { state, client } = mock((_call, attempt) => attempt === 1 ? { data: null, error: { message: 'Failed to fetch', code: '' } } : { data: receipt, error: null });
  const api = await load(client);
  await assert.rejects(() => api.finishWorkout(draft), error => error instanceof api.WorkoutSaveError && error.definitive === false);
  const result = await api.finishWorkout(draft);
  assert.equal(result.id, sessionId);
  assert.deepEqual(state.calls[0].payload, state.calls[1].payload);
  assert.deepEqual(draft, before);
});

test('body payloads require current consent and a withdrawn uncertain retry can only read an identical existing receipt',async()=>{
  const submitted={...draft,bodyMassKg:72,energyReferenceConfirmed:true},before=structuredClone(submitted);
  const saved={...receipt,body_mass_kg:72,energy_reference_confirmed:true,summary:summarizeWorkout(exercises,72,true)};
  const existing=mock(()=>({data:saved,error:null}));existing.state.profile={user_id:userA,considerations:null};
  const api=await load(existing.client);assert.equal((await api.finishWorkout(submitted)).id,sessionId);
  assert.deepEqual(existing.state.calls.map(call=>call.name),['wellness_profiles','workout_sessions']);
  assert.deepEqual(existing.state.calls[1].filters,[['user_id',userA],['id',sessionId]]);assert.equal(existing.state.calls[1].headers.Authorization,'Bearer synthetic-token-a');assert.deepEqual(submitted,before);
  for(const pending of [true,false]){
    const absent=mock(()=>({data:null,error:null}));absent.state.profile=null;
    const blocked=await load(absent.client);await assert.rejects(blocked.finishWorkout({...submitted,submissionPending:pending}),error=>error instanceof blocked.WorkoutSaveError&&error.definitive===!pending);
    assert(absent.state.calls.every(call=>!call.name.startsWith('finish_')),'withdrawn consent must never dispatch a new body upload');
  }
  const mismatch=mock(()=>({data:{...saved,body_mass_kg:73},error:null}));mismatch.state.profile=null;
  const bad=await load(mismatch.client);await assert.rejects(bad.finishWorkout(submitted),error=>error instanceof bad.WorkoutSaveError&&!error.definitive);
});

test('consented body saves pin the profile query to the same owner and fail closed if the account switches',async()=>{
  const submitted={...draft,bodyMassKg:72},saved={...receipt,body_mass_kg:72,summary:summarizeWorkout(exercises,72,false)};
  const allowed=mock(()=>({data:saved,error:null}));await (await load(allowed.client)).finishWorkout(submitted);
  assert.deepEqual(allowed.state.calls.map(call=>call.name),['wellness_profiles','finish_workout_session']);assert.deepEqual(allowed.state.calls[0].filters,[['user_id',userA]]);
  assert.equal(allowed.state.calls[1].payload.p_body_mass_kg,72);
  const switched=mock();switched.state.switchBeforeDispatch=true;await assert.rejects((await load(switched.client)).finishWorkout(submitted),/account changed/);assert.equal(switched.state.calls.length,1);assert.equal(switched.state.calls[0].ownerAtDispatch,userA);
});

test('database validation failures are definitive, but connection or transaction-resolution uncertainty stays frozen', async () => {
  for (const [code, definitive] of [['22023', true], ['42501', true], ['08006', false], ['08007', false], ['40003', false]]) {
    const { client } = mock(() => ({ data: null, error: { message: 'Synthetic database response', code } }));
    const api = await load(client);
    await assert.rejects(() => api.finishWorkout(draft), error => error instanceof api.WorkoutSaveError && error.definitive === definitive, code);
  }
});

test('monthly workout range loads every page with local midnight bounds and the same verified owner token', async () => {
  const page = Array.from({ length: 500 }, (_, index) => ({ ...receipt, id: `synthetic-${index}` }));
  const { state, client } = mock((_call, attempt) => ({ data: attempt === 1 ? page : attempt === 2 ? [{ ...receipt, id: 'last' }] : [], error: null }));
  const api = await load(client);
  const result = await api.loadWorkoutHistoryRange('2026-10-01', '2026-10-31');
  assert.equal(result.length, 501);
  assert.deepEqual(state.calls.map(call => call.range), [[0, 499], [500, 999], [501, 1000]]);
  for (const call of state.calls) {
    assert.equal(call.name, 'workout_sessions');
    assert.deepEqual(call.filters, [['user_id', userA]]);
    assert.deepEqual(call.bounds, [['gte', 'finished_at', new Date(2026, 9, 1).toISOString()], ['lt', 'finished_at', new Date(2026, 10, 1).toISOString()]]);
    assert.deepEqual(call.orders, [['finished_at', { ascending: true }], ['id', undefined]]);
    assert.equal(call.headers.Authorization, 'Bearer synthetic-token-a');
  }
});

test('monthly workout range rejects malformed dates before auth or query and never returns partial account-switched results', async () => {
  const { state, client } = mock();
  const api = await load(client);
  for (const dates of [['2026-02-30', '2026-03-01'], ['2026-10-12', '2026-10-01'], ['2026-1-1', '2026-01-02']]) await assert.rejects(() => api.loadWorkoutHistoryRange(...dates), /valid workout date/);
  assert.equal(state.calls.length, 0);
  assert.equal(state.authTokens.length, 0);
  const fixture = mock((_call, attempt) => { if (attempt === 2) fixture.state.user = userB; return { data: attempt === 1 ? [receipt] : [], error: null }; });
  const changingApi = await load(fixture.client);
  await assert.rejects(() => changingApi.loadWorkoutHistoryRange('2026-10-01', '2026-10-31'), /account changed/);
  assert.equal(fixture.state.calls.length, 2);
  assert.ok(fixture.state.calls.every(call => call.headers.Authorization === 'Bearer synthetic-token-a'));
});

const feedbackInput = { eventId: '55555555-5555-4555-8555-555555555555', sessionId, exerciseRowId: 'row-1', setId: 'set-1', exerciseId: entry.id, catalogVersion: catalog.catalogVersion, feedback: 'pain' };
const feedbackReceipt = { ...feedbackInput, userId: userA, createdAt: '2026-11-25T18:00:00.000Z' };
test('feedback is an independent owner-pinned journal request with exact receipt verification', async () => {
  const fixture = mock(() => ({ data: feedbackReceipt, error: null })), api = await load(fixture.client);
  assert.deepEqual(await api.saveWorkoutFeedback(feedbackInput, userA), feedbackReceipt);
  assert.equal(fixture.state.calls[0].name, 'record_workout_feedback');
  assert.deepEqual(fixture.state.calls[0].payload, { p_event_id: feedbackInput.eventId, p_session_id: sessionId, p_exercise_row_id: 'row-1', p_set_id: 'set-1', p_exercise_id: entry.id, p_catalog_version: catalog.catalogVersion, p_feedback: 'pain' });
  assert.equal(fixture.state.calls[0].headers.Authorization, 'Bearer synthetic-token-a');
  for (const patch of [{ feedback: 'about_right' }, { userId: userB }, { eventId: sessionId }, { setId: 'changed' }, { createdAt: 'invalid' }, { extra: true }]) {
    const wrong = await load(mock(() => ({ data: { ...feedbackReceipt, ...patch }, error: null })).client);
    await assert.rejects(wrong.saveWorkoutFeedback(feedbackInput, userA), /receipt/);
  }
});
test('feedback retry preserves its request and rejects account changes before and after dispatch', async () => {
  const fixture = mock((_call, attempt) => attempt === 1 ? { error: { message: 'offline' } } : { data: feedbackReceipt, error: null });
  const api = await load(fixture.client);
  await assert.rejects(api.saveWorkoutFeedback(feedbackInput, userA), /not been confirmed/);
  await api.saveWorkoutFeedback(feedbackInput, userA);
  assert.deepEqual(fixture.state.calls[0].payload, fixture.state.calls[1].payload);
  const foreign = mock(); const other = await load(foreign.client);
  await assert.rejects(other.saveWorkoutFeedback(feedbackInput, userB), /account changed/); assert.equal(foreign.state.calls.length, 0);
  const switched = mock(() => ({ data: feedbackReceipt, error: null })); switched.state.switchBeforeDispatch = true;
  await assert.rejects((await load(switched.client)).saveWorkoutFeedback(feedbackInput, userA), /account changed/);
  assert.equal(switched.state.calls[0].ownerAtDispatch, userA);
});

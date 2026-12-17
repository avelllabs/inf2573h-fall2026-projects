import test from 'node:test';
import assert from 'node:assert/strict';
import { catalog, mobileModule } from './helpers/workout-modules.mjs';
const { previousWorkoutLoad, previousWorkoutLoadSuggestion, appliedHistoryLoad, mergeWorkoutHistory, fillWorkoutLoads, workoutBodyDefaults, withAutomaticEnergyReferences, displayLoad, storedLoad } = await import(mobileModule('src/lib/workout-defaults.ts'));
const set = patch => ({ id: 'set', kind: 'working', reps: 8, weightKg: null, durationSeconds: null, restSeconds: 60, completed: false, ...patch });
const move = patch => ({ id: 'row', exerciseId: 'dumbbell_goblet_squat', catalogVersion: catalog.catalogVersion, name: 'Synthetic squat', trainingMode: 'strength', note: '', activeSeconds: 0, energyReferenceId: null, sets: [set({})], ...patch });
const routine = { user_id: 'alice', exercises: [move({})] };
const now = Date.UTC(2026, 10, 24, 12);
const load = { basis: 'per_dumbbell', source: 'user', equipmentId: 'dumbbells', equipmentInstance: null, historySessionId: null, guidance: 'Confirmed actual dumbbell setting.' };
const history = [
  { id: '11111111-1111-4111-8111-111111111111', user_id: 'bob', finished_at: '2026-10-21T12:00:00Z', exercises: [move({ sets: [set({ weightKg: 80, completed: true, load })] })] },
  { id: '22222222-2222-4222-8222-222222222222', user_id: 'alice', finished_at: '2026-10-20T12:00:00Z', exercises: [move({ sets: [set({ weightKg: 18, completed: true, load }), set({ kind: 'warmup', weightKg: 3, completed: true, load }), set({ weightKg: 60, load })] })] },
  { id: '33333333-3333-4333-8333-333333333333', user_id: 'alice', finished_at: '2026-10-19T12:00:00Z', exercises: [move({ sets: [set({ weightKg: 10, completed: true, load })] })] },
];

test('suggested load uses latest owned completed working set for exact catalog identity', () => {
  assert.equal(previousWorkoutLoad(history, 'alice', 'dumbbell_goblet_squat', catalog.catalogVersion, load, now), 18);
  assert.equal(previousWorkoutLoad(history, 'unknown', 'dumbbell_goblet_squat', catalog.catalogVersion, load, now), null);
  assert.equal(previousWorkoutLoad(history, 'alice', 'dumbbell_goblet_squat', 'future', load, now), null);
  assert.equal(previousWorkoutLoad(history, 'alice', 'barbell_back_squat', catalog.catalogVersion, load, now), null);
  assert.equal(previousWorkoutLoad(history, 'alice', 'dumbbell_goblet_squat', catalog.catalogVersion, null, now), null, 'legacy target has no known basis');
});
test('late history hydration retains new verified receipts, own account and bounded newest order', () => {
  const saved = { ...history[1], id: '44444444-4444-4444-8444-444444444444', finished_at: '2026-10-22T12:00:00Z' };
  const old = { ...history[2], id: 'old' };
  const merged = mergeWorkoutHistory('alice', [saved], [old, { ...saved, exercises: [] }, { ...history[0], id: 'foreign' }]);
  assert.deepEqual(merged, [saved, old]);
  assert.equal(previousWorkoutLoad(merged, 'alice', 'dumbbell_goblet_squat', catalog.catalogVersion, load, now), 18);
  const many = Array.from({ length: 30 }, (_, index) => ({ ...old, id: `row-${index}`, finished_at: new Date(Date.UTC(2026, 9, index + 1)).toISOString() }));
  assert.equal(mergeWorkoutHistory('alice', [], many).length, 20);
  assert.equal(mergeWorkoutHistory('alice', [], many)[0].id, 'row-29');
});
test('history hydration never overwrites explicit zero, a target, manual blank, warmup or timed work', () => {
  const source = { ...routine, exercises: [move({ sets: [set({ id: 'missing' }), set({ id: 'zero', weightKg: 0 }), set({ id: 'planned', weightKg: 20 }), set({ id: 'warmup', kind: 'warmup' }), set({ id: 'timed', reps: null, durationSeconds: 60 })] })] };
  assert.equal(fillWorkoutLoads(source, history), source, 'using history requires a separate visible user action');
  assert.deepEqual(fillWorkoutLoads(source, history).exercises[0].sets.map(row => row.weightKg), [null, 0, 20, null, null]);
  assert.equal(source.exercises[0].sets[0].weightKg, null);
  assert.equal(fillWorkoutLoads(routine, []).exercises[0].sets[0].weightKg, null);
});

test('history comparison isolates per-dumbbell, total and exact machine setups', () => {
  assert.equal(previousWorkoutLoad(history, 'alice', 'dumbbell_goblet_squat', catalog.catalogVersion, { ...load, basis: 'total_external' }, now), null);
  const machine = { ...load, basis: 'machine_stack', equipmentId: 'chest_press_machine', equipmentInstance: 'Gym A machine 2, seat 3' };
  const sessions = [{ ...history[1], exercises: [move({ exerciseId: 'machine_chest_press', sets: [set({ completed: true, weightKg: 15, load: machine })] })] }];
  assert.equal(previousWorkoutLoad(sessions, 'alice', 'machine_chest_press', catalog.catalogVersion, machine, now), 15);
  for (const equipmentInstance of [null, 'Gym B machine 2, seat 3', 'Gym A machine 2, seat 4']) {
    assert.equal(previousWorkoutLoad(sessions, 'alice', 'machine_chest_press', catalog.catalogVersion, { ...machine, equipmentInstance }, now), null);
  }
});

test('stale, future, unconfirmed, warmup and unfinished values do not become suggestions', () => {
  for (const patch of [{ completed: false }, { kind: 'warmup' }, { load: undefined }, { load: { ...load, source: 'coach_estimate' } }, { weightKg: null }]) {
    const rows = [{ ...history[1], exercises: [move({ sets: [set({ completed: true, weightKg: 18, load, ...patch })] })] }];
    assert.equal(previousWorkoutLoad(rows, 'alice', 'dumbbell_goblet_squat', catalog.catalogVersion, load, now), null);
  }
  for (const finished_at of ['2026-07-01T12:00:00Z', '2026-11-25T12:00:00Z', 'invalid']) {
    assert.equal(previousWorkoutLoad([{ ...history[1], finished_at }], 'alice', 'dumbbell_goblet_squat', catalog.catalogVersion, load, now), null);
  }
  const previous = previousWorkoutLoadSuggestion(history, 'alice', 'dumbbell_goblet_squat', catalog.catalogVersion, load, now);
  const applied = appliedHistoryLoad(previous);
  assert.equal(applied.source, 'completed_history');
  assert.equal(applied.historySessionId, history[1].id);
  assert.equal(applied.basis, 'per_dumbbell');
  assert.match(applied.guidance, /today's equipment and restrictions/);
  assert.equal(history[1].exercises[0].sets[0].load.source, 'user');
});
test('profile mass and adult reference require bounded exact saved values', () => {
  assert.deepEqual(workoutBodyDefaults({ age: '35', weight_kg: '72.55' }), { bodyMassKg: 72.55, energyReferenceConfirmed: true });
  for (const age of ['', '18', '60', 'adult', '35 years']) assert.equal(workoutBodyDefaults({ age, weight_kg: '70' }).energyReferenceConfirmed, false);
  for (const weight_kg of ['', '0', '19', '401', '70kg', 'NaN']) assert.equal(workoutBodyDefaults({ age: '30', weight_kg }).bodyMassKg, null);
});
test('automatic energy never selects vigorous intensity or unsupported movement references', () => {
  assert.equal(withAutomaticEnergyReferences(routine).exercises[0].energyReferenceId, null);
  const loaded = move({ sets: [set({ weightKg: 20 })] });
  assert.equal(withAutomaticEnergyReferences({ ...routine, exercises: [loaded] }).exercises[0].energyReferenceId, null);
  const varied = withAutomaticEnergyReferences({ ...routine, exercises: [loaded, move({ id: 'second', exerciseId: 'barbell_back_squat', sets: [set({ weightKg: 30 })] })] });
  assert.ok(varied.exercises.every(row => row.energyReferenceId === 'workout_v1_resistance_varied'));
  const heavy = withAutomaticEnergyReferences({ ...routine, exercises: [move({ sets: [set({ reps: 3, weightKg: 20 })] })] });
  assert.equal(heavy.exercises[0].energyReferenceId, null);
  const cardio = withAutomaticEnergyReferences({ ...routine, exercises: [move({ exerciseId: 'treadmill_walk_3mph', trainingMode: 'cardio', sets: [set({ reps: null, durationSeconds: 60 })] })] });
  assert.equal(cardio.exercises[0].energyReferenceId, 'met_2024_17355');
});
test('lbs display and editing keep explicit zero and unknown separate and convert at the storage boundary', () => {
  assert.equal(displayLoad(null, 'lbs'), null); assert.equal(storedLoad(null, 'lbs'), null);
  assert.equal(displayLoad(0, 'lbs'), 0); assert.equal(storedLoad(0, 'lbs'), 0);
  assert.equal(displayLoad(20, 'lbs'), 44.09); assert.equal(storedLoad(45, 'lbs'), 20.41);
  assert.equal(displayLoad(20.41, 'kg'), 20.41);
});

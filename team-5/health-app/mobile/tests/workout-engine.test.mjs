import test from 'node:test';
import assert from 'node:assert/strict';
import { catalog, workoutModule, mobileModule } from './helpers/workout-modules.mjs';
const engineModule = mobileModule('src/lib/workout-engine.ts');
const { createWorkout, advanceWorkout, changeWorkoutStatus, toggleWorkoutSet, completeWorkoutExercise, selectWorkoutExercise, adjustWorkoutRest, decodeWorkoutDraft, workoutReadyToFinish, MAX_WORKOUT_MS, routineFromPlanItems, removeWorkoutSet, restoreWorkoutSet, swapWorkoutExercise, timedByDefault, updateWorkoutSet } = await import(engineModule);
const { summarizeWorkout } = await import(workoutModule);
const entry = catalog.exercises.find(row => row.trainingMode === 'strength');
const epoch = Date.UTC(2026, 9, 11, 12);
const user = '11111111-1111-4111-8111-111111111111';
const routine = {
  id: '22222222-2222-4222-8222-222222222222', user_id: user, title: 'TEST routine', note: '', version: 1, deleted_at: null, created_at: '', updated_at: '',
  exercises: [{ id: 'row-1', exerciseId: entry.id, catalogVersion: catalog.catalogVersion, name: entry.nameEn, trainingMode: entry.trainingMode, note: '', activeSeconds: 0, energyReferenceId: null,
    sets: [{ id: 'set-1', kind: 'warmup', reps: 8, weightKg: 0, durationSeconds: null, restSeconds: 30, completed: false }, { id: 'set-2', kind: 'working', reps: 8, weightKg: null, durationSeconds: null, restSeconds: 30, completed: false }] }],
};
const start = (input = routine) => createWorkout(input, '33333333-3333-4333-8333-333333333333', user, epoch);
const restore = draft => decodeWorkoutDraft(JSON.stringify(draft), user);

test('custom plan names stay within the session limit without splitting an emoji', () => {
  for (const [label, expected] of [['x'.repeat(200), 'x'.repeat(160)], ['x'.repeat(159) + '🏋️ movement', 'x'.repeat(159)], ['🏋'.repeat(90), '🏋'.repeat(80)]]) {
    let sequence = 0;
    const result = routineFromPlanItems('test', user, 'Custom names', [{ label, details: '', minutes: 1, exercise: null }], () => `row-${++sequence}`);
    assert.equal(result.exercises[0].name, expected);
    assert.equal(start(result).exercises[0].name, expected);
  }
});

test('source item links survive restoration, reject duplicate indexes and disappear on a swap', () => {
  const source = { planId: '55555555-5555-4555-8555-555555555555', planVersion: 2, planItemMap: { 'row-1': 4, removed: 0 }, localDate: '2026-10-21' };
  const linked = createWorkout(routine, '33333333-3333-4333-8333-333333333333', user, epoch, source);
  assert.deepEqual(restore(linked).planItemMap, { 'row-1': 4 });
  assert.throws(() => restore({ ...linked, planItemMap: { 'row-1': 30 } }));
  assert.throws(() => restore({ ...linked, planLocalDate: '2026-02-31' }));
  const replacement = catalog.exercises.find(row => row.trainingMode === entry.trainingMode && row.id !== entry.id);
  let sequence = 0;
  const swapped = swapWorkoutExercise(linked, 'row-1', replacement, catalog.catalogVersion, replacement.nameEn, epoch, () => `new-${++sequence}`);
  assert.deepEqual(swapped.planItemMap, {});
});

test('mid-session replacement preserves completed identity, clock and rest without completing the shorter source plan', () => {
  const source = { planId: '55555555-5555-4555-8555-555555555555', planVersion: 2, planItemMap: { 'row-1': 4 }, localDate: '2026-10-11' };
  const linked = createWorkout(routine, '33333333-3333-4333-8333-333333333333', user, epoch, source);
  const completed = toggleWorkoutSet(linked, 'row-1', 'set-1', epoch + 10000);
  const replacement = catalog.exercises.find(row => row.trainingMode === 'cardio');
  let sequence = 0;
  const changed = swapWorkoutExercise(completed, 'row-1', replacement, catalog.catalogVersion, replacement.nameEn, epoch + 11000, () => `changed-${++sequence}`);
  assert.equal(changed.exercises[0].id, 'row-1');
  assert.equal(changed.exercises[0].exerciseId, entry.id);
  assert.deepEqual(changed.exercises[0].sets, [completed.exercises[0].sets[0]]);
  assert.equal(changed.exerciseActiveMs['row-1'], 10000);
  assert.equal(changed.exercises[1].activeSeconds, 0);
  assert.equal(changed.exercises[1].sets[0].weightKg, null);
  assert.equal(changed.exercises[1].sets[0].reps, null);
  assert.equal(changed.exercises[1].sets[0].durationSeconds, null, 'changing tracking mode invents no target');
  assert.deepEqual(changed.planItemMap, {}, 'replacement is never claimed as source-plan completion');
  assert.equal(changed.rest.exerciseId, 'row-1'); assert.equal(changed.rest.remainingMs, 29000);
  assert.equal(changed.selectedExerciseId, changed.exercises[1].id);
  assert.deepEqual(restore(changed).exercises, changed.exercises);
  assert.equal(completed.exercises[0].sets.length, 2, 'input draft remains unchanged');
});

test('a fully completed move can be followed by a blank replacement without relabeling past sets', () => {
  let finished = completeWorkoutExercise(start(), 'row-1', epoch + 10000);
  const replacement = catalog.exercises.find(row => row.id !== entry.id && row.trainingMode === 'strength');
  let sequence = 0;
  const changed = swapWorkoutExercise(finished, 'row-1', replacement, catalog.catalogVersion, replacement.nameEn, epoch + 11000, () => `new-${++sequence}`);
  assert.equal(changed.exercises[0].sets.length, 2); assert(changed.exercises[0].sets.every(set => set.completed));
  assert.equal(changed.exercises[1].sets.length, 1); assert.equal(changed.exercises[1].sets[0].completed, false);
  assert.equal(changed.exercises[1].sets[0].weightKg, null);
  assert.notEqual(changed.exercises[1].sets[0].id, finished.exercises[0].sets[1].id);
  const max = { ...routine, exercises: Array.from({ length: 30 }, (_, index) => ({ ...routine.exercises[0], id: `row-${index}`, sets: routine.exercises[0].sets.map(set => ({ ...set })) })) };
  finished = toggleWorkoutSet(start(max), 'row-0', 'set-1', epoch + 10000);
  assert.throws(() => swapWorkoutExercise(finished, 'row-0', replacement, catalog.catalogVersion, replacement.nameEn, epoch + 11000, () => `limit-${++sequence}`), /30 movements/);
});

test('timestamp projection counts suspended time once and does not mutate stored anchors or the routine', () => {
  const draft = start();
  const projected = advanceWorkout(draft, epoch + 65000);
  assert.equal(projected.activeMs, 65000);
  assert.equal(projected.exercises[0].activeSeconds, 65);
  assert.equal(advanceWorkout(projected, epoch + 65000), projected);
  assert.equal(advanceWorkout(projected, epoch + 64000), projected);
  assert.equal(advanceWorkout(draft, epoch + 65000).activeMs, 65000);
  assert.equal(draft.activeMs, 0);
  assert.equal(routine.exercises[0].activeSeconds, 0);
});

test('starting a workout rejects a template retained from a different account', () => {
  assert.throws(() => createWorkout(routine, '33333333-3333-4333-8333-333333333333', '44444444-4444-4444-8444-444444444444', epoch));
});

test('rest contributes to session duration but not movement; explicit pause freezes both timers', () => {
  let draft = toggleWorkoutSet(start(), 'row-1', 'set-1', epoch + 10000);
  assert.equal(draft.rest.remainingMs, 30000);
  draft = changeWorkoutStatus(draft, 'paused', epoch + 15000);
  assert.equal(draft.activeMs, 15000);
  assert.equal(draft.exerciseActiveMs['row-1'], 10000);
  assert.equal(draft.rest.remainingMs, 25000);
  draft = advanceWorkout(draft, epoch + 100000);
  assert.equal(draft.activeMs, 15000);
  assert.equal(draft.rest.remainingMs, 25000);
  draft = changeWorkoutStatus(draft, 'active', epoch + 100000);
  draft = advanceWorkout(draft, epoch + 135000);
  assert.equal(draft.activeMs, 50000);
  assert.equal(draft.exerciseActiveMs['row-1'], 20000);
  assert.equal(draft.rest, null);
});

test('background restoration preserves the rest deadline and owner; review and paused drafts stay frozen', () => {
  const active = toggleWorkoutSet(start(), 'row-1', 'set-1', epoch + 10000);
  const returned = advanceWorkout(restore(active), epoch + 25000);
  assert.equal(returned.rest.remainingMs, 15000);
  assert.equal(returned.exercises[0].activeSeconds, 10);
  for (const status of ['paused', 'review']) {
    const frozen = changeWorkoutStatus(active, status, epoch + 12000);
    assert.equal(advanceWorkout(restore(frozen), epoch + 60000).activeMs, frozen.activeMs);
  }
  assert.throws(() => decodeWorkoutDraft(JSON.stringify(active), 'another-account'));
});

test('four-hour cap truncates a long background interval and cannot be resumed past the limit', () => {
  const capped = advanceWorkout(start(), epoch + MAX_WORKOUT_MS + 99999);
  assert.equal(capped.activeMs, MAX_WORKOUT_MS);
  assert.equal(capped.exercises[0].activeSeconds, 14400);
  assert.equal(capped.status, 'paused');
  assert.throws(() => changeWorkoutStatus(capped, 'active', epoch + MAX_WORKOUT_MS + 100000));
  assert.equal(advanceWorkout(capped, epoch + MAX_WORKOUT_MS + 999999).activeMs, MAX_WORKOUT_MS);
});

test('set undo retains its prescription, cancels its running rest and permits subsequent explicit completion', () => {
  const original = start();
  let draft = toggleWorkoutSet(original, 'row-1', 'set-1', epoch + 1000);
  assert.equal(draft.exercises[0].sets[0].completed, true);
  draft = toggleWorkoutSet(draft, 'row-1', 'set-1', epoch + 2000);
  assert.equal(draft.exercises[0].sets[0].completed, false);
  assert.equal(draft.exercises[0].sets[0].weightKg, 0);
  assert.equal(draft.rest, null);
  assert.equal(workoutReadyToFinish(draft), false);
  draft = toggleWorkoutSet(draft, 'row-1', 'set-1', epoch + 3000);
  assert.equal(workoutReadyToFinish(draft), true);
  assert.equal(original.exercises[0].sets[0].completed, false);
});

test('rest adjustments clamp to supported bounds; selecting a movement ends the prior rest', () => {
  let draft = toggleWorkoutSet(start(), 'row-1', 'set-1', epoch + 1000);
  draft = adjustWorkoutRest(draft, 1000, epoch + 1000);
  assert.equal(draft.rest.remainingMs, 600000);
  draft = adjustWorkoutRest(draft, -1000, epoch + 1000);
  assert.equal(draft.rest, null);
  draft = toggleWorkoutSet(toggleWorkoutSet(draft, 'row-1', 'set-1', epoch + 2000), 'row-1', 'set-1', epoch + 3000);
  assert.ok(draft.rest);
  assert.equal(selectWorkoutExercise(draft, 'row-1', epoch + 3000).rest, null);
  assert.throws(() => selectWorkoutExercise(draft, 'missing-row', epoch + 3000));
});

test('whole movement completion is explicit and the session cannot finish without at least one completed set', () => {
  assert.equal(workoutReadyToFinish(advanceWorkout(start(), epoch + 60000)), false);
  const completed = completeWorkoutExercise(start(), 'row-1', epoch + 5000);
  assert.equal(completed.exercises[0].sets.every(set => set.completed), true);
  assert.equal(completed.selectedExerciseId, null);
  assert.equal(workoutReadyToFinish(completed), true);
  assert.throws(() => toggleWorkoutSet(changeWorkoutStatus(completed, 'paused', epoch + 6000), 'row-1', 'set-1', epoch + 7000));
});

test('restoration accepts a genuinely unfinished blank row but rejects a completed blank row and invalid hidden weight', () => {
  const draft = start();
  const blank = { ...draft.exercises[0].sets[0], reps: null, weightKg: null };
  const withSet = set => ({ ...draft, exercises: [{ ...draft.exercises[0], sets: [set] }] });
  assert.equal(restore(withSet(blank)).exercises[0].sets[0].reps, null);
  assert.throws(() => restore(withSet({ ...blank, completed: true })));
  assert.throws(() => restore(withSet({ ...blank, weightKg: -2 })));
});

test('restoration rejects inconsistent source links, malformed timer maps and finish timestamps', () => {
  const draft = advanceWorkout(start(), epoch + 1000);
  assert.throws(() => restore({ ...draft, routineId: null, routineVersion: 1 }));
  assert.throws(() => restore({ ...draft, planId: 'not-an-id', planVersion: 1 }));
  assert.throws(() => restore({ ...draft, exerciseActiveMs: { ...draft.exerciseActiveMs, rogue: 'text' } }));
  assert.throws(() => restore({ ...draft, exerciseActiveMs: { 'row-1': 99999 } }));
  assert.throws(() => restore({ ...draft, status: 'review', finishedAt: new Date(epoch - 1).toISOString() }));
  assert.throws(() => restore({ ...draft, status: 'active', submissionPending: true }));
});

test('uncertain submission restoration keeps the exact frozen session payload and forbids account substitution', () => {
  const completed = toggleWorkoutSet(start(), 'row-1', 'set-1', epoch + 5000);
  const review = { ...changeWorkoutStatus(completed, 'review', epoch + 10000), submissionPending: true };
  const restored = restore(review);
  assert.deepEqual(restored, review);
  const later = advanceWorkout(restored, epoch + 120000);
  for (const key of ['id', 'finishedAt', 'activeMs', 'exercises']) assert.deepEqual(later[key], review[key]);
  assert.throws(() => decodeWorkoutDraft(JSON.stringify(review), '44444444-4444-4444-8444-444444444444'));
});

test('plan import preserves explicitly prescribed repetitions for mixed movements', () => {
  const mixed = catalog.exercises.find(exercise => exercise.trainingMode === 'mixed');
  const item = { label: mixed.nameEn, day: '2026-10-12', details: 'TEST mixed reps', minutes: null, exercise: { exercise_id: mixed.id, catalog_version: catalog.catalogVersion, sets: 2, reps: 10, rest_seconds: 45, load_kg: null, side: null } };
  let id = 0;
  const imported = routineFromPlanItems(routine.id, user, routine.title, [item], () => `test-${++id}`);
  assert.equal(imported.exercises[0].sets[0].reps, 10);
  assert.equal(imported.exercises[0].sets[0].durationSeconds, null);
  assert.equal(imported.exercises[0].sets.length, 2);
});

const byId = id => catalog.exercises.find(row => row.id === id);
const rowOf = (id, exercise, sets, extra = {}) => ({ id, exerciseId: exercise.id, catalogVersion: catalog.catalogVersion, name: exercise.nameEn, trainingMode: exercise.trainingMode, note: '', activeSeconds: 0, energyReferenceId: null, sets, ...extra });
const setOf = (id, extra = {}) => ({ id, kind: 'working', reps: 10, weightKg: null, durationSeconds: null, restSeconds: 30, completed: false, ...extra });

test('deleting a set removes only an unfinished row, keeps at least one set and never reaches the saved session', () => {
  const three = { ...routine, exercises: [{ ...routine.exercises[0], sets: [...routine.exercises[0].sets, setOf('set-3')] }] };
  let draft = toggleWorkoutSet(start(three), 'row-1', 'set-1', epoch + 1000);
  assert.throws(() => removeWorkoutSet(draft, 'row-1', 'set-1', epoch + 2000), /Uncheck/);
  assert.throws(() => removeWorkoutSet(draft, 'row-1', 'missing', epoch + 2000));
  draft = removeWorkoutSet(draft, 'row-1', 'set-2', epoch + 2000);
  assert.deepEqual(draft.exercises[0].sets.map(set => set.id), ['set-1', 'set-3']);
  assert.equal(draft.rest.setId, 'set-1', 'another set’s rest keeps running');
  assert.equal(draft.activeMs, 2000);
  assert.equal(three.exercises[0].sets.length, 3, 'the routine template is unchanged');
  assert.equal(restore(draft).exercises[0].sets.length, 2);
  draft = toggleWorkoutSet(draft, 'row-1', 'set-3', epoch + 3000);
  const review = changeWorkoutStatus(draft, 'review', epoch + 4000);
  assert.doesNotMatch(JSON.stringify(review.exercises), /set-2/);
  assert.equal(summarizeWorkout(review.exercises, null, false).completedSets, 2);
  const single = start({ ...routine, exercises: [{ ...routine.exercises[0], sets: [routine.exercises[0].sets[1]] }] });
  assert.throws(() => removeWorkoutSet(single, 'row-1', 'set-2', epoch + 1000), /at least one/);
});

test('undo restores the deleted set unfinished at its old position, with a scenario that is eligible again', () => {
  const goblet = byId('dumbbell_goblet_squat');
  const loaded = { ...routine, exercises: [rowOf('row-1', goblet, [setOf('set-a', { weightKg: 12 }), setOf('set-b', { weightKg: 0 }), setOf('set-c', { weightKg: 0 })], { energyReferenceId: 'workout_v1_resistance_varied' })] };
  const draft = start(loaded);
  const removed = removeWorkoutSet(draft, 'row-1', 'set-a', epoch + 1000);
  assert.equal(removed.exercises[0].energyReferenceId, null, 'no loaded set is left, so the scenario no longer applies');
  const undone = restoreWorkoutSet(removed, 'row-1', draft.exercises[0].sets[0], 0, epoch + 2000, 'workout_v1_resistance_varied');
  assert.deepEqual(undone.exercises[0].sets, draft.exercises[0].sets);
  assert.equal(undone.exercises[0].energyReferenceId, 'workout_v1_resistance_varied');
  const middle = restoreWorkoutSet(removeWorkoutSet(draft, 'row-1', 'set-b', epoch + 1000), 'row-1', draft.exercises[0].sets[1], 1, epoch + 2000);
  assert.deepEqual(middle.exercises[0].sets.map(set => set.id), ['set-a', 'set-b', 'set-c']);
  assert.equal(restoreWorkoutSet(removed, 'row-1', { ...draft.exercises[0].sets[0], completed: true }, 0, epoch + 2000).exercises[0].sets[0].completed, false);
  assert.throws(() => restoreWorkoutSet(undone, 'row-1', draft.exercises[0].sets[0], 0, epoch + 3000), /no longer/);
  assert.throws(() => restoreWorkoutSet(removed, 'missing-row', draft.exercises[0].sets[0], 0, epoch + 3000), /no longer/);
  assert.throws(() => restoreWorkoutSet({ ...removed, status: 'review', finishedAt: new Date(epoch + 3000).toISOString() }, 'row-1', draft.exercises[0].sets[0], 0, epoch + 3000), /no longer/);
});

test('Swap move changes this session only: timed sets keep durations; rep sets take blank defaults; time, scenario and note reset', () => {
  const walk = byId('treadmill_walk_3mph'), bike = byId('stationary_bike_50w'), squat = byId('bodyweight_squat'), lunge = byId('reverse_lunge');
  const mixed = { ...routine, exercises: [
    rowOf('row-1', walk, [setOf('set-1', { kind: 'warmup', reps: null, durationSeconds: 300, restSeconds: 0 }), setOf('set-2', { reps: null, durationSeconds: 900, restSeconds: 60 })], { note: 'TEST incline 1', energyReferenceId: walk.energyReferenceIds[0] }),
    rowOf('row-2', squat, [setOf('set-1', { kind: 'warmup', reps: 8, weightKg: 0 }), setOf('set-2', { reps: 12, weightKg: 0, restSeconds: 45 })]),
  ] };
  let id = 0; const makeId = () => `swap-${++id}`;
  const running = advanceWorkout(start(mixed), epoch + 30000);
  const timed = swapWorkoutExercise(running, 'row-1', bike, catalog.catalogVersion, bike.nameEn, epoch + 30000, makeId);
  const swappedRow = timed.exercises[0];
  assert.equal(swappedRow.id, 'swap-1'); assert.equal(swappedRow.exerciseId, bike.id); assert.equal(swappedRow.trainingMode, 'cardio');
  assert.deepEqual(swappedRow.sets.map(set => [set.kind, set.durationSeconds, set.reps, set.restSeconds, set.completed]), [['warmup', 300, null, 0, false], ['working', 900, null, 60, false]]);
  assert.equal(swappedRow.energyReferenceId, null); assert.equal(swappedRow.activeSeconds, 0); assert.equal(swappedRow.note, '');
  assert.equal(timed.selectedExerciseId, 'swap-1');
  assert.deepEqual(timed.exerciseActiveMs, { 'swap-1': 0, 'row-2': 0 });
  assert.equal(timed.activeMs, 30000, 'session time is unchanged');
  assert.equal(timed.routineId, running.routineId); assert.equal(timed.routineVersion, running.routineVersion);
  assert.equal(mixed.exercises[0].exerciseId, walk.id, 'the routine template is unchanged');
  assert.deepEqual(restore(timed).exercises, timed.exercises);
  const reps = swapWorkoutExercise(timed, 'row-2', lunge, catalog.catalogVersion, lunge.nameEn, epoch + 31000, makeId);
  assert.deepEqual(reps.exercises[1].sets.map(set => [set.kind, set.reps, set.weightKg, set.durationSeconds, set.restSeconds]), [['warmup', null, null, null, 30], ['working', null, null, null, 45]]);
  assert.equal(timedByDefault(lunge), false); assert.equal(timedByDefault(byId('front_plank')), true); assert.equal(timedByDefault(bike), true);
  assert.equal(workoutReadyToFinish(reps), false, 'blank defaults must be filled or removed before finishing');
  let filled = reps;
  for (const set of reps.exercises[1].sets) filled = updateWorkoutSet(filled, reps.exercises[1].id, set.id, { reps: 10 }, epoch + 32000);
  filled = toggleWorkoutSet(filled, reps.exercises[1].id, reps.exercises[1].sets[1].id, epoch + 33000);
  assert.equal(workoutReadyToFinish(filled), true);
  assert.equal(restore(reps).exercises[1].sets[0].reps, null);
  assert.throws(() => restoreWorkoutSet(reps, 'row-2', mixed.exercises[1].sets[0], 0, epoch + 34000), /no longer/, 'undo cannot put an old move’s set into the new move');
  const partial = swapWorkoutExercise(filled, reps.exercises[1].id, squat, catalog.catalogVersion, squat.nameEn, epoch + 34000, makeId);
  assert.equal(partial.exercises[1].exerciseId, lunge.id);
  assert.deepEqual(partial.exercises[1].sets, filled.exercises[1].sets.filter(set => set.completed), 'completed work stays under the original identity');
  assert.equal(partial.exercises[2].exerciseId, squat.id);
  assert.equal(partial.exercises[2].sets.length, 1, 'only unfinished targets transfer');
  assert.equal(partial.exercises[2].sets[0].weightKg, null);
  assert.deepEqual(restore(partial).exercises, partial.exercises);
  assert.throws(() => swapWorkoutExercise(running, 'row-1', squat, catalog.catalogVersion, squat.nameEn, epoch + 34000, makeId), /already/);
  assert.throws(() => swapWorkoutExercise(running, 'row-2', squat, catalog.catalogVersion, squat.nameEn, epoch + 34000, makeId), /already/, 'a move already in the session is not reused');
  assert.throws(() => swapWorkoutExercise(running, 'row-2', lunge, 'older-release', lunge.nameEn, epoch + 34000, makeId), /already/);
  assert.throws(() => swapWorkoutExercise(changeWorkoutStatus(running, 'review', epoch + 34000), 'row-2', lunge, catalog.catalogVersion, lunge.nameEn, epoch + 34000, makeId));
  assert.throws(() => swapWorkoutExercise(running, 'missing-row', lunge, catalog.catalogVersion, lunge.nameEn, epoch + 34000, makeId));
});

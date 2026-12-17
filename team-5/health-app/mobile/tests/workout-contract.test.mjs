import test from 'node:test';
import assert from 'node:assert/strict';
import { workoutModule } from './helpers/workout-modules.mjs';
const { validateWorkoutSet, validateWorkoutExercises, validateWorkoutRoutineDraft, summarizeWorkout, workoutEnergyReferences } = await import(workoutModule);
const set = (patch = {}) => ({ id: 'set-one', kind: 'working', reps: 8, weightKg: 20, durationSeconds: null, restSeconds: 90, completed: false, ...patch });
const exercise = (patch = {}) => ({ id: 'exercise-one', exerciseId: 'dumbbell_goblet_squat', catalogVersion: '2026-10-09.1', name: 'Synthetic squat', trainingMode: 'strength', note: '', activeSeconds: 0, energyReferenceId: null, sets: [set()], ...patch });

test('set values retain zero and null while malformed and ambiguous measurements are rejected', () => {
  assert(validateWorkoutSet(set({ weightKg: 0, restSeconds: 0 })));
  assert(validateWorkoutSet(set({ weightKg: null })));
  assert(validateWorkoutSet(set({ reps: null, weightKg: null, durationSeconds: 30 })));
  for (const patch of [{ reps: null }, { durationSeconds: 10 }, { reps: null, durationSeconds: 10 }, { reps: 0 }, { reps: 101 }, { weightKg: NaN }, { weightKg: Infinity }, { weightKg: '10' }, { weightKg: 1.001 }, { restSeconds: 600.1 }, { restSeconds: 601 }, { kind: 'drop' }, { id: 'unsafe id' }, { completed: null }, { extra: true }]) assert.equal(validateWorkoutSet(set(patch)), false, JSON.stringify(patch));
  assert(validateWorkoutSet(set({ weightKg: 19.99 })));
  assert.equal(validateWorkoutSet(set({ completed: true }), true), false);
});

test('routine schema keeps stable unique IDs, supported immutable references and blank generic energy', () => {
  const draft = { id: '10000000-0000-4000-8000-000000000001', title: 'Synthetic routine', note: '', expectedVersion: 0, exercises: [exercise()] };
  assert(validateWorkoutRoutineDraft(draft));
  assert.equal(validateWorkoutRoutineDraft({ ...draft, expectedVersion: -1 }), false);
  assert.equal(validateWorkoutRoutineDraft({ ...draft, title: ' ' }), false);
  for (const patch of [{ activeSeconds: 1 }, { sets: [set({ completed: true })] }, { sets: [set(), set()] }, { exerciseId: 'unknown' }, { catalogVersion: 'future' }, { trainingMode: 'cardio' }, { energyReferenceId: 'met_2024_17355' }, { name: '' }, { note: 'x'.repeat(1001) }, { id: 'name with space' }, { extra: true }]) assert.equal(validateWorkoutRoutineDraft({ ...draft, exercises: [exercise(patch)] }), false);
  assert.equal(validateWorkoutExercises([exercise(), exercise()]), false);
  assert.equal(validateWorkoutExercises([]), false);
  assert.equal(validateWorkoutExercises(Array.from({ length: 31 }, (_, i) => exercise({ id: `exercise-${i}` }))), false);
  assert(validateWorkoutExercises([exercise({ exerciseId: null, catalogVersion: null, trainingMode: 'mobility', sets: [set({ reps: null, weightKg: null, durationSeconds: 30 })] })]));
  assert.equal(validateWorkoutExercises([exercise({ exerciseId: null, catalogVersion: null, energyReferenceId: 'met_2024_17355' })]), false);
});

test('actual session summary counts only completed work and keeps warmups out of working volume', () => {
  const rows = [exercise({ activeSeconds: 120, sets: [set({ id: 'warm', kind: 'warmup', weightKg: 10, completed: true }), set({ id: 'work', completed: true }), set({ id: 'skipped' })] })];
  assert(validateWorkoutExercises(rows));
  assert.equal(validateWorkoutExercises(rows, { routine: true }), false);
  const summary = summarizeWorkout(rows, 70, true);
  assert.equal(summary.completedSets, 2); assert.equal(summary.completedWorkingSets, 1); assert.equal(summary.completedWarmupSets, 1); assert.equal(summary.completedExercises, 0); assert.equal(summary.workingVolumeKg, 160); assert.equal(summary.kcal, null); assert.equal(summary.energyStatus, 'missing_reference');
});

test('source-backed energy uses measured movement seconds only and missing conditions suppress the entire total', () => {
  const cardio = exercise({ exerciseId: 'treadmill_walk_3mph', trainingMode: 'cardio', activeSeconds: 600, energyReferenceId: 'met_2024_17355', sets: [set({ reps: null, weightKg: null, durationSeconds: 700, completed: true })] });
  const summary = summarizeWorkout([cardio], 70, true);
  assert.equal(summary.kcal, 44.3); assert.equal(summary.movementSeconds, 600); assert.equal(summary.cardioSeconds, 600); assert.equal(summary.timedSetSeconds, 700);
  assert.equal(summarizeWorkout([cardio], null, true).energyStatus, 'missing_body_mass');
  assert.equal(summarizeWorkout([cardio], 19, true).energyStatus, 'missing_body_mass');
  assert.equal(summarizeWorkout([cardio], 70, false).energyStatus, 'unconfirmed_reference');
  assert.equal(summarizeWorkout([{ ...cardio, energyReferenceId: null }], 70, true).energyStatus, 'missing_reference');
  assert.equal(summarizeWorkout([{ ...cardio, activeSeconds: 0 }], 70, true).energyStatus, 'no_movement');
  assert.equal(summarizeWorkout([cardio, exercise({ id: 'extra', activeSeconds: 1 })], 70, true).kcal, null);
  assert.deepEqual(summary.energyReferences, [{ exerciseRowId: 'exercise-one', referenceId: 'met_2024_17355', sourceId: 'compendium_walk', met: 3.8, seconds: 600 }]);
});

test('weight-training references require matching equipment, loads, repetitions and an explicit scenario', () => {
  assert.deepEqual(workoutEnergyReferences(exercise()).map(row => [row.id, row.met]), [['workout_v1_resistance_varied', 3.5], ['workout_v1_resistance_vigorous', 6]]);
  const rows = [exercise({ activeSeconds: 600, energyReferenceId: 'workout_v1_resistance_varied', sets: [set({ completed: true })] })];
  assert(validateWorkoutExercises(rows));
  assert.equal(summarizeWorkout(rows, 70, true).kcal, 40.8);
  assert.equal(summarizeWorkout(rows, 70, false).kcal, null);
  assert.equal(summarizeWorkout([{ ...rows[0], energyReferenceId: 'workout_v1_resistance_vigorous' }], 70, true).kcal, 70);
  assert.deepEqual(workoutEnergyReferences(exercise({ sets: [set({ reps: 5 })] })).map(row => row.id), ['workout_v1_resistance_vigorous']);
  for (const patch of [{ sets: [set({ weightKg: null })] }, { sets: [set({ weightKg: 0 })] }, { exerciseId: 'bodyweight_squat' }, { exerciseId: 'band_standing_row' }, { exerciseId: null, catalogVersion: null }, { sets: [set({ reps: null, weightKg: null, durationSeconds: 30 })] }]) assert.deepEqual(workoutEnergyReferences(exercise(patch)), []);
  assert.equal(validateWorkoutExercises([exercise({ energyReferenceId: 'workout_v1_resistance_varied', sets: [set({ reps: 5 })] })]), false);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Buffer } from 'node:buffer';
import ts from 'typescript';

const asModule = source => 'data:text/javascript;base64,' + Buffer.from(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText).toString('base64');
const catalog = JSON.parse(readFileSync(new URL('../../data/exercises/catalog.json', import.meta.url), 'utf8'));
const exercisesModule = asModule(readFileSync(new URL('../../shared/exercises.ts', import.meta.url), 'utf8').replace(/^import rawCatalog.*$/m, `const rawCatalog = ${JSON.stringify(catalog)};`));
const source = readFileSync(new URL('../src/lib/training-types.ts', import.meta.url), 'utf8').replace("from '../../../shared/exercises'", `from '${exercisesModule}'`);
const types = await import(asModule(source));
const { trainingTypes, trainingTypeOfMode, trainingModeOfType, trainingTypeLabel, trainingTypeWord, difficultyLevel, difficultyLabel, kcalPer10Min, energyRange, exerciseKcalPer10Min,
  exerciseCountsByType, countItemsByType, minutesByType, dominantType, itemsDifficulty, itemsKcalRange, trainingDays, planItemType, isJumpingExercise, nextSwapExercise, ASSUMED_BODY_MASS_KG, workoutFeels, workoutFeelLabel, noteFeel, noteWithFeel } = types;
const version = catalog.catalogVersion;
const byId = id => catalog.exercises.find(row => row.id === id);
const item = (id, minutes, extra = {}) => ({ label: `TEST ${id ?? 'free text'}`, day: '2026-10-14', details: 'Synthetic fixture', minutes, exercise: id ? { exercise_id: id, catalog_version: version, sets: null, reps: null, rest_seconds: null, load_kg: null, side: null } : null, ...extra });
const row = (planItem, date, progress, kind = 'workout') => ({ plan: { id: 'test-plan', version: 1, kind, title: 'TEST plan' }, index: 0, item: planItem, date, ...(progress ? { progress } : {}) });

test('training types map catalog modes 1:1, with mixed shown as HIIT and bilingual labels', () => {
  assert.deepEqual([...trainingTypes], ['cardio', 'strength', 'hiit', 'mobility']);
  assert.deepEqual(['cardio', 'strength', 'mixed', 'mobility'].map(trainingTypeOfMode), ['cardio', 'strength', 'hiit', 'mobility']);
  for (const type of trainingTypes) assert.equal(trainingTypeOfMode(trainingModeOfType(type)), type);
  assert.deepEqual(trainingTypes.map(type => trainingTypeLabel(type, false)), ['Cardio', 'Strength', 'HIIT', 'Mobility']);
  assert.deepEqual(trainingTypes.map(type => trainingTypeLabel(type, true)), ['有氧', '力量', 'HIIT', '柔韧恢复']);
  assert.equal(trainingTypeLabel('other', false), 'Other');
  assert.equal(trainingTypeWord('strength', false), 'strength');
  assert.equal(trainingTypeWord('hiit', false), 'HIIT');
});

test('difficulty is renamed Light / Moderate / Intense from the catalog editorial label', () => {
  assert.deepEqual(['beginner', 'intermediate', 'advanced'].map(difficultyLevel), [1, 2, 3]);
  assert.deepEqual([1, 2, 3].map(level => difficultyLabel(level, false)), ['Light', 'Moderate', 'Intense']);
  assert.deepEqual([1, 2, 3].map(level => difficultyLabel(level, true)), ['轻松', '适中', '高强度']);
  assert(catalog.exercises.every(row => [1, 2, 3].includes(difficultyLevel(row.difficulty))));
});

test('kcal per 10 min follows MET × kg × 10/60 × 1.05 as a ±20% range and flags the assumed 70 kg', () => {
  const assumed = kcalPer10Min(3.8);
  const exact = 3.8 * 70 * 10 / 60 * 1.05;
  assert.equal(ASSUMED_BODY_MASS_KG, 70);
  assert.equal(assumed.weightKg, 70); assert.equal(assumed.estimated, true);
  assert.ok(Math.abs(assumed.kcal - exact) <= 0.05);
  assert.equal(assumed.low, Math.round(exact * 0.8)); assert.equal(assumed.high, Math.round(exact * 1.2));
  const known = kcalPer10Min(3.8, 80);
  assert.equal(known.estimated, false); assert.equal(known.weightKg, 80);
  assert.equal(known.high, Math.round(3.8 * 80 * 10 / 60 * 1.05 * 1.2));
  for (const weight of [null, undefined, 10, 401, NaN]) assert.equal(kcalPer10Min(3.8, weight).estimated, true);
  for (const met of [0, -1, NaN, Infinity, 31]) assert.equal(kcalPer10Min(met), null);
  assert.equal(energyRange([], 10), null);
  assert.equal(energyRange([4], 0), null);
  assert.equal(energyRange([4], 241), null);
});

test('only catalog moves with a MET reference get a per-move number', () => {
  for (const exercise of catalog.exercises) {
    const energy = exerciseKcalPer10Min(exercise);
    assert.equal(energy !== null, exercise.energyReferenceIds.length > 0, exercise.id);
  }
  assert.equal(exerciseKcalPer10Min(byId('bodyweight_squat')), null);
  assert.equal(exerciseKcalPer10Min(byId('cat_cow')), null);
  const met = catalog.energyReferences.find(ref => ref.id === byId('treadmill_walk_3mph').energyReferenceIds[0]).met;
  assert.deepEqual(exerciseKcalPer10Min(byId('treadmill_walk_3mph')), kcalPer10Min(met));
});

test('library counts per type come from the catalog itself', () => {
  const counts = exerciseCountsByType();
  for (const type of trainingTypes) assert.equal(counts[type], catalog.exercises.filter(row => row.trainingMode === trainingModeOfType(type)).length);
  assert.equal(Object.values(counts).reduce((sum, value) => sum + value, 0), catalog.exercises.length);
});

test('plan items are typed by their catalog reference; free text and unbundled versions are Other; unknown minutes stay unknown', () => {
  const items = [item('treadmill_walk_3mph', 20), item('bodyweight_squat', 10), item('bodyweight_squat', null), item('kettlebell_swing', 5), item('cat_cow', 5), item(null, 30), { ...item('push_up', 15), exercise: { ...item('push_up', 15).exercise, catalog_version: 'older-release' } }];
  assert.equal(planItemType(items[5]), 'other');
  assert.equal(planItemType(items[6]), 'other');
  assert.deepEqual(countItemsByType(items), { cardio: 1, strength: 2, hiit: 1, mobility: 1, other: 2 });
  const minutes = minutesByType(items);
  assert.deepEqual(minutes.minutes, { cardio: 20, strength: 10, hiit: 5, mobility: 5, other: 45 });
  assert.deepEqual(minutes.unknown, { cardio: 0, strength: 1, hiit: 0, mobility: 0, other: 0 });
  assert.equal(minutes.total, 85);
  assert.equal(dominantType(items), 'other');
  assert.equal(dominantType(items.slice(0, 2)), 'cardio');
  assert.equal(dominantType([item('bodyweight_squat', null), item('cat_cow', null), item('push_up', null)]), 'strength');
  assert.equal(dominantType([]), null);
  assert.equal(itemsDifficulty(items), 3);
  assert.equal(itemsDifficulty([item('bodyweight_squat', 10)]), 1);
  assert.equal(itemsDifficulty([item(null, 10)]), null);
});

test('a session burn range needs a MET and planned minutes for every move, never a partial total', () => {
  const walk = item('treadmill_walk_3mph', 20), bike = item('stationary_bike_50w', 10);
  const metOf = id => catalog.energyReferences.find(ref => ref.id === byId(id).energyReferenceIds[0]).met;
  const range = itemsKcalRange([walk, bike]);
  const raw = (metOf('treadmill_walk_3mph') * 20 + metOf('stationary_bike_50w') * 10) * 70 / 60 * 1.05;
  assert.equal(range.low, Math.round(raw * 0.8)); assert.equal(range.high, Math.round(raw * 1.2)); assert.equal(range.estimated, true);
  assert.equal(itemsKcalRange([walk, item('bodyweight_squat', 10)]), null);
  assert.equal(itemsKcalRange([walk, item('stationary_bike_50w', null)]), null);
  assert.equal(itemsKcalRange([walk, item('stationary_bike_50w', 0)]), null);
  assert.equal(itemsKcalRange([walk, item(null, 10)]), null);
  assert.equal(itemsKcalRange([]), null);
  assert.equal(itemsKcalRange([walk], 60).estimated, false);
});

test('week days show planned minutes, the main type and done / to do / rest with Today’s done semantics', () => {
  const dates = ['2026-10-12', '2026-10-13', '2026-10-14', '2026-10-15', '2026-10-16', '2026-10-17', '2026-10-18'];
  const rows = [
    row(item('treadmill_walk_3mph', 25), '2026-10-13', { status: 'done', local_date: '2026-10-13' }),
    row(item('bodyweight_squat', 20), '2026-10-15', { status: 'done', local_date: '2026-10-14' }),
    row(item('push_up', null), '2026-10-15'),
    row(item('cat_cow', 10), '2026-10-16', { status: 'skipped', local_date: '2026-10-16' }),
    row(item(null, 30), '2026-10-17', undefined, 'meal'),
    row(item('bodyweight_squat', 15), null),
  ];
  const week = trainingDays(rows, dates);
  assert.deepEqual(week.map(day => day.status), ['rest', 'done', 'rest', 'todo', 'todo', 'rest', 'rest']);
  assert.deepEqual(week.map(day => day.minutes), [0, 25, 0, 20, 10, 0, 0]);
  assert.deepEqual(week.map(day => day.unknownMinutes), [0, 0, 0, 1, 0, 0, 0]);
  assert.deepEqual(week.map(day => day.type), [null, 'cardio', null, 'strength', 'mobility', null, null]);
  const deleted = trainingDays([{ ...rows[0], plan: { ...rows[0].plan, deleted_at: '2026-10-14T00:00:00Z' } }], dates);
  assert.equal(deleted[1].status, 'rest');
});

test('jumping moves are identified from catalog movement data only', () => {
  assert.deepEqual(catalog.exercises.filter(isJumpingExercise).map(row => row.id).sort(), ['jump_rope', 'jumping_jack']);
  assert(catalog.exercises.filter(isJumpingExercise).every(row => row.movementPattern === 'jump'));
});

test('Swap move picks the next unused move of the same type in catalog order, wrapping, and never a jumping move', () => {
  for (const exercise of catalog.exercises) {
    const current = { exerciseId: exercise.id, catalogVersion: version, trainingMode: exercise.trainingMode };
    const candidate = nextSwapExercise(current, [exercise.id]);
    const sameType = catalog.exercises.filter(row => row.trainingMode === exercise.trainingMode && row.id !== exercise.id && !isJumpingExercise(row));
    if (!sameType.length) { assert.equal(candidate, undefined, exercise.id); continue; }
    assert.equal(candidate.trainingMode, exercise.trainingMode, exercise.id);
    assert.notEqual(candidate.id, exercise.id);
    assert.equal(isJumpingExercise(candidate), false, exercise.id);
    const group = catalog.exercises.filter(row => row.trainingMode === exercise.trainingMode);
    const after = [...group.slice(group.indexOf(exercise) + 1), ...group.slice(0, group.indexOf(exercise))].find(row => !isJumpingExercise(row));
    assert.equal(candidate.id, after.id, exercise.id);
  }
  const cardio = catalog.exercises.filter(row => row.trainingMode === 'cardio');
  const jog = { exerciseId: 'jogging_self_selected', catalogVersion: version, trainingMode: 'cardio' };
  assert.equal(nextSwapExercise(jog, ['jogging_self_selected']).id, cardio[0].id, 'skips jump_rope and wraps');
  assert.equal(nextSwapExercise(jog, ['jogging_self_selected', cardio[0].id]).id, cardio[1].id, 'skips moves already in the session');
  const rope = { exerciseId: 'jump_rope', catalogVersion: version, trainingMode: 'cardio' };
  assert.equal(isJumpingExercise(nextSwapExercise(rope, ['jump_rope'])), false);
  const swing = { exerciseId: 'kettlebell_swing', catalogVersion: version, trainingMode: 'mixed' };
  assert.equal(nextSwapExercise(swing, ['kettlebell_swing']).id, 'bear_crawl');
  assert.equal(nextSwapExercise(swing, ['kettlebell_swing', 'bear_crawl']), undefined, 'jumping_jack is never offered');
  const custom = { exerciseId: null, catalogVersion: null, trainingMode: 'mobility' };
  assert.equal(nextSwapExercise(custom, [null]).id, catalog.exercises.find(row => row.trainingMode === 'mobility').id);
  const older = { exerciseId: 'cat_cow', catalogVersion: 'older-release', trainingMode: 'mobility' };
  assert.equal(nextSwapExercise(older, []).id, 'child_pose');
  // Repeated swaps cycle through every non-jumping cardio move before returning.
  let current = { exerciseId: 'treadmill_walk_3mph', catalogVersion: version, trainingMode: 'cardio' }; const seen = [];
  for (let step = 0; step < 7; step++) { const next = nextSwapExercise(current, [current.exerciseId]); seen.push(next.id); current = { ...current, exerciseId: next.id }; }
  assert.deepEqual(seen, [...cardio.filter(row => !isJumpingExercise(row)).map(row => row.id).slice(1), 'treadmill_walk_3mph']);
});

test('training wording never says "Too hard" and names the movement change', () => {
  const files = ['../src/components/TrainHome.tsx', '../src/components/ExerciseCatalog.tsx', '../src/components/WorkoutSessionScreen.tsx', '../src/lib/training-types.ts'].map(path => readFileSync(new URL(path, import.meta.url), 'utf8'));
  for (const text of files) assert.doesNotMatch(text, /too hard/i);
  assert.match(files[2], /'Change movement'/);
  assert.doesNotMatch(files[1], /'Beginner'|'Advanced'|'Easy'|'Hard'/);
});

test('workout feel is a removable first note line in either language and never says too hard', () => {
  assert.deepEqual(workoutFeels.map(feel => workoutFeelLabel(feel, false)), ['Light', 'Just right', 'Intense']);
  assert.deepEqual(workoutFeels.map(feel => workoutFeelLabel(feel, true)), ['轻松', '刚好', '高强度']);
  assert.equal(workoutFeels.some(feel => /too hard|太难/i.test(workoutFeelLabel(feel, false) + workoutFeelLabel(feel, true))), false);
  assert.equal(noteWithFeel('', 'just_right', false), 'Felt: Just right');
  assert.equal(noteWithFeel('Knees fine today', 'light', false), 'Felt: Light\nKnees fine today');
  assert.equal(noteWithFeel('Felt: Light\nKnees fine today', 'intense', true), '体感：高强度\nKnees fine today');
  assert.equal(noteWithFeel('体感：高强度\nKnees fine today', null, true), 'Knees fine today');
  assert.equal(noteFeel('体感：高强度\nKnees fine today'), 'intense');
  assert.equal(noteFeel('Felt: Just right'), 'just_right');
  assert.equal(noteFeel('Felt tired before starting'), null);
  assert.equal(noteFeel(''), null);
  assert.equal(noteWithFeel('x'.repeat(2000), 'light', false).length, 2000);
});

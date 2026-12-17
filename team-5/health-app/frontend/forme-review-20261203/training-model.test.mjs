import test from 'node:test';
import assert from 'node:assert/strict';
import { MOVEMENTS } from './catalog.js';
import { LB_PER_KG, displayLoad, canonicalLoad, copyPlan, completedMoves, adjustSets, replaceMovement } from './training-model.js';

const movement = id => {
  const found = MOVEMENTS.find(value => value.id === id);
  assert.ok(found, `Expected real catalog movement ${id}`);
  return found;
};
const sample = () => [{
  id: 'dumbbell_goblet_squat', load: 12, loadKind: 'external', unit: 'kg total', timed: false,
  sets: [{ load: 12, reps: 10, done: true }, { load: 14, reps: 8, done: false }, { load: null, reps: 10, done: false }],
}];

test('session editing uses independent movement and set objects, leaving the template unchanged', () => {
  const template = sample(), baseline = structuredClone(template);
  template.forEach(move => { move.sets.forEach(Object.freeze); Object.freeze(move.sets); Object.freeze(move); });
  Object.freeze(template);
  const draft = copyPlan(template);
  draft[0].sets[1].load = 17;
  adjustSets(draft[0], 1);
  replaceMovement(draft, 0, movement('push_up'), []);
  assert.deepEqual(template, baseline);
  assert.notEqual(draft[0], template[0]);
});

test('reducing sets removes the last unfinished row and preserves checked rows even at the end', () => {
  const move = sample()[0];
  move.sets[2].done = true;
  const first = move.sets[0], last = move.sets[2];
  assert.equal(adjustSets(move, -1), true);
  assert.deepEqual(move.sets, [first, last]);
  assert.equal(move.sets[0], first);
  assert.equal(move.sets[1], last);
  assert.equal(adjustSets(move, -1), false);
  assert.deepEqual(move.sets, [first, last]);
});

test('an unfinished movement retains one editable row and cannot exceed twelve sets', () => {
  const move = sample()[0];
  move.sets.forEach(set => { set.done = false; });
  assert.equal(adjustSets(move, -1), true);
  assert.equal(adjustSets(move, -1), true);
  assert.equal(adjustSets(move, -1), false);
  assert.equal(move.sets.length, 1);
  for (let index = 0; index < 11; index++) assert.equal(adjustSets(move, 1), true);
  assert.equal(move.sets.length, 12);
  assert.equal(adjustSets(move, 1), false);
  assert.equal(move.sets.length, 12);
});

test('adding a set copies this movement prescription without copying completion or guessing an unknown load', () => {
  const move = sample()[0];
  const last = move.sets.at(-1);
  last.done = true;
  assert.equal(adjustSets(move, 1), true);
  assert.deepEqual(move.sets.at(-1), { load: null, reps: 10, done: false });
  assert.notEqual(move.sets.at(-1), last);
  assert.equal(last.done, true);
});

test('replacement keeps completed work with its original movement and starts unknown new loads', () => {
  const plan = sample(), retained = [];
  const original = structuredClone(plan[0]);
  assert.equal(replaceMovement(plan, 0, movement('barbell_back_squat'), retained), true);
  assert.equal(plan[0].id, 'barbell_back_squat');
  assert.equal(plan[0].loadKind, 'external');
  assert.equal(plan[0].load, null);
  assert.equal(plan[0].sets.length, 2);
  assert.ok(plan[0].sets.every(set => set.load === null && !set.done));
  assert.deepEqual(retained, [{ ...original, sets: [original.sets[0]] }]);
  plan[0].sets[0].load = 40;
  plan[0].sets[0].done = true;
  const saved = completedMoves(plan, retained);
  assert.deepEqual(saved.map(move => [move.id, move.sets.map(set => set.load)]), [
    ['dumbbell_goblet_squat', [12]], ['barbell_back_squat', [40]],
  ]);
});

test('repeated replacements never duplicate retained completions or relabel them as another movement', () => {
  const plan = sample(), retained = [];
  replaceMovement(plan, 0, movement('push_up'), retained);
  plan[0].sets[0].reps = 7;
  plan[0].sets[0].done = true;
  replaceMovement(plan, 0, movement('front_plank'), retained);
  replaceMovement(plan, 0, movement('dumbbell_goblet_squat'), retained);
  assert.deepEqual(completedMoves(plan, retained).map(move => [move.id, move.sets.map(set => set.reps)]), [
    ['dumbbell_goblet_squat', [10]], ['push_up', [7]],
  ]);
  assert.equal(retained.length, 2);
  assert.ok(plan[0].sets.every(set => !set.done));
});

test('reselecting the active movement is a no-op, including array identity and retained work', () => {
  const plan = sample(), retained = [], current = plan[0], sets = current.sets;
  assert.equal(replaceMovement(plan, 0, movement(current.id), retained), false);
  assert.equal(plan[0], current);
  assert.equal(plan[0].sets, sets);
  assert.deepEqual(retained, []);
});

test('a fully completed replaced movement keeps every set and gives the replacement one unchecked row', () => {
  const plan = sample(), retained = [];
  plan[0].sets.forEach(set => { set.done = true; });
  replaceMovement(plan, 0, movement('dumbbell_single_arm_row'), retained);
  assert.equal(retained[0].sets.length, 3);
  assert.equal(plan[0].sets.length, 1);
  assert.deepEqual(plan[0].sets[0], { load: null, reps: 10, done: false });
  assert.equal(completedMoves(plan, retained).flatMap(move => move.sets).length, 3);
});

test('replacement distinguishes bodyweight, unavailable external load, bands and timed work', () => {
  for (const [id, kind, timed] of [
    ['bodyweight_squat', 'bodyweight', false], ['pull_up', 'bodyweight', false],
    ['front_plank', 'bodyweight', true], ['bear_crawl', 'bodyweight', true],
    ['dumbbell_farmer_carry', 'external', true], ['machine_leg_press', 'external', false],
    ['band_standing_row', 'notApplicable', false], ['band_lateral_walk', 'notApplicable', false],
    ['treadmill_walk_3mph', 'notApplicable', true], ['child_pose', 'notApplicable', true],
  ]) {
    const plan = sample();
    replaceMovement(plan, 0, movement(id), []);
    assert.equal(plan[0].loadKind, kind, id);
    assert.equal(plan[0].timed, timed, id);
    assert.ok(plan[0].sets.every(set => set.load === null && set.reps === (timed ? 30 : 10)), id);
  }
});

test('kg and lb input produce canonical kg while display rounding does not rewrite saved loads', () => {
  assert.equal(displayLoad(12, 'kg'), 12);
  assert.equal(displayLoad(12, 'lb'), 26.5);
  assert.equal(canonicalLoad('25', 'kg'), 25);
  assert.ok(Math.abs(canonicalLoad('100', 'lb') - 45.359237) < 1e-8);
  for (const kg of [0, 0.125, 12, 37.5, 123.456, 500]) {
    assert.ok(Math.abs(canonicalLoad(String(kg * LB_PER_KG), 'lb') - kg) < 1e-10);
  }
  const saved = completedMoves(sample());
  for (let count = 0; count < 50; count++) {
    displayLoad(saved[0].sets[0].load, 'lb');
    displayLoad(saved[0].sets[0].load, 'kg');
  }
  assert.equal(saved[0].sets[0].load, 12);
});

test('blank unknown load remains distinct from an explicit zero', () => {
  assert.equal(canonicalLoad('', 'kg'), null);
  assert.equal(canonicalLoad('', 'lb'), null);
  assert.equal(displayLoad(null, 'lb'), '');
  assert.equal(canonicalLoad('0', 'kg'), 0);
  assert.equal(canonicalLoad('0', 'lb'), 0);
  assert.equal(displayLoad(0, 'kg'), 0);
});

test('per-dumbbell basis survives conversion and replacement without relabelling it as total load', () => {
  const original = [{ id: 'dumbbell_single_arm_row', load: 8, loadKind: 'external', unit: 'kg / dumbbell', timed: false,
    sets: [{ load: 8, reps: 10, done: false }, { load: 8, reps: 10, done: false }] }];
  const plan = copyPlan(original), retained = [];
  plan[0].sets[0].load = canonicalLoad('22', 'lb');
  plan[0].sets[0].done = true;
  assert.equal(plan[0].unit, 'kg / dumbbell');
  assert.equal(displayLoad(plan[0].sets[0].load, 'lb'), 22);
  replaceMovement(plan, 0, movement('dumbbell_chest_press'), retained);
  const saved = completedMoves(plan, retained);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].id, 'dumbbell_single_arm_row');
  assert.equal(saved[0].unit, 'kg / dumbbell');
  assert.ok(Math.abs(saved[0].sets[0].load - 9.97903214) < 1e-8);
  assert.equal(original[0].sets[0].load, 8);
  assert.equal(original[0].sets[0].done, false);
  assert.equal(plan[0].load, null);
  assert.ok(plan[0].sets.every(set => set.load === null));
  assert.notEqual(plan[0].unit, 'kg / dumbbell', 'a different exercise must not inherit the previous load basis');
});

test('completed-only snapshots exclude unfinished movements and cannot be changed by later draft edits', () => {
  const plan = sample();
  const second = { id: 'push_up', load: null, loadKind: 'bodyweight', unit: 'Bodyweight', timed: false,
    sets: [{ load: null, reps: 10, done: false }] };
  plan.push(second);
  const saved = completedMoves(plan), baseline = structuredClone(saved);
  assert.equal(saved.length, 1);
  assert.equal(saved[0].sets.length, 1);
  plan[0].sets[0].load = 99;
  plan[0].sets[0].done = false;
  second.sets[0].done = true;
  assert.deepEqual(saved, baseline);
  saved[0].sets[0].reps = 1;
  assert.equal(plan[0].sets[0].reps, 10);
});

test('an entirely unfinished workout has no saveable work', () => {
  const plan = sample();
  plan[0].sets.forEach(set => { set.done = false; });
  assert.deepEqual(completedMoves(plan), []);
});

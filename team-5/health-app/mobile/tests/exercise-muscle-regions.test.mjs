import test from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import fs from 'node:fs';
import ts from 'typescript';

const catalog = JSON.parse(fs.readFileSync(new URL('../../data/exercises/catalog.json', import.meta.url), 'utf8'));
const source = fs.readFileSync(new URL('../src/lib/exerciseMuscleRegions.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
const { muscleRegions, muscleRole, muscleRoleLabels } = await import('data:text/javascript;base64,' + Buffer.from(outputText).toString('base64'));

test('every catalog muscle has a drawable region and every exercise can be fully highlighted', () => {
  const mapped = new Set(muscleRegions.map(region => region.muscleId));
  assert.deepEqual([...mapped].sort(), catalog.muscles.map(muscle => muscle.id).sort());
  for (const exercise of catalog.exercises) {
    for (const id of [...exercise.primaryMuscleIds, ...exercise.secondaryMuscleIds]) {
      assert(mapped.has(id), `${exercise.id}: missing ${id}`);
    }
  }
  for (const region of muscleRegions) {
    assert(['front', 'back'].includes(region.view));
    assert(region.paths.length > 0);
    assert(region.paths.every(path => path.startsWith('M') && path.endsWith('Z') && !/NaN|undefined/.test(path)));
  }
});

test('front and back regions distinguish anterior and posterior groups', () => {
  const views = id => muscleRegions.filter(region => region.muscleId === id).map(region => region.view);
  for (const id of ['quadriceps', 'pectorals', 'hip_flexors', 'abdominals', 'biceps', 'serratus_anterior']) assert.deepEqual(views(id), ['front']);
  for (const id of ['hamstrings', 'gluteus_maximus', 'calves', 'rear_deltoids', 'spinal_erectors', 'latissimus_dorsi', 'triceps']) assert.deepEqual(views(id), ['back']);
});

test('primary role wins if a muscle is also listed as supporting', () => {
  assert.equal(muscleRole('quadriceps', ['quadriceps'], ['quadriceps']), 'primary');
  assert.equal(muscleRole('quadriceps', [], ['quadriceps']), 'supporting');
  assert.equal(muscleRole('quadriceps', [], []), 'neutral');
});

test('mobility and cardio labels describe involved areas without implying strengthening', () => {
  for (const mode of ['mobility', 'cardio']) {
    assert.equal(muscleRoleLabels(mode, false).primary, 'Areas involved');
    assert.equal(muscleRoleLabels(mode, true).primary, '主要涉及区域');
  }
  for (const mode of ['strength', 'mixed']) {
    assert.equal(muscleRoleLabels(mode, false).primary, 'Primary muscles');
  }
});

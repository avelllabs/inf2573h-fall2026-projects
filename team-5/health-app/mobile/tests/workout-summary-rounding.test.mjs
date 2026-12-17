import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { catalog, workoutModule } from './helpers/workout-modules.mjs';
const { summarizeWorkout, workoutStrengthEnergyReferences } = await import(workoutModule);
const makeRow = (reference, seconds, id = 'row-1') => {
  const entry = catalog.exercises.find(row => row.energyReferenceIds.includes(reference.id));
  return { id, exerciseId: entry.id, catalogVersion: catalog.catalogVersion, name: entry.nameEn, trainingMode: entry.trainingMode, note: '', activeSeconds: seconds, energyReferenceId: reference.id,
    sets: [{ id: `${id}-set`, kind: 'working', reps: null, weightKg: null, durationSeconds: seconds, restSeconds: 0, completed: true }] };
};

test('live workout summary rounds a positive half tenth exactly instead of losing a tenth in binary arithmetic', () => {
  const reference = catalog.energyReferences.find(row => row.met === 3.8);
  const rows = [makeRow(reference, 25)];
  const before = structuredClone(rows);
  assert.equal(summarizeWorkout(rows, 36, true).kcal, 1);
  assert.deepEqual(rows, before);
  assert.equal(summarizeWorkout(rows, null, true).kcal, null);
  assert.equal(summarizeWorkout(rows, 36, false).kcal, null);
});

test('catalog and workout energy scenarios satisfy the exact hundredths precision contract', () => {
  for (const reference of [...catalog.energyReferences, ...workoutStrengthEnergyReferences]) {
    assert.ok(Number.isFinite(reference.met) && reference.met > 0 && reference.met <= 30);
    assert.ok(Math.abs(reference.met * 100 - Math.round(reference.met * 100)) < 1e-7, reference.id);
  }
});

test('shared kcal and load summaries agree with PostgreSQL numeric rounding for single and combined movements', async () => {
  const db = new PGlite();
  try {
    const refs = catalog.energyReferences;
    const cases = [
      { mass: 36, rows: [makeRow(refs.find(row => row.met === 3.8), 25)] },
      { mass: 70.01, rows: [makeRow(refs[0], 601)] },
      { mass: 99.99, rows: [makeRow(refs[0], 25, 'one'), makeRow(refs[1], 37, 'two'), makeRow(refs[4], 58, 'three')] },
      { mass: 400, rows: [makeRow(refs[7], 14400)] },
    ];
    for (const { mass, rows } of cases) {
      const summary = summarizeWorkout(rows, mass, true);
      const result = await db.query("select round(sum((value->>'met')::numeric * $2::numeric * (value->>'seconds')::numeric / 3600), 1) as kcal from jsonb_array_elements($1::jsonb)", [JSON.stringify(summary.energyReferences), mass]);
      assert.equal(summary.kcal, Number(result.rows[0].kcal));
    }
    const rows = [{ ...cases[0].rows[0], energyReferenceId: null, sets: [
      { id: 'one', kind: 'working', reps: 8, weightKg: 12.55, durationSeconds: null, restSeconds: 0, completed: true },
      { id: 'two', kind: 'working', reps: 99, weightKg: 19.99, durationSeconds: null, restSeconds: 0, completed: true },
      { id: 'warm', kind: 'warmup', reps: 8, weightKg: 12.55, durationSeconds: null, restSeconds: 0, completed: true },
    ] }];
    const result = await db.query("select round(sum((value->>'reps')::numeric * (value->>'weightKg')::numeric), 2) as volume from jsonb_array_elements($1::jsonb) where value->>'kind' = 'working'", [JSON.stringify(rows[0].sets)]);
    assert.equal(summarizeWorkout(rows, 36, true).workingVolumeKg, Number(result.rows[0].volume));
  } finally { await db.close(); }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

const catalog = JSON.parse(fs.readFileSync(new URL('../../data/exercises/catalog.json', import.meta.url), 'utf8'));
const modules = new Map();
function loadModule(name) {
  if (modules.has(name)) return modules.get(name);
  const exports = {}; modules.set(name, exports);
  const source = fs.readFileSync(new URL('../../shared/' + name + '.ts', import.meta.url), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  new Function('require', 'exports', code)(specifier => specifier.endsWith('catalog.json') ? catalog : loadModule(specifier.replace('./', '').replace(/\.ts$/, '')), exports);
  return exports;
}
const { validateLoadMetadata, completedLoadHistory, eligibleWorkingLoad, projectCoachLoadHistory } = loadModule('workout-load');
const { validateWorkoutSet, validateWorkoutExercises } = loadModule('workout');
const owner = '11111111-1111-4111-8111-111111111111';
const other = '22222222-2222-4222-8222-222222222222';
const now = Date.parse('2026-11-24T12:00:00Z');
const metadata = (patch = {}) => ({ basis: 'per_dumbbell', source: 'user', equipmentId: 'dumbbells', equipmentInstance: null, historySessionId: null, guidance: 'Confirmed 4 kg per dumbbell.', ...patch });
const set = (patch = {}) => ({ id: 'actual', kind: 'working', reps: 8, weightKg: 4, durationSeconds: null, restSeconds: 60, completed: true, load: metadata(), ...patch });
const exercise = (sets = [set()], patch = {}) => ({ id: 'curl', exerciseId: 'dumbbell_biceps_curl', catalogVersion: catalog.catalogVersion, name: 'Synthetic curl', trainingMode: 'strength', note: '', activeSeconds: 30, energyReferenceId: null, sets, ...patch });
const session = (patch = {}) => ({ id: other, user_id: owner, finished_at: '2026-11-23T12:00:00Z', exercises: [exercise()], ...patch });

test('metadata preserves explicit zero and legacy null, but rejects false basis/source and extra fields', () => {
  assert.equal(validateWorkoutSet(set({ load: undefined })), true);
  assert.equal(validateWorkoutSet(set({ weightKg: null, load: null })), true);
  assert.equal(validateWorkoutSet(set({ weightKg: 0 })), true);
  assert.equal(validateLoadMetadata(metadata({ basis: 'machine_stack' }), 4), false);
  assert.equal(validateLoadMetadata(metadata({ equipmentId: 'bench' }), 4), false);
  assert.equal(validateLoadMetadata(metadata({ source: 'minimum_setting' }), null), true);
  assert.equal(validateLoadMetadata(metadata({ source: 'minimum_setting' }), 4), false);
  assert.equal(validateLoadMetadata(metadata({ source: 'user' }), null), false);
  assert.equal(validateLoadMetadata({ ...metadata(), invented: true }, 4), false);
  assert.equal(validateWorkoutExercises([exercise([set({ load: metadata({ equipmentId: 'barbell', basis: 'total_external' }) })])]), false);
});

test('history excludes other owners, unfinished, warm-up, timed, legacy and unconfirmed suggestions', () => {
  const sets = [set(), set({ id: 'warmup', kind: 'warmup' }), set({ id: 'unfinished', completed: false }),
    set({ id: 'timed', reps: null, durationSeconds: 30 }), set({ id: 'legacy', load: undefined }),
    set({ id: 'suggested', load: metadata({ source: 'coach_estimate' }) }),
    set({ id: 'applied', load: metadata({ source: 'completed_history', historySessionId: other }) })];
  assert.equal(eligibleWorkingLoad(sets[0]), true);
  assert.equal(eligibleWorkingLoad(sets[6]), false);
  const rows = completedLoadHistory([session({ exercises: [exercise(sets)] }), session({ user_id: other })], { userId: owner, now });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].setId, 'actual'); assert.equal(rows[0].weightKg, 4);
  assert.equal(rows[0].load.source, 'user');
});

test('optional reverse-lunge dumbbells stay explicit in validation and eligible completed history', () => {
  const lunge = exercise([set({ weightKg: 3 })], { exerciseId: 'reverse_lunge' });
  assert.equal(validateWorkoutExercises([lunge]), true);
  const rows = completedLoadHistory([session({ exercises: [lunge] })], { userId: owner, now });
  assert.equal(rows.length, 1); assert.equal(rows[0].weightKg, 3); assert.equal(rows[0].load.basis, 'per_dumbbell');
  lunge.sets[0].load = metadata({ equipmentId: 'barbell', basis: 'total_external' });
  assert.equal(validateWorkoutExercises([lunge]), false);
  assert.equal(completedLoadHistory([session({ exercises: [lunge] })], { userId: owner, now }).length, 0);
  lunge.sets[0].load = null; lunge.sets[0].weightKg = 0;
  assert.equal(validateWorkoutExercises([lunge]), true);
});

test('machine evidence needs explicit physical setup and supported exact catalog version', () => {
  const machine = metadata({ basis: 'machine_stack', equipmentId: 'chest_press_machine', equipmentInstance: 'Gym A station 2' });
  const rows = completedLoadHistory([session({ exercises: [exercise([set({ load: machine })], { exerciseId: 'machine_chest_press' })] })], { userId: owner, now });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].load.equipmentInstance, 'Gym A station 2');
  for (const changed of [exercise([set({ load: { ...machine, equipmentInstance: null } })], { exerciseId: 'machine_chest_press' }),
    exercise([set()], { catalogVersion: 'unknown' }), exercise([set()], { exerciseId: 'bodyweight_squat' })]) {
    assert.equal(completedLoadHistory([session({ exercises: [changed] })], { userId: owner, now }).length, 0);
  }
});

test('history is bounded to recent completed facts and never increases loads', () => {
  const rows = completedLoadHistory([session({ finished_at: '2026-01-01T12:00:00Z' }), session({ finished_at: '2026-11-25T12:00:00Z' }), session()], { userId: owner, now });
  assert.equal(rows.length, 1); assert.equal(rows[0].weightKg, 4);
  const sessions = Array.from({ length: 30 }, (_, i) => session({ id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`, exercises: [exercise(Array.from({ length: 10 }, (_, j) => set({ id: 'set-' + j })))] }));
  assert.equal(completedLoadHistory(sessions, { userId: owner, now }).length, 80);
  assert.equal(completedLoadHistory(sessions, { userId: owner, now, maxSets: 2 }).length, 2);
});

test('Coach projection bounds UTF-8 bytes, whole records and repeated long guidance', () => {
  const rows = Array.from({ length: 80 }, (_, i) => ({ sessionId: other, finishedAt: '2026-11-23T12:00:00Z', exerciseId: 'dumbbell_biceps_curl', catalogVersion: catalog.catalogVersion,
    setId: 'set-' + i, reps: 8, weightKg: 4, load: metadata({ guidance: '界'.repeat(600), equipmentInstance: '界'.repeat(120) }) }));
  const projection = projectCoachLoadHistory(rows);
  assert.ok(projection.length > 0 && projection.length < 80);
  assert.ok(Buffer.byteLength(JSON.stringify(projection), 'utf8') <= 12000);
  assert.equal(projection[0].setId, 'set-0');
  assert.equal(projection.at(-1).setId, 'set-' + (projection.length - 1));
  assert.equal(projection[0].load.guidance, 'User-confirmed completed working set.');
  assert.equal(rows[0].load.guidance.length, 600);
  assert.ok(Buffer.byteLength(JSON.stringify(projectCoachLoadHistory(rows, 1000)), 'utf8') <= 1000);
  assert.deepEqual(projectCoachLoadHistory(rows, 0), []);
});

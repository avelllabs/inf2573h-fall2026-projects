import test from 'node:test';
import assert from 'node:assert/strict';
import { catalog, mobileModule } from './helpers/workout-modules.mjs';
const { routineToEditorDraft, editorDraftToRoutine, routineSetToDraft, routineSetFromDraft, newRoutineSetDraft, exerciseToRoutineDraft, parseRoutineDuration, formatRoutineDuration, moveRoutineRow } = await import(mobileModule('src/lib/routine-editor.ts'));
const set = { id: 'set-1', kind: 'warmup', reps: 8, weightKg: 0, durationSeconds: null, restSeconds: 0, completed: false };
const exercise = { id: 'row-1', exerciseId: 'test-movement', catalogVersion: 'test-edition', name: 'TEST movement', trainingMode: 'strength', note: 'Total external load.', activeSeconds: 0, energyReferenceId: null, sets: [set, { ...set, id: 'set-2', kind: 'working', reps: 6, weightKg: 12.5, restSeconds: 90 }] };
const routine = { id: 'test-routine', user_id: 'test-user', title: 'TEST Routine', note: 'Original notes\n原备注', version: 2, exercises: [exercise], deleted_at: null, created_at: '2026-10-12T00:00:00.000Z', updated_at: '2026-10-12T00:00:00.000Z' };

test('editor round trips references, metadata, warmups, individual rests and explicit zero without mutating a template', () => {
  const draft = routineToEditorDraft(routine);
  assert.deepEqual(editorDraftToRoutine(draft, routine), routine);
  assert.notEqual(draft.exercises[0], routine.exercises[0]);
  assert.notEqual(draft.exercises[0].sets, routine.exercises[0].sets);
  draft.exercises[0].sets[0].weightKg = '';
  const saved = editorDraftToRoutine(draft, routine);
  assert.equal(saved.exercises[0].sets[0].weightKg, null);
  assert.equal(routine.exercises[0].sets[0].weightKg, 0);
  assert.equal(saved.exercises[0].sets[1].restSeconds, 90);
  assert.equal(saved.user_id, routine.user_id);
  assert.equal(saved.version, 2);
});

test('time formatting preserves seconds; minutes input and strict m:ss are bounded, never partial parsed', () => {
  for (const seconds of [1, 30, 59, 60, 61, 899, 14400]) assert.equal(parseRoutineDuration(formatRoutineDuration(seconds)), seconds);
  assert.equal(parseRoutineDuration('15'), 900);
  assert.equal(parseRoutineDuration(' 0:30 '), 30);
  for (const value of ['', '0', '0:00', '240:01', '241', '1:60', '1:5', '-1', '1.5', '1e2', '1:00:00', '1 min', 'Infinity']) assert.throws(() => parseRoutineDuration(value));
  const timed = { ...set, reps: null, weightKg: null, durationSeconds: 91 };
  assert.deepEqual(routineSetFromDraft(routineSetToDraft(timed)), timed);
});

test('new catalog rows have stable supplied IDs and blank targets without invented load or achievements', () => {
  let next = 0;
  const makeId = () => `test-${++next}`;
  for (const mode of ['strength', 'cardio', 'mobility', 'mixed']) {
    const row = exerciseToRoutineDraft({ id: 'test-exercise', nameEn: 'TEST', nameZh: '测试', trainingMode: mode }, 'test-edition', 'zh', makeId);
    assert.equal(row.name, '测试');
    assert.equal(row.exerciseId, 'test-exercise');
    assert.equal(row.catalogVersion, 'test-edition');
    assert.equal(row.activeSeconds, 0);
    assert.equal(row.energyReferenceId, null);
    assert.equal(row.sets[0].weightKg, '');
    assert.equal(row.sets[0].completed, false);
    assert.equal(row.sets[0].restSeconds, '0');
    assert.equal(row.sets[0].tracking, ['cardio', 'mobility'].includes(mode) ? 'duration' : 'reps');
    assert.throws(() => editorDraftToRoutine({ title: 'TEST', note: '', exercises: [row] }, routine));
  }
  assert.equal(next, 8);
});

test('tracking changes save only the chosen format while draft values remain recoverable; malformed saved data is not coerced', () => {
  const draft = { ...routineSetToDraft(set), duration: '0:30' };
  assert.equal(routineSetFromDraft(draft).durationSeconds, null);
  const timed = routineSetFromDraft({ ...draft, tracking: 'duration' });
  assert.equal(timed.reps, null);
  assert.equal(timed.weightKg, null);
  assert.equal(timed.durationSeconds, 30);
  assert.equal(draft.reps, '8');
  assert.equal(routineSetFromDraft({ ...draft, tracking: 'reps' }).weightKg, 0);
  for (const bad of [{ ...set, durationSeconds: 30 }, { ...set, reps: null, durationSeconds: 30 }]) {
    const loaded = routineSetToDraft(bad);
    assert.equal(loaded.tracking, 'conflict');
    assert.throws(() => routineSetFromDraft(loaded));
  }
});

test('invalid reps, load and rest reject unknown or partial numbers instead of silently producing zero', () => {
  const base = routineSetToDraft(set);
  const bad = { reps: ['', '0', '101', '1.5', '-1', '3x'], weightKg: ['-1', '500.01', '1.001', '1e2', '12 kg', '1,5', '.5', '2.'], restSeconds: ['', '-1', '601', '0.5'] };
  for (const [field, values] of Object.entries(bad)) for (const value of values) assert.throws(() => routineSetFromDraft({ ...base, [field]: value }), `${field}: ${value}`);
  const valid = routineSetFromDraft({ ...base, reps: '100', weightKg: '500.00', restSeconds: '600' });
  assert.equal(valid.reps, 100); assert.equal(valid.weightKg, 500); assert.equal(valid.restSeconds, 600);
});

test('reorder and remove preserve full exercise and set identity without altering source arrays', () => {
  const draft = routineToEditorDraft({ ...routine, exercises: [exercise, { ...exercise, id: 'row-2', note: 'Different target.' }] });
  const moved = moveRoutineRow(draft.exercises, 1, -1);
  assert.equal(moved[0].id, 'row-2');
  assert.equal(moved[0].note, 'Different target.');
  assert.equal(draft.exercises[0].id, 'row-1');
  assert.equal(moveRoutineRow(moved, 0, -1), moved);
  const setMove = moveRoutineRow(moved[0].sets, 0, 1);
  assert.equal(setMove[0].kind, 'working');
  assert.equal(setMove[1].kind, 'warmup');
  assert.equal(moved[0].sets[0].kind, 'warmup');
});

test('template boundaries reject actual progress, missing rows and overlong content with exact error location', () => {
  const draft = routineToEditorDraft(routine);
  assert.throws(() => editorDraftToRoutine({ ...draft, title: ' ' }, routine), { code: 'title' });
  assert.throws(() => editorDraftToRoutine({ ...draft, note: 'x'.repeat(2001) }, routine), { code: 'note' });
  assert.throws(() => editorDraftToRoutine({ ...draft, exercises: [] }, routine), { code: 'exercise' });
  assert.throws(() => editorDraftToRoutine({ ...draft, exercises: Array(31).fill(draft.exercises[0]) }, routine), { code: 'exercise' });
  assert.throws(() => editorDraftToRoutine({ ...draft, exercises: [{ ...draft.exercises[0], activeSeconds: 1 }] }, routine), { code: 'template', exerciseIndex: 0 });
  assert.throws(() => editorDraftToRoutine({ ...draft, exercises: [{ ...draft.exercises[0], sets: [] }] }, routine), { code: 'sets', exerciseIndex: 0 });
  assert.throws(() => editorDraftToRoutine({ ...draft, exercises: [{ ...draft.exercises[0], sets: [{ ...draft.exercises[0].sets[0], completed: true }] }] }, routine), { code: 'template', exerciseIndex: 0, setIndex: 0 });
  assert.throws(() => editorDraftToRoutine({ ...draft, exercises: [{ ...draft.exercises[0], sets: Array.from({ length: 21 }, (_, index) => newRoutineSetDraft(`test-${index}`, 'reps')) }] }, routine), { code: 'sets', exerciseIndex: 0 });
});

test('editing targets clears an ineligible energy scenario while retaining a still-eligible choice', () => {
  const entry = catalog.exercises.find(row => row.trainingMode === 'strength' && row.equipmentIds.some(id => catalog.equipment.some(item => item.id === id && ['free_weight', 'cable', 'machine'].includes(item.category))));
  const eligible = { ...routine, exercises: [{ ...exercise, exerciseId: entry.id, catalogVersion: catalog.catalogVersion, trainingMode: entry.trainingMode, energyReferenceId: 'workout_v1_resistance_varied', sets: [{ ...set, reps: 8, weightKg: 12 }] }] };
  const draft = routineToEditorDraft(eligible);
  assert.equal(editorDraftToRoutine(draft, eligible).exercises[0].energyReferenceId, 'workout_v1_resistance_varied');
  draft.exercises[0].sets[0].reps = '6';
  assert.equal(editorDraftToRoutine(draft, eligible).exercises[0].energyReferenceId, null);
  draft.exercises[0].energyReferenceId = 'workout_v1_resistance_vigorous';
  assert.equal(editorDraftToRoutine(draft, eligible).exercises[0].energyReferenceId, 'workout_v1_resistance_vigorous');
  draft.exercises[0].sets[0].weightKg = '0';
  assert.equal(editorDraftToRoutine(draft, eligible).exercises[0].energyReferenceId, null);
  assert.equal(eligible.exercises[0].energyReferenceId, 'workout_v1_resistance_varied');
});

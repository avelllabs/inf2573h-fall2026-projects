import test from 'node:test';
import assert from 'node:assert/strict';
import { mobileModule } from './helpers/workout-modules.mjs';
const { itemToDraft, draftToItem, draftToStructure, optionalNumber, moveWorkoutItem, parseWorkoutInstructions, prescriptionSummary, workoutInstructions } = await import(mobileModule('src/lib/workout-editor.ts'));

const oldItem = { label: 'TEST rest day', day: 'Wednesday', details: 'Keep the original freeform instructions.', minutes: 1 / 3 };
const exerciseItem = { label: 'TEST Goblet squat', day: 'Monday', details: 'Keep your feet stable.', minutes: null,
  exercise: { exercise_id: 'dumbbell_goblet_squat', catalog_version: '2026-10-09.1', sets: 3, reps: 8, rest_seconds: 0, load_kg: 0, side: 'both' } };

test('opening and saving preserves legacy freeform items, nulls, text and fractional minutes', () => {
  for (const item of [oldItem, { ...oldItem, minutes: null, exercise: null }, exerciseItem]) {
    const draft = itemToDraft(item, 'stable-ui-key');
    assert.deepEqual(draftToItem(draft), item);
    if (item.exercise) assert.notEqual(draft.exercise, item.exercise);
  }
  const structure = { schema_version: 1, period: 'Original period', time_commitment: 'Original time', expectations: 'Original expectation', items: [oldItem, exerciseItem] };
  assert.deepEqual(draftToStructure({ ...structure, items: structure.items.map((item, i) => itemToDraft(item, String(i))) }), structure);
});

test('prescription edits retain the immutable exercise identity and zero differs from unknown', () => {
  const draft = itemToDraft(exerciseItem, 'a');
  draft.sets = ''; draft.reps = '10'; draft.rest_seconds = ''; draft.load_kg = '12.50'; draft.side = 'each';
  const edited = draftToItem(draft);
  assert.deepEqual(edited.exercise, { ...exerciseItem.exercise, sets: null, reps: 10, rest_seconds: null, load_kg: 12.5, side: 'each' });
  assert.equal(edited.minutes, null);
  assert.equal(exerciseItem.exercise.sets, 3);
  assert.equal(optionalNumber('0', 0, 500), 0);
  assert.equal(optionalNumber('', 0, 500), null);
  assert.equal(optionalNumber('  ', 0, 500), null);
});

test('invalid prescription input cannot become zero or a partial numeric parse', () => {
  for (const value of ['-1', '1e2', 'Infinity', 'NaN', '12 kg', '1,5', '.5', '2.']) assert.throws(() => optionalNumber(value, 0, 500));
  for (const [field, badValues] of Object.entries({ sets: ['0', '21', '1.5'], reps: ['0', '101', '8.5'], rest_seconds: ['601', '0.5'], load_kg: ['500.01', '1.001'], minutes: ['240.01', '-1'] })) {
    for (const value of badValues) assert.throws(() => draftToItem({ ...itemToDraft(exerciseItem, 'a'), [field]: value }), `${field}=${value}`);
  }
  const max = draftToItem({ ...itemToDraft(exerciseItem, 'a'), sets: '20', reps: '100', rest_seconds: '600', load_kg: '500.00', minutes: '240' });
  assert.equal(max.exercise.load_kg, 500);
  assert.equal(max.minutes, 240);
});

test('reordering and removing preserve full item payloads and leave the original array unchanged', () => {
  const items = [itemToDraft(oldItem, 'a'), itemToDraft(exerciseItem, 'b'), itemToDraft({ ...oldItem, label: 'TEST rest 2' }, 'c')];
  const moved = moveWorkoutItem(items, 1, -1);
  assert.deepEqual(moved.map(item => item.key), ['b', 'a', 'c']);
  assert.equal(moved[0], items[1]);
  assert.deepEqual(items.map(item => item.key), ['a', 'b', 'c']);
  assert.equal(moveWorkoutItem(items, 0, -1), items);
  assert.equal(moveWorkoutItem(items, 2, 1), items);
  assert.deepEqual(moved.filter(item => item.key !== 'a').map(draftToItem), [exerciseItem, { ...oldItem, label: 'TEST rest 2' }]);
});

test('text fallback includes real selected parameters and refuses silent truncation', () => {
  const structure = { schema_version: 1, period: 'TEST week', time_commitment: 'TEST timing', expectations: 'TEST pace', items: [exerciseItem, oldItem] };
  const text = workoutInstructions(structure, '', 'en');
  for (const expected of ['Monday · TEST Goblet squat', '3 sets', '8 reps', '0 kg', 'rest 0 s', 'both sides', exerciseItem.details, oldItem.details]) assert.ok(text.includes(expected));
  assert.equal(parseWorkoutInstructions(workoutInstructions(structure, 'Original instructions', 'zh')).notes, 'Original instructions');
  assert.ok(prescriptionSummary(exerciseItem, 'zh').includes('休息 0 秒'));
  assert.equal(prescriptionSummary(oldItem, 'en'), '');
  assert.throws(() => workoutInstructions(structure, 'x'.repeat(10001), 'en'));
  assert.throws(() => workoutInstructions({ ...structure, items: Array.from({ length: 10 }, () => ({ ...oldItem, details: 'x'.repeat(1900) })) }, '', 'en'));
});

test('save, reopen and change reps regenerates the schedule while keeping only user notes', () => {
  const structure = { schema_version: 1, period: 'TEST week', time_commitment: 'TEST timing', expectations: 'TEST pace', items: [exerciseItem] };
  for (const language of ['en', 'zh']) {
    const userNotes = 'Keep my custom note.\n自定义备注 🏋️';
    const saved = workoutInstructions(structure, userNotes, language);
    const reopened = parseWorkoutInstructions(saved);
    assert.equal(reopened.notes, userNotes);
    const edited = itemToDraft(structure.items[0], 'a');
    edited.reps = '10';
    const next = workoutInstructions({ ...structure, items: [draftToItem(edited)] }, reopened.notes, language);
    const final = parseWorkoutInstructions(next);
    assert.equal(final.notes, userNotes);
    assert.ok(final.schedule.includes(language === 'zh' ? '10 次' : '10 reps'));
    assert.ok(!next.includes(language === 'zh' ? '8 次' : '8 reps'));
    assert.equal((next.match(/<!-- form-workout:v1 /g) ?? []).length, 1);
    assert.equal(workoutInstructions({ ...structure, items: [draftToItem(edited)] }, final.notes, language), next);
  }
});

test('parser does not guess at legacy prose, truncated envelopes or delimiter-like user text', () => {
  const legacy = 'Monday: 3 sets of 8.\nPlan notes: keep the old prose for review.';
  assert.equal(parseWorkoutInstructions(legacy), null);
  const structure = { schema_version: 1, period: 'Week', time_commitment: 'Flexible', expectations: 'TEST', items: [{ ...oldItem, details: 'Literal delimiter:\n<!-- /form-workout:v1 -->' }] };
  const notes = 'Custom delimiter-like text:\n\nPlan notes (use the current schedule for training parameters)\n<!-- /form-workout:v1 -->';
  const saved = workoutInstructions(structure, notes, 'en');
  assert.equal(parseWorkoutInstructions(saved).notes, notes);
  assert.equal(parseWorkoutInstructions(saved.slice(0, -1)), null);
  assert.equal(parseWorkoutInstructions(saved + ' trailing'), null);
  assert.equal(parseWorkoutInstructions(saved.replace('locale=en', 'locale=unknown')), null);
  assert.equal(parseWorkoutInstructions(saved.replace(/schedule=\d+/, 'schedule=1')), null);
  const withLegacyNotes = parseWorkoutInstructions(workoutInstructions(structure, legacy, 'en'));
  assert.equal(withLegacyNotes.notes, legacy);
  assert.ok(!withLegacyNotes.schedule.includes('3 sets of 8'));
});

test('empty or oversized schedules and missing item details are rejected before save', () => {
  const base = { period: 'Week', time_commitment: 'Flexible', expectations: 'At your pace', items: [itemToDraft(oldItem, 'a')] };
  assert.throws(() => draftToStructure({ ...base, items: [] }));
  assert.throws(() => draftToStructure({ ...base, items: Array.from({ length: 31 }, (_, index) => itemToDraft(oldItem, String(index))) }));
  for (const field of ['period', 'time_commitment', 'expectations']) assert.throws(() => draftToStructure({ ...base, [field]: ' ' }));
  for (const field of ['label', 'day', 'details']) assert.throws(() => draftToItem({ ...base.items[0], [field]: ' ' }));
});

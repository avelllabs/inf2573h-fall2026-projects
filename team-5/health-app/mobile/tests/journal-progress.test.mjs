import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import ts from 'typescript';

const source = fs.readFileSync(new URL('../src/lib/journal-progress.ts', import.meta.url), 'utf8');
const output = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const { summarizeJournalProgress, effectiveJournalSchedules } = await import('data:text/javascript;base64,' + Buffer.from(output).toString('base64'));
const exercise = (id, version) => version === 'v1' && ['strength', 'cardio', 'mobility', 'mixed'].includes(id) ? { trainingMode: id } : undefined;
const item = (mode = 'strength', extras = {}) => ({ label: 'Synthetic item', day: 'Monday', details: '', minutes: 20, exercise: { exercise_id: mode, catalog_version: 'v1', sets: 3, reps: 10, load_kg: 20, side: 'both' }, ...extras });
const plan = (items, extras = {}) => ({ id: 'p', version: 1, kind: 'workout', structured_payload: { items }, ...extras });
const mark = (index = 0, extras = {}) => ({ id: `r${index}`, plan_id: 'p', plan_version: 1, item_index: index, status: 'done', local_date: '2026-10-10', updated_at: '2026-10-10T12:00:00Z', ...extras });

test('journal counts only Done, deduplicates item receipts and never treats partial as completion', () => {
  const summary = summarizeJournalProgress([mark(), mark(), mark(1, { status: 'partial' }), mark(2, { status: 'skipped' })], [plan([item(), item(), item()])], exercise);
  assert.equal(summary.doneItems, 1);
  assert.equal(summary.completedDays, 1);
  assert.equal(summary.prescribedVolumeKg, 600);
  assert.equal(summary.partialItems, 1);
  assert.equal(summary.days.get('2026-10-10').skipped, 1);
  const corrected = summarizeJournalProgress([mark(), mark(0, { status: 'partial', updated_at: '2026-10-11T12:00:00Z' })], [plan([item()])], exercise);
  assert.equal(corrected.doneItems, 0);
  assert.equal(corrected.prescribedVolumeKg, 0);
});

test('historical completion resolves only its exact immutable version and catalog release', () => {
  const original = plan([item()]);
  const current = plan([item('strength', { exercise: { ...item().exercise, load_kg: 100 } })], { version: 2 });
  assert.equal(summarizeJournalProgress([mark()], [current, original], exercise).prescribedVolumeKg, 600);
  const absent = summarizeJournalProgress([mark()], [current], exercise);
  assert.equal(absent.doneItems, 1);
  assert.equal(absent.unresolvedItems, 1);
  assert.equal(absent.volumeItems, 0);
  const wrongRelease = summarizeJournalProgress([mark()], [plan([item('strength', { exercise: { ...item().exercise, catalog_version: 'older' } })])], exercise);
  assert.equal(wrongRelease.unclassifiedWorkoutItems, 1);
  assert.equal(wrongRelease.volumeItems, 0);
});

test('cardio minutes remain prescribed time and exclude strength, mixed, mobility and missing values', () => {
  const entries = [item('cardio'), item('strength'), item('mixed'), item('mobility'), item('cardio', { minutes: null }), item('cardio', { minutes: 0 })];
  const summary = summarizeJournalProgress(entries.map((_, index) => mark(index)), [plan(entries)], exercise);
  assert.equal(summary.cardioMinutes, 20);
  assert.equal(summary.cardioItems, 2);
  assert.equal(summary.incompleteCardioItems, 1);
  assert.equal(summary.volumeItems, 1);
});

test('load uses entered kg without assumed bodyweight or unilateral doubling', () => {
  const entries = [item('strength', { exercise: { ...item().exercise, side: 'each' } }), item('strength', { exercise: { ...item().exercise, load_kg: null } }), item('strength', { exercise: { ...item().exercise, load_kg: 0 } })];
  const summary = summarizeJournalProgress(entries.map((_, index) => mark(index)), [plan(entries)], exercise);
  assert.equal(summary.prescribedVolumeKg, 600);
  assert.equal(summary.volumeItems, 2);
  assert.equal(summary.incompleteStrengthItems, 1);
});

test('meal days mean at least one explicitly completed meal, deduplicated by date, not diet quality or all meals', () => {
  const summary = summarizeJournalProgress([mark(), mark(1), mark(2, { local_date: '2026-10-11' }), mark(3, { status: 'partial', local_date: '2026-10-12' })], [plan([item(), item(), item(), item()], { kind: 'meal' })], exercise);
  assert.equal(summary.mealPlanDays, 2);
  assert.equal(summary.completedDays, 2);
  assert.equal(summary.doneItems, 3);
  assert.equal(summary.volumeItems, 0);
});

test('unknown items and invalid prescriptions never fabricate measurements', () => {
  const summary = summarizeJournalProgress([mark(), mark(1), mark(2), mark(50), mark(-1), mark(1.5)], [plan([item('strength', { exercise: null }), item('strength', { exercise: { ...item().exercise, sets: Infinity } }), item('cardio', { minutes: NaN })])], exercise);
  assert.equal(summary.doneItems, 4);
  assert.equal(summary.unresolvedItems, 1);
  assert.equal(summary.unclassifiedWorkoutItems, 1);
  assert.equal(summary.incompleteStrengthItems, 1);
  assert.equal(summary.incompleteCardioItems, 1);
  assert.equal(summary.volumeItems + summary.cardioItems, 0);
});

test('a complete calendar day requires every explicit scheduled identity Done on that same local date', () => {
  const scheduled = [mark(), mark(1), mark(1)].map(({ plan_id, plan_version, item_index, local_date }) => ({ plan_id, plan_version, item_index, local_date }));
  const entries = [plan([item(), item()])];
  assert.equal(summarizeJournalProgress([mark()], entries, exercise, scheduled).scheduleCompletedDays, 0);
  assert.equal(summarizeJournalProgress([mark(), mark(1, { status: 'partial' })], entries, exercise, scheduled).scheduleCompletedDays, 0);
  assert.equal(summarizeJournalProgress([mark(), mark(1, { local_date: '2026-10-11' })], entries, exercise, scheduled).scheduleCompletedDays, 0);
  assert.equal(summarizeJournalProgress([mark(), mark(1, { plan_version: 2 })], entries, exercise, scheduled).scheduleCompletedDays, 0);
  const done = summarizeJournalProgress([mark(), mark(1)], entries, exercise, scheduled);
  assert.equal(done.scheduleCompletedDays, 1);
  assert.equal(done.days.get('2026-10-10').scheduled, 2);
  assert.equal(done.days.get('2026-10-10').scheduledDone, 2);
  assert.equal(summarizeJournalProgress([mark(), mark(1)], entries, exercise).scheduleCompletedDays, 0);
});

test('journal uses strict item dates and exact historical versions, with database dates overriding by identity', () => {
  const current = plan([item('strength', { day: '2026-10-10' }), item('cardio', { day: 'Monday' }), item('cardio', { day: '2026-02-30' })]);
  const historical = plan([item('cardio', { day: '2026-10-09' })], { id: 'archived', version: 3 });
  const rows = [mark(), mark(0, { plan_id: 'archived', plan_version: 3, local_date: '2026-10-09' })];
  const fallback = effectiveJournalSchedules([current, historical], [current], rows, [], '2026-10-11');
  assert.deepEqual(fallback.map(row => row.local_date), ['2026-10-10', '2026-10-09']);
  assert.equal(summarizeJournalProgress(rows, [current, historical], exercise, fallback).scheduleCompletedDays, 2);
  const override = { plan_id: 'p', plan_version: 1, item_index: 0, local_date: '2026-10-11' };
  const scheduled = effectiveJournalSchedules([current], [current], rows, [override, override], '2026-10-11');
  assert.equal(scheduled.length, 1);
  assert.equal(scheduled[0].local_date, '2026-10-11');
  assert.equal(summarizeJournalProgress(rows, [current], exercise, scheduled).scheduleCompletedDays, 0);
});

test('future overrides suppress old fallback dates and absent plans are not guessed to be deleted', () => {
  const current = plan([item('strength', { day: '2026-10-10' })]);
  const rows = [
    { plan_id: 'p', plan_version: 1, item_index: 0, local_date: '2026-10-12' },
    { plan_id: 'unknown-or-archived', plan_version: 1, item_index: 0, local_date: '2026-10-09' },
    { plan_id: 'unknown-or-archived', plan_version: 1, item_index: 1, local_date: '2026-10-12' },
  ];
  const result = effectiveJournalSchedules([current], [current], [], rows, '2026-10-11');
  assert.deepEqual(result, [rows[1]]);
  assert.deepEqual(effectiveJournalSchedules([current], [current], [], rows, 'not-a-date'), []);
});

test('untouched superseded schedules do not duplicate replacements, while any historical participation preserves the whole version for that date', () => {
  const before = plan([item('strength', { day: '2026-10-10' }), item('cardio', { day: '2026-10-10' })]);
  const current = { ...before, version: 2 };
  const olderSchedules = before.structured_payload.items.map((_, index) => ({ plan_id: 'p', plan_version: 1, item_index: index, local_date: '2026-10-10' }));
  const replaced = effectiveJournalSchedules([current], [current], [], olderSchedules, '2026-10-11');
  assert.equal(replaced.length, 2);
  assert.ok(replaced.every(row => row.plan_version === 2));
  for (const status of ['done', 'partial', 'skipped']) {
    const preserved = effectiveJournalSchedules([current, before], [current], [mark(0, { status })], olderSchedules, '2026-10-11');
    assert.equal(preserved.length, 4, status);
    assert.equal(preserved.filter(row => row.plan_version === 1).length, 2, status);
  }
  const unknownCurrent = effectiveJournalSchedules([], [], [], olderSchedules, '2026-10-11');
  assert.equal(unknownCurrent.length, 2);
});

test('whole meal-day completion is separate from participation and requires every known dated meal plus resolved schedule kinds', () => {
  const meal = plan([item(), item()], { kind: 'meal' });
  const schedule = [0, 1].map(index => ({ plan_id: 'p', plan_version: 1, item_index: index, local_date: '2026-10-10' }));
  const oneMeal = summarizeJournalProgress([mark()], [meal], exercise, schedule);
  assert.equal(oneMeal.mealPlanDays, 1);
  assert.equal(oneMeal.completedMealDays, 0);
  assert.equal(oneMeal.scheduledMealDays, 1);
  assert.equal(summarizeJournalProgress([mark(), mark(1)], [meal], exercise, schedule).completedMealDays, 1);
  assert.equal(summarizeJournalProgress([mark(), mark(1, { status: 'partial' })], [meal], exercise, schedule).completedMealDays, 0);
  assert.equal(summarizeJournalProgress([mark(), mark(1, { local_date: '2026-10-11' })], [meal], exercise, schedule).completedMealDays, 0);
  const unknown = { plan_id: 'unknown', plan_version: 1, item_index: 0, local_date: '2026-10-10' };
  assert.equal(summarizeJournalProgress([mark(), mark(1)], [meal], exercise, [...schedule, unknown]).completedMealDays, 0);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function evaluate(path, dependencies = {}) {
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(new URL(path, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInNewContext(code, { module, exports: module.exports, require(name) { assert(name in dependencies, name); return dependencies[name]; } });
  return module.exports;
}
const calendar = evaluate('../src/lib/journal-data.ts');
const rhythm = evaluate('../src/lib/daily-rhythm.ts');
const { workoutDayState, isRestDayItem } = evaluate('../src/lib/workout-day-state.ts', { './daily-rhythm': rhythm, './journal-data': calendar });
const day = '2026-10-22';
const row = (status, index = 0, date = day) => ({
  plan: { id: 'synthetic-plan', version: 3, kind: 'workout' }, index, date, item: { label: 'Synthetic move', minutes: 5 },
  progress: status ? { plan_id: 'synthetic-plan', plan_version: 3, item_index: index, local_date: date, status } : undefined,
});

test('calendar boundaries determine historical execution without UTC timestamp interpretation', () => {
  for (const [date, today, historical] of [
    ['2026-10-22', '2026-10-22', false], ['2026-10-21', '2026-10-22', true],
    ['2026-10-23', '2026-10-22', false], ['2025-12-31', '2026-01-01', true],
    ['2024-02-29', '2024-03-01', true], ['2026-03-08', '2026-03-09', true],
  ]) {
    const result = workoutDayState([row(undefined, 0, date)], date, today);
    assert.equal(result.historical, historical, `${date} / ${today}`);
    assert.equal(result.canStart, !historical);
    assert.equal(result.status, historical ? 'incomplete' : 'planned');
  }
  for (const [date, today] of [['2026-02-30', day], [day, 'invalid'], ['2026-10-2', day]]) {
    assert.equal(workoutDayState([row(undefined, 0, date)], date, today).canStart, false, 'invalid dates fail closed');
  }
});

test('only exact saved completion receipts settle a workout; changed versions and dates remain pending', () => {
  for (const mismatch of [{ plan_id: 'different-plan' }, { plan_version: 2 }, { item_index: 1 }, { local_date: '2026-10-21' }]) {
    const input = row('done'); input.progress = { ...input.progress, ...mismatch };
    const before = JSON.stringify(input);
    const current = workoutDayState([input], day, day);
    assert.equal(current.status, 'planned'); assert.equal(current.canStart, true); assert.equal(current.done, 0);
    const past = workoutDayState([input], day, '2026-10-23');
    assert.equal(past.status, 'incomplete'); assert.equal(past.canStart, false);
    assert.equal(JSON.stringify(input), before);
  }
  const done = workoutDayState([row('done')], day, day);
  assert.equal(done.status, 'completed'); assert.equal(done.done, 1); assert.equal(done.canStart, false);
});

test('partial and skipped remain distinct from completion and historical days never reopen', () => {
  const inputs = [row('done'), row('partial', 1), row('skipped', 2), row(undefined, 3)];
  const current = workoutDayState(inputs, day, day);
  assert.equal(current.status, 'partial'); assert.equal(current.done, 1); assert.equal(current.partial, 1); assert.equal(current.skipped, 1);
  assert.deepEqual(Array.from(current.remaining, item => item.index), [1, 3]);
  assert.equal(current.canStart, true);
  const past = workoutDayState(inputs, day, '2026-10-23');
  assert.equal(past.status, 'partial'); assert.equal(past.canStart, false);
  assert.equal(workoutDayState([row('skipped')], day, day).status, 'skipped');
  assert.equal(workoutDayState([row('skipped')], day, '2026-10-23').status, 'incomplete');
  assert.equal(workoutDayState([row('skipped')], day, day).canStart, false);
});

test('empty, deleted, other-date and meal rows cannot establish workout completion', () => {
  const meal = row('done'); meal.plan.kind = 'meal';
  const deleted = row('done'); deleted.plan.deleted_at = '2026-10-22T10:00:00Z';
  const result = workoutDayState([meal, deleted, row('done', 0, '2026-10-21')], day, day);
  assert.equal(result.status, 'empty'); assert.equal(result.rows.length, 0); assert.equal(result.done, 0); assert.equal(result.canStart, false);
});

test('only an explicit zero-minute Rest day note is rest, and it never becomes a movement or completion', () => {
  const rest = row(); rest.item = { label: ' Rest day ', minutes: 0, exercise: null };
  assert.equal(isRestDayItem(rest.item), true);
  const result = workoutDayState([rest], day, day);
  assert.equal(result.status, 'rest'); assert.equal(result.rows.length, 0); assert.equal(result.restRows.length, 1); assert.equal(result.canStart, false);
  for (const item of [{ label: 'Rest day', minutes: null }, { label: 'Rest day', minutes: 5 }, { label: 'Rest day', minutes: 0, exercise: { exercise_id: 'walk' } }, { label: 'Unknown movement', minutes: 0 }, { label: 'Rest day stretching', minutes: 0 }]) assert.equal(isRestDayItem(item), false);
  const mixed = workoutDayState([rest, row('done', 1)], day, day);
  assert.equal(mixed.status, 'completed'); assert.equal(mixed.rows.length, 1); assert.equal(mixed.done, 1);
});

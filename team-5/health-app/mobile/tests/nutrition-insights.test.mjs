import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const source = fs.readFileSync(new URL('../src/lib/recent-insights.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
const { foodEntriesInRange, summarizeRecentInsights } = await import('data:text/javascript;base64,' + Buffer.from(compiled).toString('base64'));
const now = new Date(2026, 9, 12, 12);
const food = (id, date, patch = {}) => ({ id, local_date: date, deleted_at: null, created_at: '2026-10-12T17:00:00Z', ...patch });

test('food entries use the selected local date, not creation time or UTC date conversion', () => {
  const result = summarizeRecentInsights([], [], { now, foodEntries: [food('a', '2026-10-06'), food('b', '2026-10-08'), food('c', '2026-10-12')] });
  assert.equal(result.mealDays, 3); assert.equal(result.mealCount, 3); assert.equal(result.mealReady, true);
  assert.equal(result.days.find(day => day.date === '2026-10-06').meals, 1);
  assert.equal(result.days.find(day => day.date === '2026-10-12').meals, 1);
});
test('deleted, outside-window, invalid-date and duplicate food records do not inflate counts', () => {
  const rows = [food('a', '2026-10-12'), food('a', '2026-10-12'), food('deleted', '2026-10-12', { deleted_at: '2026-10-12T17:00:00Z' }), food('old', '2026-10-05'), food('future', '2026-10-13'), food('bad', '2026-02-30'), food('', '2026-10-10')];
  const result = summarizeRecentInsights([], [], { now, foodEntries: rows });
  assert.equal(result.mealCount, 1); assert.equal(result.mealDays, 1);
});
test('an identical stable ID across old meal and new food storage counts once on its explicit date', () => {
  const meals = [{ id: 'same', logged_at: new Date(2026, 9, 12, 10).toISOString() }, { id: 'legacy', logged_at: new Date(2026, 9, 12, 11).toISOString() }];
  const result = summarizeRecentInsights(meals, [], { now, foodEntries: [food('same', '2026-10-10'), food('different', '2026-10-12')] });
  assert.equal(result.mealCount, 3); assert.equal(result.days.find(day => day.date === '2026-10-10').meals, 1); assert.equal(result.days.find(day => day.date === '2026-10-12').meals, 2);
});
test('food count does not fabricate nutrition completeness, exercise activity or plan completion', () => {
  const result = summarizeRecentInsights([], [], { now, coverage: 'preview', foodEntries: [food('a', '2026-10-10'), food('b', '2026-10-11'), food('c', '2026-10-12')] });
  assert.equal(result.mealReady, true); assert.equal(result.activityReady, false); assert.equal(result.reportReady, false); assert.equal(result.activityMinutes, 0); assert.equal(result.coverage, 'preview');
  assert.equal('kcal' in result, false); assert.equal('nutritionQuality' in result, false);
});
test('month selection includes exact endpoints and rejects impossible dates while retaining separate records', () => {
  const rows = foodEntriesInRange([food('feb', '2028-02-29'), food('same-name-a', '2028-02-01'), food('same-name-b', '2028-02-01'), food('march', '2028-03-01'), food('invalid', '2028-02-30')], '2028-02-01', '2028-02-29');
  assert.deepEqual(rows.map(row => row.id), ['feb', 'same-name-a', 'same-name-b']);
});
test('existing callers without new food entries retain their prior meal and activity behavior', () => {
  const meals = [{ id: 'legacy', logged_at: new Date(2026, 9, 12, 10).toISOString() }];
  const activities = [{ id: 'activity', logged_at: new Date(2026, 9, 12, 10).toISOString(), minutes: 35 }];
  assert.deepEqual(summarizeRecentInsights(meals, activities, { now }), summarizeRecentInsights(meals, activities, { now, foodEntries: [] }));
});

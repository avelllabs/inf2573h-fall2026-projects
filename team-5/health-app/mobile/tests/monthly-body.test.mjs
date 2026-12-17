import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import ts from 'typescript';

const source = fs.readFileSync(new URL('../src/lib/monthly-body.ts', import.meta.url), 'utf8');
const output = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const { monthBodyRecords, bodyMetricTrend } = await import('data:text/javascript;base64,' + Buffer.from(output).toString('base64'));
const row = (date, extras = {}) => ({ id: date, local_date: date, created_at: `${date}T08:00:00Z`, weight_kg: null, waist_cm: null, bmi: null, deleted_at: null, ...extras });

test('body month review excludes other months, future dates, invalid dates and deleted records', () => {
  const rows = [row('2026-09-30'), row('2026-10-01'), row('2026-10-12'), row('2026-10-13'), row('2026-10-32'), row('2026-10-03', { deleted_at: '2026-10-04T12:00:00Z' }), row('2026-11-01')];
  assert.deepEqual(monthBodyRecords(rows, 2026, 10, '2026-10-12').map(r => r.local_date), ['2026-10-01', '2026-10-12']);
  assert.deepEqual(monthBodyRecords(rows, 2026, 11, '2026-10-12'), []);
  assert.deepEqual(monthBodyRecords(rows, 2026, 0, '2026-10-12'), []);
  assert.deepEqual(monthBodyRecords(rows, 2026, 10, '2026-02-30'), []);
});

test('daily body trend uses the last measured value per metric regardless of input order', () => {
  const rows = [row('2026-10-01', { id: 'early', weight_kg: 70, waist_cm: 80 }), row('2026-10-01', { id: 'later', created_at: '2026-10-01T10:00:00Z', weight_kg: 71 }), row('2026-10-01', { id: 'waist-only', created_at: '2026-10-01T12:00:00Z', waist_cm: 81 }), row('2026-10-12', { weight_kg: 70.5, waist_cm: 80.5 })];
  assert.deepEqual(bodyMetricTrend([...rows].reverse(), 'weight_kg').points, [{ date: '2026-10-01', value: 71 }, { date: '2026-10-12', value: 70.5 }]);
  assert.equal(bodyMetricTrend(rows, 'weight_kg').change, -0.5);
  assert.equal(bodyMetricTrend(rows, 'waist_cm').change, -0.5);
});

test('one measured day cannot become a trend; missing values and BMI are never inferred', () => {
  const rows = [row('2026-10-01', { id: 'a', weight_kg: 70 }), row('2026-10-01', { id: 'b', weight_kg: 70.2 }), row('2026-10-02', { height_cm: 175 })];
  assert.equal(bodyMetricTrend(rows, 'weight_kg').points.length, 1);
  assert.equal(bodyMetricTrend(rows, 'weight_kg').change, null);
  assert.deepEqual(bodyMetricTrend(rows, 'bmi'), { points: [], first: null, last: null, change: null });
  assert.equal(bodyMetricTrend([row('2026-10-01', { bmi: 22.9 }), row('2026-10-12', { bmi: 22.9 })], 'bmi').change, 0);
});

test('body trend keeps month-only comparisons and accepts leap-day measurements', () => {
  const rows = [row('2024-01-31', { weight_kg: 80 }), row('2024-02-01', { weight_kg: 72.33 }), row('2024-02-29', { weight_kg: 72.66 }), row('2024-03-01', { weight_kg: 90 })];
  const trend = bodyMetricTrend(monthBodyRecords(rows, 2024, 2, '2024-03-12'), 'weight_kg');
  assert.equal(trend.change, 0.33);
  assert.equal(trend.points.length, 2);
});

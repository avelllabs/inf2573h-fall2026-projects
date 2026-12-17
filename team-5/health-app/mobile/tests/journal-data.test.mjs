import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import ts from 'typescript';

const source = fs.readFileSync(new URL('../src/lib/journal-data.ts', import.meta.url), 'utf8');
const output = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const { localDate, parseLocalDate, monthCells, summarizePlan } = await import('data:text/javascript;base64,' + Buffer.from(output).toString('base64'));

test('calendar keeps leap days and local dates without date-string UTC shifts', () => {
  assert.equal(parseLocalDate('2028-02-29').getDate(), 29);
  assert.equal(parseLocalDate('2026-02-29'), null);
  assert.equal(parseLocalDate('2026-13-01'), null);
  assert.equal(parseLocalDate('2026-10-9'), null);
  assert.equal(localDate(new Date(2026, 9, 9, 23, 59)), '2026-10-09');
  assert.equal(localDate(new Date(2026, 2, 8, 0, 1)), '2026-03-08');
  assert.equal(localDate(new Date(2026, 10, 1, 23, 59)), '2026-11-01');
  const october = monthCells(2026, 10);
  assert.deepEqual(october.slice(0, 4), [null, null, null, '2026-10-01']);
  assert.equal(october.filter(Boolean).length, 31);
  assert.equal(october.length % 7, 0);
  assert.equal(monthCells(2028, 2).filter(Boolean).at(-1), '2028-02-29');
});

test('current plan progress excludes old versions and unrelated or invalid items; partial is separate', () => {
  const plan = { id: 'p1', version: 3, structured_payload: { items: [{}, {}, {}] } };
  const row = (index, status, overrides = {}) => ({ plan_id: 'p1', plan_version: 3, item_index: index, status, updated_at: '2026-10-09T12:00:00Z', ...overrides });
  const rows = [row(0, 'done'), row(1, 'partial'), row(2, 'done', { plan_version: 2 }), row(2, 'done', { plan_id: 'p2' }), row(3, 'done'), row(-1, 'done'), row(1.5, 'done')];
  const result = summarizePlan(plan, rows);
  assert.deepEqual({ total: result.total, done: result.done, partial: result.partial, skipped: result.skipped, unmarked: result.unmarked, percent: result.percent }, { total: 3, done: 1, partial: 1, skipped: 0, unmarked: 1, percent: 33 });
  // Saved receipts merged with stale reads still represent each item only once.
  const corrected = summarizePlan(plan, [...rows, row(0, 'skipped', { updated_at: '2026-10-10T12:00:00Z' })]);
  assert.equal(corrected.done, 0);
  assert.equal(corrected.skipped, 1);
  assert.equal(corrected.unmarked, 1);
});

test('unstructured manual plans have no invented completion percentage', () => {
  const result = summarizePlan({ id: 'manual', version: 1, structured_payload: null }, [{ plan_id: 'manual', plan_version: 1, item_index: 0, status: 'done' }]);
  assert.equal(result.total, 0);
  assert.equal(result.percent, null);
  assert.equal(result.done, 0);
});

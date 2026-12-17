import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import ts from 'typescript';

const source = fs.readFileSync(new URL('../src/lib/recent-insights.ts', import.meta.url), 'utf8');
const output = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const { summarizeRecentInsights: summarize, recentInsightWindow } = await import('data:text/javascript;base64,' + Buffer.from(output).toString('base64'));
const stamp = (year, month, day, hour = 12, minute = 0) => new Date(year, month - 1, day, hour, minute).toISOString();
const meal = (id, logged_at) => ({ id, name: 'Synthetic meal', kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0, logged_at });
const activity = (id, logged_at, minutes = 15) => ({ id, name: 'Synthetic activity', minutes, logged_at });

test('empty and preview inputs do not imply inactivity or a complete seven-day report', () => {
  const result = summarize([], [], { now: new Date(2026, 9, 11, 18) });
  assert.equal(result.coverage, 'preview');
  assert.equal(result.startDate, '2026-10-05');
  assert.equal(result.endDate, '2026-10-11');
  assert.equal(result.days.length, 7);
  assert.equal(result.mealDays, 0);
  assert.equal(result.activityDays, 0);
  assert.equal(result.reportReady, false);
  assert.equal('calories' in result, false);
  assert.equal('missedDays' in result, false);
});

test('readiness counts distinct local dates in each domain, not the number of entries', () => {
  const now = new Date(2026, 9, 11, 18);
  const meals = [meal('a', stamp(2026, 10, 8)), meal('b', stamp(2026, 10, 8, 13)), meal('c', stamp(2026, 10, 8, 14))];
  const activities = [activity('a', stamp(2026, 10, 5)), activity('b', stamp(2026, 10, 6)), activity('c', stamp(2026, 10, 7))];
  const first = summarize(meals, activities, { now, coverage: 'complete' });
  assert.equal(first.mealCount, 3); assert.equal(first.mealDays, 1);
  assert.equal(first.mealReady, false); assert.equal(first.activityReady, true); assert.equal(first.reportReady, false);
  const ready = summarize([...meals, meal('d', stamp(2026, 10, 9)), meal('e', stamp(2026, 10, 10))], activities, { now, coverage: 'complete' });
  assert.equal(ready.reportReady, true);
  assert.equal(ready.mealDays, 3); assert.equal(ready.activityDays, 3);
  // Food and activity do not have to fall on the same dates.
  assert.equal(ready.days.filter(day => day.meals && day.activities).length, 0);
});

test('the inclusive local start and current instant exclude older and future records', () => {
  const now = new Date(2026, 9, 11, 18);
  const rows = [meal('start', stamp(2026, 10, 5, 0)), meal('before', stamp(2026, 10, 4, 23, 59)), meal('now', now.toISOString()), meal('later-today', stamp(2026, 10, 11, 19)), meal('tomorrow', stamp(2026, 10, 12))];
  const result = summarize(rows, [], { now });
  assert.equal(result.mealCount, 2); assert.equal(result.mealDays, 2);
});

test('a timestamp groups by the device local date instead of its UTC date label', () => {
  const previous = process.env.TZ;
  try {
    process.env.TZ = 'America/Toronto';
    const result = summarize([meal('late', '2026-10-11T03:30:00Z'), meal('morning', '2026-10-11T04:30:00Z')], [], { now: new Date('2026-10-11T18:00:00Z') });
    assert.equal(result.days.find(day => day.date === '2026-10-10').meals, 1);
    assert.equal(result.days.find(day => day.date === '2026-10-11').meals, 1);
  } finally { if (previous === undefined) delete process.env.TZ; else process.env.TZ = previous; }
});

test('local calendar windows span DST and month/year boundaries without fixed-hour arithmetic', () => {
  const previous = process.env.TZ;
  try {
    process.env.TZ = 'America/Toronto';
    const spring = recentInsightWindow(new Date(2026, 2, 8, 18));
    assert.equal(spring.startDate, '2026-03-02');
    assert.equal((spring.endExclusive - spring.start) / 3600000, 167);
    const fall = recentInsightWindow(new Date(2026, 10, 1, 18));
    assert.equal(fall.startDate, '2026-10-26');
    assert.equal((fall.endExclusive - fall.start) / 3600000, 169);
    const newYear = recentInsightWindow(new Date(2027, 0, 3, 18));
    assert.equal(newYear.startDate, '2026-12-28');
    assert.equal(newYear.endDate, '2027-01-03');
  } finally { if (previous === undefined) delete process.env.TZ; else process.env.TZ = previous; }
});

test('duplicate receipts count once per domain and the latest eligible timestamp wins', () => {
  const earlier = stamp(2026, 10, 8), later = stamp(2026, 10, 9);
  const rows = [activity('same', earlier, 5), activity('same', later, 20), activity('same', later, 20)];
  const copy = structuredClone(rows);
  const result = summarize([meal('same', later), meal('same', later)], rows, { now: new Date(2026, 9, 11, 18) });
  assert.equal(result.mealCount, 1); assert.equal(result.activityCount, 1);
  assert.equal(result.activityMinutes, 20); assert.equal(result.activityDays, 1);
  assert.equal(result.days.find(day => day.date === '2026-10-08').activities, 0);
  assert.deepEqual(rows, copy);
});

test('bad timestamps and invalid activity durations cannot unlock reports or inflate minutes', () => {
  const good = stamp(2026, 10, 10);
  const result = summarize([meal('', good), meal('date-only', '2026-10-10'), meal('ambiguous', '2026-10-10T12:00:00'), meal('bad', 'not-a-date')], [activity('negative', good, -1), activity('nan', good, NaN), activity('zero', good, 0), activity('too-long', good, 1441), activity('fraction', good, 0.5), activity('ok', good, 2), activity('ok2', good, 3)], { now: new Date(2026, 9, 11, 18) });
  assert.equal(result.mealCount, 0); assert.equal(result.activityCount, 2);
  assert.equal(result.activityMinutes, 5);
  assert.equal(result.days.find(day => day.date === '2026-10-10').activityMinutes, 5);
  const badCalendar = summarize([meal('rollover', '2026-02-30T10:00:00Z'), meal('24-hour', '2026-03-02T24:00:00Z')], [], { now: new Date(2026, 2, 3, 18) });
  assert.equal(badCalendar.mealCount, 0);
  assert.throws(() => recentInsightWindow(new Date('invalid')), /valid reference/);
});

test('numeric nutrition and plan-like properties do not become health or activity advice inputs', () => {
  const date = stamp(2026, 10, 10);
  const first = summarize([meal('m', date)], [], { now: new Date(2026, 9, 11, 18) });
  const second = summarize([{ ...meal('m', date), kcal: 100000, protein_g: 10000 }], [{ id: 'planned', local_date: '2026-10-10', status: 'done', minutes: 300 }], { now: new Date(2026, 9, 11, 18) });
  assert.deepEqual(first, second);
});

test('the education collection has six distinct bilingual reads with verified primary-source links', async () => {
  const education = fs.readFileSync(new URL('../src/lib/sleep-education.ts', import.meta.url), 'utf8');
  const js = ts.transpileModule(education, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
  const { sleepArticles } = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
  assert.equal(sleepArticles.length, 6);
  assert.equal(new Set(sleepArticles.map(article => article.id)).size, 6);
  assert.equal(new Set(sleepArticles.map(article => article.illustration)).size, 6);
  for (const article of sleepArticles) {
    assert.equal(article.checkedOn, '2026-10-11');
    assert.equal(new URL(article.source.url).protocol, 'https:');
    assert.ok(['www.canada.ca', 'www.nhlbi.nih.gov', 'www.cdc.gov'].includes(new URL(article.source.url).hostname));
    assert.equal(article.paragraphs.length, 2);
    for (const text of [article.title, article.summary, ...article.paragraphs, article.tryThis]) { assert.ok(text.en.trim()); assert.ok(/[\u3400-\u9fff]/.test(text.zh)); }
  }
});

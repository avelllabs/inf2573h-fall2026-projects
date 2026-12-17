import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { Buffer } from 'node:buffer';
import ts from 'typescript';

const moduleUrl = source => 'data:text/javascript;base64,' + Buffer.from(ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
}).outputText).toString('base64');
const journalModule = moduleUrl(fs.readFileSync(new URL('../src/lib/journal-data.ts', import.meta.url), 'utf8'));
const dashboardSource = fs.readFileSync(new URL('../src/lib/plan-dashboard.ts', import.meta.url), 'utf8');
const dashboardModule = moduleUrl(dashboardSource.replace("from './journal-data'", `from '${journalModule}'`));
const { scheduledItems, daySummary, shiftDate, suggestedDates, itemIdentity, planForEditing } = await import(dashboardModule);

const item = (day, title, minutes, extra = {}) => ({ day, title, minutes, ...extra });
const plan = (id, kind, items, extra = {}) => ({
  id, kind, version: 3, title: `${kind} fixture`, deleted_at: null,
  structured_payload: { items }, ...extra,
});
const mark = (planId, index, status, date, extra = {}) => ({
  id: `${planId}-${index}`, plan_id: planId, plan_version: 3, item_index: index,
  status, local_date: date, updated_at: '2026-10-15T12:00:00Z', ...extra,
});
const schedule = (planId, index, date, extra = {}) => ({
  plan_id: planId, plan_version: 3, item_index: index, local_date: date, ...extra,
});

test('a title or recipe edit retains reviewed date overrides in the next version', () => {
  const original = plan('edit-date', 'meal', [item('2026-10-11', 'Lunch', 15)]);
  const edited = planForEditing(original, [schedule('edit-date', 0, '2026-10-12')]);
  assert.equal(edited.structured_payload.items[0].day, '2026-10-12');
  assert.equal(scheduledItems([{ ...edited, version: 4 }], [schedule('edit-date', 0, '2026-10-12')])[0].date, '2026-10-12');
  assert.equal(original.structured_payload.items[0].day, '2026-10-11');
});

test('only complete, real calendar dates are scheduled; labels and timestamps stay unscheduled', () => {
  const invalid = ['Monday', 'Today', 'Day 1', '2026-1-15', '2026-10', '2026-02-29', '2026-04-31', '2026-00-01', '2026-13-01', '2026-10-15T00:00:00Z', ''];
  const workout = plan('strict', 'workout', [item('2028-02-29', 'Leap day', 20), ...invalid.map(day => item(day, day || 'Empty', 15))]);
  const result = scheduledItems([workout], []);
  assert.equal(result[0].date, '2028-02-29');
  assert(result.slice(1).every(row => row.date === null));
  assert.equal(daySummary(result, '2026-10-15').today.length, 0);
  // Whitespace around the authored day is presentational; it is never parsed as a timestamp.
  assert.equal(scheduledItems([plan('trim', 'workout', [item(' 2026-10-15 ', 'Walk', 15)])], [])[0].date, '2026-10-15');
});

test('schedule overrides are isolated by plan, exact version and item index', () => {
  const plans = [plan('a', 'workout', [item('2026-10-14', 'Squat', 20), item('Day 2', 'Walk', 30)]), plan('b', 'meal', [item('2026-10-15', 'Lunch')])];
  const result = scheduledItems(plans, [
    schedule('a', 0, '2026-10-16'), schedule('a', 1, '2026-10-17', { plan_version: 2 }),
    schedule('a', 9, '2026-10-18'), schedule('a', -1, '2026-10-18'), schedule('a', 0.5, '2026-10-18'),
    schedule('b', 0, '2026-10-19'), schedule('missing', 0, '2026-10-20'),
  ]);
  assert.deepEqual(result.map(row => [row.plan.id, row.index, row.date]), [['a', 0, '2026-10-16'], ['a', 1, null], ['b', 0, '2026-10-19']]);
  assert.notEqual(itemIdentity('a', 2, 0), itemIdentity('a', 3, 0));
  assert.notEqual(itemIdentity('a', 3, 0), itemIdentity('b', 3, 0));
  assert.notEqual(itemIdentity('a', 3, 0), itemIdentity('a', 3, 1));
});

test('invalid saved schedule dates are not converted or silently replaced by an authored date', () => {
  const workout = plan('a', 'workout', [item('2026-10-15', 'Walk', 25)]);
  for (const date of ['2026-02-30', '2026-10-15T10:00:00-04:00', '2026-10-1', '']) {
    assert.equal(scheduledItems([workout], [schedule('a', 0, date)])[0].date, null);
  }
});

test('deleted and unstructured plans contribute no scheduled rows or dashboard totals', () => {
  const plans = [
    plan('live', 'workout', [item('2026-10-15', 'Live walk', 15)]),
    plan('deleted', 'workout', [item('2026-10-15', 'Removed walk', 90)], { deleted_at: '2026-10-14T12:00:00Z' }),
    plan('deleted-meal', 'meal', [item('2026-10-15', 'Removed meal')], { deleted_at: '2026-10-14T12:00:00Z' }),
    plan('manual', 'workout', [], { structured_payload: null }),
    plan('empty', 'meal', []),
  ];
  const result = scheduledItems(plans, [schedule('deleted', 0, '2026-10-15')], [mark('deleted', 0, 'done', '2026-10-15')]);
  assert.deepEqual(result.map(row => row.plan.id), ['live']);
  const summary = daySummary(result, '2026-10-15');
  assert.equal(summary.minutes, 15);
  assert.equal(summary.meals.length, 0);
  assert.equal(summary.done, 0);
});

test('daily workout duration uses only that date and preserves unknown duration rather than inventing it', () => {
  const plans = [
    plan('workout', 'workout', [item('2026-10-15', 'Lift', 35), item('2026-10-15', 'Walk', 20), item('2026-10-15', 'Mobility', null), item('2026-10-15', 'Sets only', undefined), item('2026-10-15', 'Rest', 0), item('2026-10-16', 'Tomorrow', 90), item('Day 7', 'Unscheduled', 120)]),
    plan('food', 'meal', [item('2026-10-15', 'Breakfast', 10), item('2026-10-15', 'Dinner', 40), item('2026-10-16', 'Tomorrow lunch', 30)]),
  ];
  const summary = daySummary(scheduledItems(plans, []), '2026-10-15');
  assert.equal(summary.today.length, 7);
  assert.equal(summary.workout.length, 5);
  assert.equal(summary.meals.length, 2);
  assert.equal(summary.minutes, 55);
  assert.equal(summary.unknownMinutes, 2);
  assert.equal(daySummary(scheduledItems(plans, []), '2026-10-17').minutes, 0);
  assert.equal(daySummary(scheduledItems(plans, []), '2026-10-17').unknownMinutes, 0);
});

test('a previous-day completion does not mark today done and partial/skipped remain separate', () => {
  const workout = plan('a', 'workout', [item('2026-10-15', 'A', 10), item('2026-10-15', 'B', 10), item('2026-10-15', 'C', 10), item('2026-10-15', 'D', 10), item('2026-10-15', 'E', 10), item('2026-10-16', 'Future', 10)]);
  const marks = [mark('a', 0, 'done', '2026-10-14'), mark('a', 1, 'done', '2026-10-15'), mark('a', 2, 'partial', '2026-10-15'), mark('a', 3, 'skipped', '2026-10-15'), mark('a', 4, 'done', '2026-10-15', { plan_version: 2 }), mark('a', 5, 'done', '2026-10-16')];
  const result = scheduledItems([workout], [], marks);
  assert.equal(daySummary(result, '2026-10-15').done, 1);
  assert.equal(daySummary(result, '2026-10-14').done, 0);
  assert.equal(daySummary(result, '2026-10-16').done, 1);
  assert.equal(result[4].progress, undefined);
});

test('merged progress corrections select the newest receipt regardless of array order', () => {
  const workout = plan('a', 'workout', [item('2026-10-15', 'A', 20)]);
  const older = mark('a', 0, 'done', '2026-10-15', { updated_at: '2026-10-15T11:00:00Z' });
  const correction = mark('a', 0, 'skipped', '2026-10-15', { updated_at: '2026-10-15T12:00:00Z' });
  for (const rows of [[older, correction], [correction, older]]) {
    const result = scheduledItems([workout], [], rows);
    assert.equal(result[0].progress.status, 'skipped');
    assert.equal(daySummary(result, '2026-10-15').done, 0);
  }
});

test('date suggestions retain explicit dates and group numbered workout days for user review', () => {
  const workout = plan('a', 'workout', [item('Day 1', 'A'), item('Day 1', 'B'), item('Day 3', 'C'), item('第 2 天', 'D'), item('2026-10-20', 'Fixed'), item('Upper body', 'E'), item('Upper body', 'F'), item('Lower body', 'G')]);
  assert.deepEqual(suggestedDates(workout, '2026-10-15'), ['2026-10-15', '2026-10-15', '2026-10-17', '2026-10-16', '2026-10-20', '2026-10-15', '2026-10-15', '2026-10-16']);
  assert.deepEqual(suggestedDates(workout, '2026-02-30'), []);
  assert.deepEqual(suggestedDates(plan('manual', 'workout', [], { structured_payload: null }), '2026-10-15'), []);
});

test('weekday suggestions choose the same or next local weekday in either UI language', () => {
  const workout = plan('a', 'workout', [item('Thursday', 'A'), item('Mon', 'B'), item('周五', 'C'), item('星期日', 'D'), item('SATURDAY', 'E')]);
  assert.deepEqual(suggestedDates(workout, '2026-10-15'), ['2026-10-15', '2026-10-19', '2026-10-16', '2026-10-18', '2026-10-17']);
});

test('meal slot suggestions share a date unless the plan supplies a calendar day or day number', () => {
  const meals = plan('a', 'meal', [item('Breakfast', 'Oats'), item('午餐', 'Tofu'), item('Dinner', 'Rice'), item('Day 2 breakfast', 'Eggs'), item('2026-10-18', 'Soup')]);
  assert.deepEqual(suggestedDates(meals, '2026-10-15'), ['2026-10-15', '2026-10-15', '2026-10-15', '2026-10-16', '2026-10-18']);
});

test('unrecognized labels cannot become inherited weekday properties or invalid suggested dates', () => {
  const labels = ['constructor', '__proto__', 'toString', 'hasOwnProperty'];
  const workout = plan('a', 'workout', labels.map(label => item(label, label)));
  assert.deepEqual(suggestedDates(workout, '2026-10-15'), ['2026-10-15', '2026-10-16', '2026-10-17', '2026-10-18']);
});

test('shifting uses calendar days across month/year boundaries and refuses invalid input', () => {
  assert.equal(shiftDate('2026-12-31', 1), '2027-01-01');
  assert.equal(shiftDate('2028-03-01', -1), '2028-02-29');
  assert.equal(shiftDate('2026-03-01', -1), '2026-02-28');
  assert.equal(shiftDate('2026-10-15', 0), '2026-10-15');
  assert.equal(shiftDate('2026-02-30', 1), '2026-02-30');
});

test('Toronto DST and extreme timezones keep scheduled calendar dates stable', () => {
  const cases = [['2026-03-07', 1, '2026-03-08'], ['2026-03-08', 1, '2026-03-09'], ['2026-03-09', -1, '2026-03-08'], ['2026-10-31', 1, '2026-11-01'], ['2026-11-01', 1, '2026-11-02'], ['2026-11-02', -1, '2026-11-01']];
  const script = `const {shiftDate,scheduledItems,suggestedDates}=await import(${JSON.stringify(dashboardModule)});const cases=${JSON.stringify(cases)};const fixture=${JSON.stringify(plan('tz', 'workout', [item('2026-03-08', 'DST day', 20), item('Day 2', 'After DST', 10)]))};console.log(JSON.stringify({dates:cases.map(([date,days])=>shiftDate(date,days)),scheduled:scheduledItems([fixture],[]).map(row=>row.date),suggested:suggestedDates(fixture,'2026-03-08')}));`;
  for (const timezone of ['America/Toronto', 'America/Los_Angeles', 'Pacific/Kiritimati', 'Pacific/Pago_Pago', 'UTC']) {
    const result = spawnSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8', env: { ...process.env, TZ: timezone } });
    assert.equal(result.status, 0, `${timezone}: ${result.stderr}`);
    const parsed = JSON.parse(result.stdout);
    assert.deepEqual(parsed.dates, cases.map(row => row[2]), timezone);
    assert.deepEqual(parsed.scheduled, ['2026-03-08', null], timezone);
    assert.deepEqual(parsed.suggested, ['2026-03-08', '2026-03-09'], timezone);
  }
});

test('dashboard derivation never mutates plans, schedules, progress or completion state', () => {
  const plans = [plan('a', 'workout', [item('Day 1', 'A', 20)])];
  const schedules = [schedule('a', 0, '2026-10-15')];
  const progress = [mark('a', 0, 'done', '2026-10-15')];
  const before = JSON.stringify({ plans, schedules, progress });
  daySummary(scheduledItems(plans, schedules, progress), '2026-10-15');
  suggestedDates(plans[0], '2026-10-16');
  assert.equal(JSON.stringify({ plans, schedules, progress }), before);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

function evaluate(relative, dependencies = {}) {
  const module = { exports: {} };
  const source = fs.readFileSync(new URL(relative, import.meta.url), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true } }).outputText;
  vm.runInNewContext(code, { module, exports: module.exports, require(name) {
    if (!(name in dependencies)) throw new Error(`Unexpected dependency: ${name}`);
    return dependencies[name];
  } });
  return module.exports;
}
const calendar = evaluate('../src/lib/journal-data.ts');
const dashboard = evaluate('../src/lib/plan-dashboard.ts', { './journal-data': calendar });
const weekly = evaluate('../src/lib/week-planning.ts', { './journal-data': calendar, './plan-dashboard': dashboard });
const plain = value => JSON.parse(JSON.stringify(value));
const fixture = (id, kind, day, minutes) => ({ plan: { id, kind, version: 1, deleted_at: null }, index: 0, date: day, item: { day: day ?? 'Monday', label: `${kind} ${id}`, minutes } });

test('planning weeks start Monday and include seven exact calendar dates across year and leap boundaries', () => {
  const expected = ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03'];
  assert.deepEqual(plain(weekly.planningWeekDates('2027-01-03')), expected);
  assert.deepEqual(plain(weekly.planningWeekDates('2026-12-28')), expected);
  assert(weekly.planningWeekDates('2028-03-01').includes('2028-02-29'));
  for (const invalid of ['Monday', '2026-02-29', '2026-10-1', '2026-10-12T10:00:00Z', '']) assert.deepEqual(plain(weekly.planningWeekDates(invalid)), []);
});

test('weekly counts use dated active training/meal items, not weekday labels, sleep, deleted or adjacent-week items', () => {
  const rows = [fixture('a', 'workout', '2026-10-12', 20), fixture('b', 'workout', '2026-10-12', 15), fixture('c', 'workout', '2026-10-18', 30), fixture('food', 'meal', '2026-10-12', 90), fixture('next', 'workout', '2026-10-19', 100), fixture('old', 'meal', '2026-10-11', 20), fixture('ambiguous', 'workout', null, 100), fixture('sleep', 'sleep', '2026-10-13', 480)];
  const deleted = fixture('deleted', 'workout', '2026-10-14', 50);
  deleted.plan.deleted_at = '2026-10-12T13:00:00Z';
  const result = weekly.summarizePlanningWeek([...rows, deleted], '2026-10-15');
  assert.equal(result.trainingDays, 2);
  assert.equal(result.workoutCount, 3);
  assert.equal(result.mealCount, 1);
  assert.equal(result.knownMinutes, 65);
  assert.equal(result.unknownDurations, 0);
  assert.deepEqual(plain(result.days[0].workouts.map(row => row.plan.id)), ['a', 'b']);
  assert.equal(weekly.summarizePlanningWeek(rows, '2026-10-20').workoutCount, 1);
});

test('unknown and invalid durations remain distinct from explicit zero and known fractional minutes', () => {
  const rows = [null, undefined, -1, Number.NaN, Number.POSITIVE_INFINITY, 0, 12.5].map((minutes, index) => fixture(`time${index}`, 'workout', '2026-10-12', minutes));
  const result = weekly.summarizePlanningWeek(rows, '2026-10-12');
  assert.equal(result.workoutCount, 7);
  assert.equal(result.knownMinutes, 12.5);
  assert.equal(result.unknownDurations, 5);
  assert.equal(result.days[0].unknownDurations, 5);
  const empty = weekly.summarizePlanningWeek([], '2026-10-12');
  assert.equal(empty.knownMinutes, 0);
  assert.equal(empty.unknownDurations, 0);
});

test('weekly planning does not reinterpret completion, mutate records, or create repeated weekly schedules', () => {
  const rows = [fixture('a', 'workout', '2026-10-12', 20)];
  rows[0].progress = { status: 'done', local_date: '2026-10-12' };
  const before = JSON.stringify(rows);
  assert.equal(weekly.summarizePlanningWeek(rows, '2026-10-12').workoutCount, 1);
  assert.equal(weekly.summarizePlanningWeek(rows, '2026-10-19').workoutCount, 0);
  assert.equal(JSON.stringify(rows), before);
});

test('Monday–Sunday planning stays calendar-based through Toronto DST and extreme time zones', () => {
  const moduleUrl = source => 'data:text/javascript;base64,' + Buffer.from(ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText).toString('base64');
  const journalModule = moduleUrl(fs.readFileSync(new URL('../src/lib/journal-data.ts', import.meta.url), 'utf8'));
  const dashboardModule = moduleUrl(fs.readFileSync(new URL('../src/lib/plan-dashboard.ts', import.meta.url), 'utf8').replace("from './journal-data'", `from '${journalModule}'`));
  const weekModule = moduleUrl(fs.readFileSync(new URL('../src/lib/week-planning.ts', import.meta.url), 'utf8').replaceAll("from './journal-data'", `from '${journalModule}'`).replaceAll("from './plan-dashboard'", `from '${dashboardModule}'`));
  const script = `const {planningWeekDates}=await import(${JSON.stringify(weekModule)});console.log(JSON.stringify(['2026-03-08','2026-11-01'].map(planningWeekDates)));`;
  for (const timezone of ['America/Toronto', 'Pacific/Kiritimati', 'Pacific/Pago_Pago', 'UTC']) {
    const result = spawnSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8', env: { ...process.env, TZ: timezone } });
    assert.equal(result.status, 0, `${timezone}: ${result.stderr}`);
    const [spring, fall] = JSON.parse(result.stdout);
    assert.deepEqual(spring, ['2026-03-02', '2026-03-03', '2026-03-04', '2026-03-05', '2026-03-06', '2026-03-07', '2026-03-08']);
    assert.deepEqual(fall, ['2026-10-26', '2026-10-27', '2026-10-28', '2026-10-29', '2026-10-30', '2026-10-31', '2026-11-01']);
  }
});

function renderBoard(props = {}, language = 'en') {
  const buttons = [];
  const block = tag => function Block({ children }) { return React.createElement(tag, null, children); };
  function Pressable({ children, onPress, accessibilityLabel, accessibilityState }) { buttons.push({ label: accessibilityLabel, onPress, state: accessibilityState }); return React.createElement('button', { 'aria-label': accessibilityLabel }, children); }
  const { WeeklyPlanBoard } = evaluate('../src/components/WeeklyPlanBoard.tsx', {
    react: React,
    'react-native': {
      StyleSheet: { create: value => value }, View: block('div'), Text: block('span'),
      Pressable,
    },
    './MotionPressable': { MotionPressable: Pressable },
    './navigation/NavigationSymbol': { NavigationSymbol: block('span') },
    '../lib/plan-dashboard': dashboard,
    '../lib/journal-data': { ...calendar, localDate: () => '2026-10-12' },
    '../lib/week-planning': weekly,
    '../lib/i18n': { useI18n: () => ({ locale: language === 'en' ? 'en-CA' : 'zh-CN', t: (en, zh) => language === 'en' ? en : zh }) },
    '../theme': { useThemeStyles: factory => factory({}, 48) },
    './DailyPlanDashboard': { DailyItemRow: ({ row, onPress, trailing }) => { assert.equal(trailing, undefined); return React.createElement('button', { onClick: onPress }, row.item.label); } },
  });
  const html = renderToStaticMarkup(React.createElement(WeeklyPlanBoard, { items: [], date: '2026-10-12', onDate() {}, onItem() {}, onCreate() {}, ...props }));
  return { html, buttons };
}

test('weekly board navigates by seven days and selects an exact day; creation remains an explicit action', () => {
  const dates = [];
  const kinds = [];
  const { buttons } = renderBoard({ date: '2026-10-15', onDate: date => dates.push(date), onCreate: kind => kinds.push(kind) });
  buttons.find(button => button.label === 'Previous week').onPress();
  buttons.find(button => button.label === 'Next week').onPress();
  buttons.find(button => button.label === 'Return to this week').onPress();
  const days = buttons.filter(button => typeof button.state?.selected === 'boolean');
  assert.equal(days.length, 7);
  assert.equal(days.filter(button => button.state.selected).length, 1);
  days[6].onPress();
  assert.deepEqual(dates, ['2026-10-08', '2026-10-22', '2026-10-12', '2026-10-18']);
  assert.deepEqual(kinds, []);
  buttons.find(button => button.label === 'Add training plan for selected day').onPress();
  buttons.find(button => button.label === 'Add meal plan for selected day').onPress();
  assert.deepEqual(kinds, ['workout', 'meal']);
  assert(!buttons.some(button => /start|complete|log/i.test(button.label ?? '')));
});

test('unavailable weekly data masks stale item names and zero counts instead of claiming an empty loaded week', () => {
  const { html, buttons } = renderBoard({ loading: true, items: [fixture('stale-item', 'workout', '2026-10-12', 20)] });
  assert(html.includes('Loading your weekly schedule'));
  assert(!html.includes('stale-item'));
  assert(!html.includes('Not planned'));
  assert(!html.includes('>0<'));
  assert(!buttons.some(button => /Add.*plan/.test(button.label ?? '')));
});

test('unknown workout duration is not shown as zero planned minutes and both languages render', () => {
  const unknown = [fixture('unknown', 'workout', '2026-10-12', null)];
  const en = renderBoard({ items: unknown }).html;
  assert(en.includes('>—<'));
  assert(en.includes('1 movement durations still to set'));
  const zh = renderBoard({ items: unknown }, 'zh').html;
  assert(zh.includes('本周'));
  assert(zh.includes('还有 1 项运动待设定时长'));
  assert(zh.includes('训练'));
});

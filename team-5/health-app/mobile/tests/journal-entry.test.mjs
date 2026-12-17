import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const TODAY = '2026-10-22';
class Clock extends Date { constructor(...args) { super(...(args.length ? args : [`${TODAY}T12:00:00`])); } }
function evaluate(path, dependencies = {}) {
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(new URL(path, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true } }).outputText;
  vm.runInNewContext(code, { module, exports: module.exports, Date: Clock, require(name) { assert(name in dependencies, name); return dependencies[name]; } });
  return module.exports;
}
const calendar = evaluate('../src/lib/journal-data.ts');
const workoutDays = evaluate('../src/lib/workout-day-state.ts', { './daily-rhythm': evaluate('../src/lib/daily-rhythm.ts'), './journal-data': calendar });
const element = (type, props, ...children) => typeof type === 'function' ? type({ ...props, children }) : ({ type, props: { ...props, children } });
const flatten = value => Array.isArray(value) ? value.flatMap(flatten) : value && typeof value === 'object' ? [value, ...flatten(value.props?.children)] : [];
const text = value => Array.isArray(value) ? value.map(text).join('') : value && typeof value === 'object' ? text(value.props?.children) : value == null || typeof value === 'boolean' ? '' : String(value);
const plain = value => JSON.parse(JSON.stringify(value));

test('Journal route dates preserve civil dates and reject malformed, repeated and future dates', () => {
  for (const value of ['2026-09-30', '2024-02-29', '1900-01-01']) assert.equal(calendar.journalOpeningDate(value), value);
  for (const value of ['2026-02-29', '2026-10-2', '2026-11-01', '1899-12-31', ['2026-09-30'], '', undefined]) assert.equal(calendar.journalOpeningDate(value), TODAY);
  for (const date of ['2026-09-30', '2026-02-30', ['2026-09-30']]) {
    const react = { __esModule: true, default: { createElement: element } };
    const params = { date, section: 'journal' };
    const Me = evaluate('../src/app/(main)/(tabs)/me.tsx', { react, 'expo-router': { useLocalSearchParams: () => params }, '../../../features/Workspace': { __esModule: true, default: 'Workspace' }, '../../../lib/journal-data': calendar }).default;
    const result = Me();
    assert.equal(result.props.initialDate, calendar.journalOpeningDate(date)); assert.equal(result.props.initialSection, 'journal');
    const Journal = evaluate('../src/app/(main)/journal.tsx', { react, 'expo-router': { useLocalSearchParams: () => params, Redirect: 'Redirect' }, '../../lib/journal-data': calendar }).default;
    assert.deepEqual(plain(Journal().props.href), { pathname: '/me', params: { section: 'journal', date: calendar.journalOpeningDate(date) } });
  }
});

function harness({ date = '2026-09-30', plans = [], records = {}, workouts = [], foods = [] } = {}) {
  const cells = []; let cursor = 0; let focus; const reads = [];
  const react = { __esModule: true, default: { createElement: element },
    useState(initial) { const at = cursor++; if (!(at in cells)) cells[at] = typeof initial === 'function' ? initial() : initial; return [cells[at], next => { cells[at] = typeof next === 'function' ? next(cells[at]) : next; }]; },
    useCallback: value => value, useMemo: fn => fn(),
  };
  const { JournalCalendar } = evaluate('../src/components/JournalCalendar.tsx', {
    react, 'react-native': { StyleSheet: { create: value => value }, ActivityIndicator: 'ActivityIndicator', Text: 'Text', View: 'View' },
    './MotionPressable': { MotionPressable: 'Pressable' }, './navigation/NavigationSymbol': { NavigationSymbol: 'NavigationSymbol' },
    'expo-router': { router: { push() { assert.fail('Rendering history must not navigate'); } }, useFocusEffect: callback => { focus = callback; } },
    '../lib/api': { history: async () => [] }, '../lib/nutrition-api': { loadFoodEntriesRange: async () => foods }, '../lib/body-api': { loadBodyRecords: async () => [] },
    '../lib/monthly-body': evaluate('../src/lib/monthly-body.ts'), '../lib/workouts-api': { loadWorkoutHistoryRange: async (from, to) => { reads.push(['workouts', from, to]); return workouts; } },
    '../lib/recent-insights': evaluate('../src/lib/recent-insights.ts'), '../../../shared/exercises': { findExercise: () => null },
    '../lib/i18n': { useI18n: () => ({ t: en => en, locale: 'en-CA' }) }, '../lib/journal-data': calendar, '../lib/workout-day-state': workoutDays,
    '../lib/journal-progress': evaluate('../src/lib/journal-progress.ts'), '../lib/wellness': { loadJournalMonth: async (year, month) => { reads.push(['month', year, month]); return { progress: [], meals: [], activities: [], sleep: [], checkIns: [], ...records }; } },
    './ui': { Button: 'Button', Card: 'Card', Message: 'Message', errorText: error => error.message }, './SleepBoard': { SleepLogForm: 'SleepLogForm' },
    './JournalHighlights': { JournalHighlights: 'JournalHighlights' }, './MonthlyBodyTrends': { MonthlyBodyTrends: 'MonthlyBodyTrends' }, './JournalWorkoutDetails': { JournalWorkoutDetails: 'JournalWorkoutDetails' },
    '../theme': { typography: { display: 'Georgia' }, useAppTheme: () => ({ colors: {}, styles: {} }), useThemeStyles: factory => factory({}, 48) },
  });
  const props = { plans, progress: [], progressReady: true, refreshKey: 0, busy: false, initialDate: date, schedules: [], onSleep: async () => true };
  const render = () => { cursor = 0; return JournalCalendar(props); };
  return { reads, render, load: async () => { render(); focus(); await new Promise(resolve => setImmediate(resolve)); return render(); } };
}

test('a fresh same-day Journal launch resets month selection while ordinary Me focus preserves browsing', async () => {
  const params = { date: TODAY, section: 'journal', launch: 'first-entry' };
  const react = { __esModule: true, default: { createElement: element } };
  const Me = evaluate('../src/app/(main)/(tabs)/me.tsx', { react, 'expo-router': { useLocalSearchParams: () => params }, '../../../features/Workspace': { __esModule: true, default: 'Workspace' }, '../../../lib/journal-data': calendar }).default;
  let key, mounted;
  // Model React's keyed boundary; exercise the real calendar state beneath it.
  const enter = async () => {
    const route = Me();
    if (key !== route.props.key) { key = route.props.key; mounted = harness({ date: route.props.initialDate }); }
    return mounted.load();
  };
  const selectedLabel = tree => flatten(tree).find(node => node.props?.accessibilityState?.selected)?.props.accessibilityLabel;
  let tree = await enter(); assert.match(selectedLabel(tree), /October 22/);
  flatten(tree).find(node => node.props?.accessibilityLabel === 'Previous month').props.onPress();
  tree = await enter(); assert.match(selectedLabel(tree), /September 1/, 'ordinary focus retains the browsed month');
  const previousKey = key;
  params.launch = 'second-entry'; tree = await enter();
  assert.notEqual(key, previousKey); assert.match(selectedLabel(tree), /October 22/, 'explicit same-date navigation restores its requested day');
  assert.deepEqual(mounted.reads[0], ['workouts', '2026-10-01', TODAY]);
});

test('historical day queries its full workout month and shows completed records once', async () => {
  const workout = { id: 'workout-one', activity_id: 'activity-one', title: 'Saved walk', finished_at: '2026-09-30T12:00:00', exercises: [{ sets: [{ completed: true }] }] };
  const app = harness({ records: { activities: [{ id: 'activity-one', name: 'Duplicate activity' }] }, workouts: [workout] });
  const tree = await app.load();
  assert.deepEqual(app.reads, [['workouts', '2026-09-01', '2026-09-30']], 'Journal does not fetch unrelated health records');
  const selected = flatten(tree).filter(node => node.props?.accessibilityState?.selected);
  assert.equal(selected.length, 1); assert.match(selected[0].props.accessibilityLabel, /September 30.*workout recorded/);
  assert(!text(tree).includes('Duplicate activity'));
  const details = flatten(tree).find(node => node.type === 'JournalWorkoutDetails'); assert.equal(details.props.rows.length, 1);
  assert(!flatten(tree).some(node => node.type === 'MonthlyBodyTrends' || node.type === 'JournalHighlights' || node.type === 'SleepLogForm'));
  assert(!text(tree).includes('Monthly overview'));
});

test('plans and rest days never create a completed-workout dot or an invented record', async () => {
  const plan = { id: 'rest', version: 1, kind: 'workout', structured_payload: { items: [{ day: '2026-09-30', label: 'Rest day', minutes: 0, exercise: null }] } };
  const app = harness({ plans: [plan] }); const tree = await app.load();
  assert(text(tree).includes('No workout recorded on this day.'));
  assert(!flatten(tree).some(node => /, workout recorded/.test(node.props?.accessibilityLabel ?? '')));
  assert.equal(flatten(tree).find(node => node.type === 'JournalWorkoutDetails').props.rows.length, 0);
});

test('current month stops at today and cannot navigate into future days', async () => {
  const app = harness({ date: TODAY }); const tree = await app.load();
  assert.deepEqual(app.reads, [['workouts', '2026-10-01', TODAY]]);
  assert.equal(flatten(tree).find(node => node.props?.accessibilityLabel === 'Next month').props.disabled, true);
  assert.equal(flatten(tree).find(node => /October 23/.test(node.props?.accessibilityLabel ?? '')).props.disabled, true);
});
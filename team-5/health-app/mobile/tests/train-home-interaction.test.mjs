import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function evaluate(relative, dependencies = {}) {
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(new URL(relative, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true } }).outputText;
  vm.runInNewContext(code, { module, exports: module.exports, require: name => {
    assert(name in dependencies, `Unexpected dependency: ${name}`); return dependencies[name];
  } });
  return module.exports;
}
const calendar = evaluate('../src/lib/journal-data.ts');
const dashboard = evaluate('../src/lib/plan-dashboard.ts', { './journal-data': calendar });
const week = evaluate('../src/lib/week-planning.ts', { './journal-data': calendar, './plan-dashboard': dashboard });
const exercises = evaluate('../../shared/exercises.ts', { '../data/exercises/catalog.json': JSON.parse(fs.readFileSync(new URL('../../data/exercises/catalog.json', import.meta.url), 'utf8')) });
const types = evaluate('../src/lib/training-types.ts', { '../../../shared/exercises': exercises });
const rhythm = evaluate('../src/lib/daily-rhythm.ts');
const workoutDays = evaluate('../src/lib/workout-day-state.ts', { './daily-rhythm': rhythm, './journal-data': calendar });
const trainingHero = evaluate('../src/lib/training-hero.ts', { '../../../shared/exercises': exercises, './daily-rhythm': rhythm, './journal-data': calendar, './workout-day-state': workoutDays });
const flatten = node => Array.isArray(node) ? node.flatMap(flatten) : node && typeof node === 'object' ? [node, ...flatten(node.props?.children)] : [];
const text = node => Array.isArray(node) ? node.map(text).join('') : node && typeof node === 'object' ? text(node.props?.children) : typeof node === 'string' ? node : '';
const named = (tree, type) => flatten(tree).filter(node => node.type === type);
const one = (tree, type) => { const nodes = named(tree, type); assert.equal(nodes.length, 1, `Expected one ${type}`); return nodes[0].props; };
const element = (type, props, ...children) => ({ type, props: { ...props, children } });
const unexpectedAction = () => assert.fail('Browsing training must not start, complete, save or navigate');

// Stateful TrainHome event harness. Platform hosts and child screens remain boundaries.
function harness(initial = {}) {
  const cells = []; let cursor = 0; let focus; let routineReads = 0;
  const react = { __esModule: true, default: { createElement: element }, useCallback: callback => callback,
    useState(initialValue) { const index = cursor++; if (!(index in cells)) cells[index] = typeof initialValue === 'function' ? initialValue() : initialValue; return [cells[index], next => { cells[index] = typeof next === 'function' ? next(cells[index]) : next; }]; },
  };
  const TrainHome = evaluate('../src/components/TrainHome.tsx', {
    react, 'react-native': { StyleSheet: { create: value => value }, ...Object.fromEntries(['ActivityIndicator', 'Image', 'ScrollView', 'Text', 'View', 'Modal'].map(name => [name, name])) },
    'react-native-svg': { __esModule: true, default: 'Svg', Path: 'Path' },
    './MotionPressable': { MotionPressable: 'Pressable' },
    'expo-router': { router: { push: initial.onNavigate ?? unexpectedAction }, useFocusEffect: callback => { focus = callback; } },
    '../lib/journal-data': calendar, '../lib/week-planning': week, '../lib/training-types': types, '../lib/daily-rhythm': rhythm, '../lib/workout-day-state': workoutDays, '../lib/training-hero': trainingHero,
    '../lib/workouts-api': { loadRoutines: async () => { routineReads++; return []; } }, '../lib/workout-context': { useOptionalWorkout: () => initial.preview ? null : ({ draft: null, begin: unexpectedAction }) },
    '../lib/exercise-favorites-context': { useExerciseFavorites: () => initial.favorites ?? ({ ids: [], ready: true, available: true, error: null }) },
    '../lib/apple-design': { useAppleDesign: () => ({ reducedMotion: true }) },
    '../lib/i18n': { useI18n: () => ({ t: en => en, language: 'en', locale: 'en-CA' }) },
    '../theme': { typography: { display: 'Georgia' }, useAppTheme: () => ({ colors: {}, styles: {} }), useThemeStyles: factory => factory({}, 48) },
    './DailyPlanDashboard': { DailyItemRow: 'DailyItemRow' }, './ExerciseMotionFigure': { ExerciseMotionFigure: 'Figure' },
    './DateRail': { DateRail: 'DateRail' }, './AnimatedTrainingHero': { AnimatedTrainingHero: 'AnimatedTrainingHero' },
    './ExerciseCatalog': { DifficultyDots: 'DifficultyDots', ExerciseCatalog: 'ExerciseCatalog', kcalRangeText: () => '', typeColor: () => '#123456' },
    './ui': { Button: 'Button', Message: 'Message', errorText: error => error.message },
  }).TrainHome;
  let props = { items: [], date: '2026-10-20', todayDate: '2026-10-20', ready: true, busy: false, workoutReady: true, onStart: unexpectedAction, onItem: unexpectedAction, onComplete: unexpectedAction, onAskCoach: unexpectedAction, ...initial };
  const render = changes => { props = { ...props, ...changes }; cursor = 0; return TrainHome(props); };
  const pressText = label => { const button = named(render(), 'Pressable').find(node => text(node) === label); assert(button, label); button.props.onPress(); return render(); };
  const closeLibrary = () => { named(render(), 'Pressable').find(node => node.props.accessibilityLabel === 'Close movement card').props.onPress(); return render(); };
  const pressType = type => {
    const label = types.trainingTypeLabel(type, false);
    const button = named(render(), 'Pressable').find(node => node.props.accessibilityLabel?.startsWith(`${label}:`) && node.props.accessibilityLabel.endsWith('Browse moves'));
    assert(button, label); button.props.onPress(); return render();
  };
  return { render, pressText, pressType, closeLibrary, routineReads: () => routineReads, load: async () => { render(); focus?.(); await new Promise(resolve => setImmediate(resolve)); return render(); } };
}

test('synthetic training preview starts its local callback without account reads or a workout provider', async () => {
  const starts = [];
  const row = { plan: { id: 'synthetic-plan', version: 1, kind: 'workout', title: 'Synthetic training' }, index: 0, date: '2026-10-20', item: { label: 'Synthetic walk', minutes: 10, day: '2026-10-20', details: '' } };
  const app = harness({ preview: true, items: [row], onStart: rows => starts.push(rows) });
  const tree = await app.load();
  assert.equal(app.routineReads(), 0);
  const start = named(tree, 'Button').find(node => node.props.title === 'Start session');
  assert(start); start.props.onPress();
  assert.equal(starts[0][0], row);
});

test('an empty training day offers a reviewable ForMe draft without the removed manual builder', async () => {
  const drafts = [], app = harness({ onAskCoach: draft => drafts.push(draft) });
  const tree = await app.load();
  for (const removed of ['Choose my moves', 'Build a session', 'Manage workout plans', 'Routines']) assert(!text(tree).includes(removed));
  assert.deepEqual(drafts, []);
  const action = named(tree, 'Button').find(node => node.props.title === 'Plan with ForMe');
  assert(action); action.props.onPress();
  assert.deepEqual(drafts, ['Plan a workout for me on 2026-10-20.']);
  assert.equal(app.routineReads(), 0);
});

test('multi-plan hero title, duration, movement count, category and launch all describe the next session', async () => {
  const date = '2026-10-20', version = exercises.exerciseCatalog.catalogVersion;
  const make = (id, title, index, mode, minutes) => ({ plan: { id, title, kind: 'workout', version: 2 }, index, date,
    item: { label: 'Synthetic movement', day: date, minutes, exercise: { exercise_id: exercises.exerciseCatalog.exercises.find(exercise => exercise.trainingMode === mode).id, catalog_version: version } } });
  const cardio = make('walk', 'Morning walk', 0, 'cardio', 12);
  const strength = [make('lift', 'Evening strength', 0, 'strength', 10), make('lift', 'Evening strength', 1, 'strength', 15)];
  const starts = [], app = harness({ preview: true, items: [cardio, ...strength], onStart: rows => starts.push(rows) });
  let tree = await app.load();
  const summary = value => flatten(value).find(node => node.props.testID === 'training-session-summary');
  assert.equal(text(summary(tree)), 'Morning walk12 min planned · 1 movesCardio');
  assert.equal(one(tree, 'AnimatedTrainingHero').mode, 'cardio');
  assert.equal(named(tree, 'DailyItemRow').length, 3, 'the distinct all-day movement list retains both plans');
  assert(text(tree).includes('All movements today'));
  named(tree, 'Button').find(node => node.props.title === 'Start next session').props.onPress();
  assert.equal(starts[0].length, 1); assert.equal(starts[0][0], cardio);

  const completed = { ...cardio, progress: { plan_id: 'walk', plan_version: 2, item_index: 0, local_date: date, status: 'done' } };
  tree = app.render({ items: [completed, ...strength] });
  assert.equal(text(summary(tree)), 'Evening strength25 min planned · 2 movesStrength');
  assert.equal(one(tree, 'AnimatedTrainingHero').mode, 'strength');
  const progress = flatten(tree).find(node => node.props.testID === 'training-day-progress');
  assert.equal(text(progress), 'Day progressPartly completed1 of 3 movements completed');
  assert(!text(summary(tree)).includes('1 of 3'));
  named(tree, 'Button').find(node => node.props.title === 'Start session').props.onPress();
  assert.deepEqual(Array.from(starts[1]), strength);
  assert.equal(named(tree, 'DailyItemRow').length, 3);
});

test('past training shows saved completion and opens the exact Journal date without a start action', async () => {
  const row = { plan: { id: 'past-plan', version: 2, kind: 'workout', title: 'Yesterday training' }, index: 0, date: '2026-10-19', item: { label: 'Walk', minutes: 10 } };
  const mark = { plan_id: row.plan.id, plan_version: 2, item_index: 0, local_date: row.date, status: 'done' };
  const history = [];
  const app = harness({ preview: true, date: row.date, items: [{ ...row, progress: mark }], onHistory: date => history.push(date) });
  let tree = await app.load();
  assert(text(tree).includes('Completed'));
  assert(!named(tree, 'Button').some(node => node.props.title.startsWith('Start')));
  named(tree, 'Button').find(node => node.props.title === 'View day in Journal').props.onPress();
  assert.deepEqual(history, ['2026-10-19']);
  assert.equal(one(tree, 'DailyItemRow').trailing.type, 'Text', 'historical rows display status rather than a completion toggle');
  tree = app.render({ items: [row] });
  assert(text(tree).includes('Incomplete'));
  assert(!named(tree, 'Button').some(node => node.props.title.startsWith('Start')));
  tree = app.render({ items: [{ ...row, progress: { ...mark, status: 'partial' } }] });
  assert(text(tree).includes('Partly completed'));
  tree = app.render({ items: [{ ...row, progress: { ...mark, plan_version: 1 } }] });
  assert(text(tree).includes('Incomplete'), 'completion from an older source version cannot complete the current schedule');
});

test('completed training today cannot restart and a separate active draft stays outside that card', async () => {
  const row = { plan: { id: 'done-plan', version: 1, kind: 'workout', title: 'Completed plan' }, index: 0, date: '2026-10-20', item: { label: 'Walk', minutes: 10 }, progress: { plan_id: 'done-plan', plan_version: 1, item_index: 0, local_date: '2026-10-20', status: 'done' } };
  const app = harness({ preview: true, items: [row], activeWorkout: element('ActiveWorkout', {}, 'Continue another workout') });
  const tree = await app.load();
  assert(text(tree).includes('Completed'));
  assert(!named(tree, 'Button').some(node => node.props.title.startsWith('Start')));
  one(tree, 'ActiveWorkout');
});

test('training never loads or links routines in either sample or account mode', async () => {
  for (const preview of [true, false]) {
    const app = harness({ preview }); const tree = await app.load();
    assert(!text(tree).includes('Routines')); assert(!text(tree).includes('All routines'));
    assert.equal(app.routineReads(), 0);
  }
});
test('training calendar marks only known dates and an unplanned day has no invented rest hero', async () => {
  const row = { plan: { id: 'synthetic', version: 1, kind: 'workout', title: 'Training' }, index: 0, date: '2026-10-21', item: { label: 'Walk', minutes: 10, day: '2026-10-21', details: '' } };
  const app = harness({ preview: true, items: [row], onDate() {} });
  const tree = await app.load();
  assert.equal(one(tree, 'DateRail').dayKinds['2026-10-21'], 'workout');
  assert.equal(one(tree, 'DateRail').dayKinds['2026-10-20'], undefined);
  assert(!text(tree).includes('Rest day'));
  assert.equal(named(tree, 'AnimatedTrainingHero').length, 0);
  assert.equal(one(app.render({ ready: false }), 'DateRail').dayKinds, undefined);
  const empty = app.render({ ready: true, date: '2026-11-02' });
  assert.equal(one(empty, 'DateRail').dayKinds, undefined);
  assert(!text(empty).includes('Rest day'));
});

test('an explicit Rest day note gets a rest calendar mark and background without a Start action', async () => {
  const row = { plan: { id: 'rest-plan', version: 1, kind: 'workout', title: 'Take a rest day' }, index: 0, date: '2026-10-20', item: { label: 'Rest day', minutes: 0, exercise: null } };
  const app = harness({ preview: true, items: [row], onDate() {} });
  const tree = await app.load();
  assert(text(tree).includes('Rest day'));
  assert.equal(one(tree, 'AnimatedTrainingHero').mode, 'rest');
  assert.equal(one(tree, 'DateRail').dayKinds[row.date], 'rest');
  assert.equal(one(tree, 'DateRail').dayKinds['2026-10-21'], undefined, 'a lone rest note does not infer the entire week');
  assert.equal(named(tree, 'DailyItemRow').length, 0);
  assert(!named(tree, 'Button').some(node => node.props.title.startsWith('Start')));
});

test('calendar dots distinguish workout and rest by both color and shape with truthful labels', () => {
  const colors = { accent: '#826247', onAccentContainer: '#30271D', success: '#A5C9B5', ink: '#ffffff', muted: '#bbbbbb' };
  const { DateRail } = evaluate('../src/components/DateRail.tsx', {
    react: { __esModule: true, default: { createElement: element }, useState: value => [value, () => {}] },
    'react-native': { ScrollView: 'ScrollView', Text: 'Text', View: 'View', StyleSheet: { create: value => value } },
    'react-native-svg': { __esModule: true, default: 'Svg', Path: 'Path' }, './MotionPressable': { MotionPressable: 'Pressable' },
    '../lib/journal-data': calendar, '../lib/plan-dashboard': dashboard, '../lib/week-planning': week,
    '../theme': { lightColors: { success: '#3D6F59' }, useAppTheme: () => ({ colors, scheme: 'dark' }), useThemeStyles: factory => factory(colors, 48) },
  });
  const props = { date: '2026-10-20', today: '2026-10-20', onDate() {}, dayKinds: { '2026-10-20': 'rest', '2026-10-21': 'workout' } };
  const nodes = named(DateRail(props), 'Pressable');
  const rest = nodes.find(node => node.props.accessibilityLabel.includes('rest day'));
  const workout = nodes.find(node => node.props.accessibilityLabel.includes('workout day'));
  assert(rest); assert(workout);
  const restDot = named(rest, 'View').at(-1).props.style;
  const workoutDot = named(workout, 'View').at(-1).props.style;
  assert.equal(restDot[1].backgroundColor, '#3D6F59', 'selected rest dot stays readable on the sand selection');
  assert.equal(workoutDot[1].backgroundColor, '#826247');
  assert.equal(restDot[2].width, 8); assert.equal(workoutDot[0].width, 5);
  assert(!named(DateRail({ ...props, ready: false }), 'Pressable').some(node => /rest day|workout day/.test(node.props.accessibilityLabel)));
});

test('Explore movement opens focused cards without duplicate browse or builder controls', async () => {
  const app = harness(); const tree = await app.load();
  assert.equal(named(tree, 'ExerciseCatalog').length, 0);
  for (const removed of ['This week', 'Browse all movements', 'Build a session', 'About these estimates']) assert(!text(tree).includes(removed));
  const opened = app.pressType('strength');
  assert.equal(one(opened, 'Modal').visible, true);
  assert.equal(one(opened, 'ExerciseCatalog').trainingType, 'strength');
  assert.equal(one(opened, 'ExerciseCatalog').embedded, true);
});
test('choosing each training type opens the library with that filter selected', async () => {
  const app = harness(); await app.load();
  for (const type of types.trainingTypes) {
    const tree = app.pressType(type);
    assert.equal(one(tree, 'ExerciseCatalog').trainingType, type);
    const selected = named(tree, 'Pressable').filter(node => node.props.accessibilityState?.selected);
    assert.equal(selected.length, 1);
    assert(selected[0].props.accessibilityLabel.startsWith(`${types.trainingTypeLabel(type, false)}:`));
  }
});

test('closing and selecting the same type reopens its filter instead of clearing it', async () => {
  const app = harness(); await app.load();
  assert.equal(one(app.pressType('strength'), 'ExerciseCatalog').trainingType, 'strength');
  const closed = app.closeLibrary();
  assert.equal(named(closed, 'ExerciseCatalog').length, 0);
  assert.equal(named(closed, 'Pressable').filter(node => node.props.accessibilityState?.selected).length, 0);
  assert.equal(one(app.pressType('strength'), 'ExerciseCatalog').trainingType, 'strength');
});

test('the top favourites entry opens only saved movements; categories leave that filter', async () => {
  const favorites = { ids: ['bodyweight_squat', 'front_plank'], ready: true, available: true, error: null };
  const app = harness({ favorites }); await app.load();
  let tree = app.pressText('Favourite movements2 saved');
  let catalog = one(tree, 'ExerciseCatalog');
  assert.equal(catalog.favoritesOnly, true); assert.equal(catalog.trainingType, null);
  assert.equal(named(tree, 'Pressable').filter(node => node.props.accessibilityState?.selected).length, 1);
  favorites.ids = ['front_plank'];
  assert(text(app.render()).includes('Favourite movements1 saved'), 'count reflects current saved state');
  catalog = one(app.pressType('cardio'), 'ExerciseCatalog');
  assert.equal(catalog.favoritesOnly, false); assert.equal(catalog.trainingType, 'cardio');
});

test('favourites loading and failed reads never present a fabricated saved count', async () => {
  const favorites = { ids: [], ready: false, available: true, error: null };
  const app = harness({ favorites }); let tree = await app.load();
  let entry = named(tree, 'Pressable').find(node => node.props.accessibilityLabel?.startsWith('Favourite movements:'));
  assert.equal(entry.props.disabled, true); assert(text(entry).includes('Loading…')); assert(!text(entry).includes('0 saved'));
  favorites.ready = true; favorites.error = 'load'; tree = app.render();
  entry = named(tree, 'Pressable').find(node => node.props.accessibilityLabel?.startsWith('Favourite movements:'));
  assert.equal(entry.props.disabled, false); assert(text(entry).includes('Unavailable'));
  entry.props.onPress(); assert.equal(one(app.render(), 'ExerciseCatalog').favoritesOnly, true, 'load failure remains reachable for the catalog retry action');
});

function catalogHarness(initial = {}, favoriteState = {}) {
  const cells = []; let cursor = 0; let props = { busy: false, ...initial };
  const favorites = { ids: [], ready: true, available: true, busy: false, preview: true, error: null, retry() {},
    toggle: async id => { favorites.ids = favorites.ids.includes(id) ? favorites.ids.filter(value => value !== id) : [...favorites.ids, id]; }, ...favoriteState };
  const react = { __esModule: true, default: { createElement: element }, useMemo: callback => callback(),
    useState(value) { const index = cursor++; if (!(index in cells)) cells[index] = value; return [cells[index], next => { cells[index] = typeof next === 'function' ? next(cells[index]) : next; }]; } };
  const { ExerciseCatalog } = evaluate('../src/components/ExerciseCatalog.tsx', {
    react, 'react-native': { StyleSheet: { create: value => value }, Text: 'Text', View: 'View', ScrollView: 'ScrollView' },
    'react-native-svg': { __esModule: true, default: 'Svg', Path: 'Path' }, './MotionPressable': { MotionPressable: 'Pressable' },
    '../../../shared/exercises': exercises, '../lib/training-types': types,
    '../lib/apple-design': { useAppleDesign: () => ({ reducedMotion: true }) },
    '../lib/i18n': { useI18n: () => ({ t: en => en, language: 'en' }) },
    '../theme': { useAppTheme: () => ({ colors: {}, styles: {} }), useThemeStyles: factory => factory({}, 48) },
    './ui': { Field: 'Field', Button: 'Button' }, './ExerciseMotionPlayer': { ExerciseMotionPlayer: 'ExerciseMotionPlayer' },
    './ExerciseMuscleMap': { ExerciseMuscleMap: 'ExerciseMuscleMap' }, './ExerciseThumbnail': { ExerciseThumbnail: 'ExerciseThumbnail' },
    '../lib/exercise-favorites-context': { useExerciseFavorites: () => favorites },
  });
  const render = changes => { props = { ...props, ...changes }; cursor = 0; return ExerciseCatalog(props); };
  return { render, favorites };
}

test('embedded favourites filter real catalog results, support search and update after unliking', async () => {
  const app = catalogHarness({ embedded: true, favoritesOnly: true }, { ids: ['bodyweight_squat', 'front_plank'] });
  let tree = app.render();
  assert.deepEqual(named(tree, 'ExerciseThumbnail').map(node => node.props.exerciseId).sort(), ['bodyweight_squat', 'front_plank']);
  assert(!text(tree).includes('Movement library'));
  assert.equal(flatten(tree).filter(node => node.props?.text).length, 0, 'the parent already supplies view and category controls');
  one(tree, 'Field').onChangeText('squat'); tree = app.render();
  assert.equal(one(tree, 'ExerciseThumbnail').exerciseId, 'bodyweight_squat');
  const remove = named(tree, 'Pressable').find(node => node.props.accessibilityLabel?.startsWith('Remove'));
  remove.props.onPress(); tree = app.render();
  assert.equal(named(tree, 'ExerciseThumbnail').length, 0);
  assert(text(tree).includes('No movements match'));
  one(tree, 'Field').onChangeText(''); tree = app.render();
  assert.equal(one(tree, 'ExerciseThumbnail').exerciseId, 'front_plank');
});

test('favourites failures expose retry without an empty collection claim; successful empty views give guidance', () => {
  let retries = 0;
  const app = catalogHarness({ embedded: true, favoritesOnly: true }, { error: 'load', retry: () => { retries++; } });
  let tree = app.render();
  assert(text(tree).includes('Favorites could not be loaded'));
  assert(!text(tree).includes('0 movements')); assert(!text(tree).includes('Tap a heart'));
  named(tree, 'Button').find(node => node.props.title === 'Retry favorites').props.onPress(); assert.equal(retries, 1);
  app.favorites.error = null; tree = app.render(); assert(text(tree).includes('Tap a heart'));
  app.favorites.ready = false; tree = app.render();
  assert(text(tree).includes('Loading favorites')); assert(!text(tree).includes('0 movements'));
});

test('standalone plan pickers retain their heading, categories and explicit add contract', () => {
  const added = [], app = catalogHarness({ onAdd: exercise => added.push(exercise.id), onClose() {} });
  let tree = app.render();
  assert(text(tree).includes('Movement library'));
  assert(flatten(tree).some(node => node.props?.text === 'All movements'));
  assert(flatten(tree).some(node => node.props?.text === 'Strength'));
  const movement = named(tree, 'Pressable').find(node => named(node, 'ExerciseThumbnail').length === 1);
  const id = one(movement, 'ExerciseThumbnail').exerciseId;
  movement.props.onPress(); tree = app.render(); assert.deepEqual(added, []);
  named(tree, 'Button').find(node => node.props.title === 'Add to my plan').props.onPress();
  assert.deepEqual(added, [id]);
});

test('an active workout stays visible and actionable while today’s plans reload', async () => {
  let continued = 0;
  const activeWorkout = element('ActiveWorkout', { onPress: () => { continued++; } }, 'Continue synthetic workout');
  const row = { plan: { id: 'synthetic-plan', version: 1, kind: 'workout', title: 'Synthetic training' }, index: 0, date: '2026-10-20', item: { label: 'Synthetic walk', minutes: 10, day: '2026-10-20', details: '' } };
  const app = harness({ activeWorkout, items: [row] });
  const ready = await app.load(); one(ready, 'ActiveWorkout'); one(ready, 'DailyItemRow');
  const loading = app.render({ ready: false });
  assert(text(loading).includes('Loading today’s training…'));
  assert.equal(named(loading, 'DailyItemRow').length, 0, 'stale planned items are hidden while refreshing');
  one(loading, 'ActiveWorkout').onPress();
  assert.equal(continued, 1);
  one(app.render({ ready: true }), 'ActiveWorkout');
});

test('movement selection opens a draft and closes its card without sending or saving', async () => {
  const drafts = [], app = harness({ onAskCoach: draft => drafts.push(draft) });
  await app.load(); const tree = app.pressType('mobility');
  assert.deepEqual(drafts, []);
  one(tree, 'ExerciseCatalog').onAdd({ nameEn: 'Synthetic stretch', nameZh: '测试拉伸' });
  assert.equal(drafts[0], 'Add Synthetic stretch to my training this week.');
  assert.equal(named(app.render(), 'ExerciseCatalog').length, 0);
});

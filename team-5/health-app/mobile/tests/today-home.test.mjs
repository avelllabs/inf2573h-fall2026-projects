import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function evaluate(relative, dependencies = {}) {
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(new URL(relative, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true } }).outputText;
  vm.runInNewContext(code, { module, exports: module.exports, require(name) {
    if (!(name in dependencies)) throw new Error(`Unexpected dependency: ${name}`);
    return dependencies[name];
  } });
  return module.exports;
}
let detailsExpanded=true;
const React = { createElement: (type, props, ...children) => ({ type, props: { ...props, children } }), useState: () => [detailsExpanded, value => {detailsExpanded=value;}], useId: () => ':test:' };
const theme = { typography: { display: 'Georgia' }, useAppTheme: () => ({ colors: {}, styles: {}, scheme: 'light' }) };
const slots = evaluate('../src/lib/meal-slots.ts');
const rhythm = evaluate('../src/lib/daily-rhythm.ts');
const calendar = evaluate('../src/lib/journal-data.ts');
const workoutDays = evaluate('../src/lib/workout-day-state.ts', { './daily-rhythm': rhythm, './journal-data': calendar });
const exercises = evaluate('../../shared/exercises.ts', { '../data/exercises/catalog.json': JSON.parse(fs.readFileSync(new URL('../../data/exercises/catalog.json', import.meta.url), 'utf8')) });
const trainingHero = evaluate('../src/lib/training-hero.ts', { '../../../shared/exercises': exercises, './daily-rhythm': rhythm, './journal-data': calendar, './workout-day-state': workoutDays });
const milestones = evaluate('../src/lib/today-milestones.ts', { './daily-rhythm': rhythm, './meal-slots': slots });
const { TodayHome } = evaluate('../src/components/TodayHome.tsx', {
  react: React, 'react-native': { Image: 'Image', ScrollView: 'ScrollView', Text: 'Text', View: 'View' },
  './TodayDeck': { TodayDeck: 'TodayDeck' }, './MotionPressable': { MotionPressable: 'Pressable' },
  './PlanMediaCard': { PlanMediaCard: 'PlanMediaCard' }, './PlanFoodImage': { PlanFoodImage: 'PlanFoodImage' },
  './AnimatedTrainingHero': {AnimatedTrainingHero:'AnimatedTrainingHero'},
  './navigation/NavigationSymbol': { NavigationSymbol: 'NavigationSymbol' }, '../theme': theme,
  '../lib/meal-slots': slots, '../lib/daily-rhythm': rhythm, '../lib/journal-data': calendar, '../lib/workout-day-state': workoutDays, '../lib/today-milestones': milestones, '../lib/training-hero': trainingHero,
});
function flatten(node) {
  if (Array.isArray(node)) return node.flatMap(flatten);
  if (!node || typeof node !== 'object') return [];
  return [node, ...flatten(node.props?.children)];
}
function content(node) {
  if (Array.isArray(node)) return node.map(content).join('');
  if (node == null || node === false) return '';
  return typeof node === 'object' ? content(node.props?.children) : String(node);
}
const day = '2026-10-21';
function row(kind, label, index = 0, extra = {}) {
  return { plan: { id: kind, version: 2, kind, title: `Sample ${kind}`, deleted_at: null }, index, date: day,
    item: { label, day, details: kind === 'meal' ? 'Lunch · Planned' : '', minutes: null }, ...extra };
}
function marked(input, status, overrides = {}) {
  return { ...input, progress: { plan_id: input.plan.id, plan_version: input.plan.version, item_index: input.index, local_date: day, status, ...overrides } };
}
function render(items, extra = {}) {
  detailsExpanded=extra.detailsExpanded??true;
  const calls = { start: [], item: [], complete: [] };
  const props = { items, date: day, todayDate: day, ready: true, busy: false, workoutReady: true,
    onStart: rows => calls.start.push(rows), onItem: item => calls.item.push(item), onComplete: item => calls.complete.push(item), ...extra };
  const tree = TodayHome(props);
  return { props, tree, nodes: flatten(tree), calls, hero: flatten(tree).find(node => node.type === 'PlanMediaCard')?.props };
}

test('Today preserves the existing loading, empty and recoverable-error deck even when stale rows exist', () => {
  for (const [items, flags] of [[[], {}], [[row('workout', 'Squat')], { ready: false }], [[row('meal', 'Lunch')], { loadFailed: true }]]) {
    const retry = () => {};
    const screen = render(items, { ...flags, onRetry: retry });
    const deck = screen.nodes.find(node => node.type === 'TodayDeck');
    assert(deck);
    assert.equal(deck.props.onRetry, retry);
    assert.equal(deck.props.embedded, true, 'the enclosing Today title owns the fallback heading');
    assert.equal(screen.hero, undefined);
  }
});

test('next meal omits done and skipped; snack and unslotted meals remain in the daily path', () => {
  const done = marked(row('meal', 'Lunch', 0), 'done');
  const skipped = marked(row('meal', 'Skipped lunch', 1), 'skipped');
  const snack = row('meal', 'Fruit', 2); snack.item.details = 'Snack · Planned';
  const other = row('meal', 'Unslotted bowl', 3); other.item.details = '';
  const screen = render([done, skipped, snack, other]);
  assert.equal(screen.nodes.find(node => node.type === 'PlanFoodImage').props.name, 'Fruit');
  for (const label of ['Lunch 1, complete', 'Lunch 2, skipped', 'Snack, planned', 'Meal, planned']) assert(screen.nodes.some(node => node.props.accessibilityLabel?.startsWith(label)), label);
  assert.deepEqual(screen.calls, { start: [], item: [], complete: [] }, 'rendering does not save or start anything');
  assert(!render([done, skipped]).nodes.some(node => node.type === 'PlanFoodImage'));
});

test('Today offers a direct eaten action for the next meal and blocks it during saving', () => {
  const meal=row('meal','Rice bowl');const screen=render([meal]);
  screen.nodes.find(node=>node.props.accessibilityLabel==='Mark Rice bowl eaten').props.onPress();
  assert.deepEqual(screen.calls.complete,[meal]);assert.equal(screen.calls.item.length,0);
  const busy=render([meal],{busy:true});const action=busy.nodes.find(node=>node.props.accessibilityLabel==='Mark Rice bowl eaten');
  assert.equal(action.props.disabled,true);action.props.onPress();assert.equal(busy.calls.complete.length,0);
});

test('Today creates one milestone for each meal and distinct session, excluding other dates and deleted plans', () => {
  const first = row('workout', 'Squat');
  const secondMove = row('workout', 'Row', 1);
  const secondSession = row('workout', 'Walk', 0, { plan: { ...first.plan, id: 'evening' } });
  const lunch = row('meal', 'Rice bowl');
  const secondLunch = row('meal', 'Side dish', 1);
  const otherDate = { ...row('meal', 'Tomorrow', 2), date: '2026-10-22' };
  const deleted = row('meal', 'Deleted', 3, { plan: { ...lunch.plan, deleted_at: '2026-10-20' } });
  const items = [first, secondMove, secondSession, lunch, secondLunch, otherDate, deleted];
  const nodes = milestones.todayMilestones(items, day);
  assert.deepEqual(Array.from(nodes, node => node.label), ['Lunch 1', 'Lunch 2', 'Workout 1', 'Workout 2']);
  assert.equal(nodes[2].rows.length, 2);
  const screen = render(items, { checkIn: { type: 'CheckIn', props: {} }, onSmallerStep() { assert.fail('removed action'); } });
  assert(content(screen.tree).includes('0 of 4 complete'));
  assert(!content(screen.tree).includes('lighter day'));
  assert(screen.nodes.findIndex(node => node.type === 'CheckIn') < screen.nodes.findIndex(node => node.type === 'PlanMediaCard'));
  assert.equal(milestones.todayMilestones([], day).length, 0);
});

test('compact Today leaves detailed completion behind a working disclosure and accepts actual reward content',()=>{
 const screen=render([row('workout','Squat')],{detailsExpanded:false,milestone:{type:'ActualMilestone',props:{}}});
 assert(!content(screen.tree).includes('0 of 1 complete'));
 assert(screen.nodes.some(node=>node.type==='ActualMilestone'));
 assert.equal(screen.hero.interactiveMedia,true);
 const disclosure=screen.nodes.find(node=>node.props.accessibilityState?.expanded===false);
 disclosure.props.onPress();
 assert(content(TodayHome(screen.props)).includes('0 of 1 complete'));
 assert.equal(screen.calls.start.length,0);
});

test('a workout milestone is partial until every source movement is done, and opens its remaining move', () => {
  const first = marked(row('workout', 'Squat'), 'done');
  const second = row('workout', 'Row', 1);
  const screen = render([first, second]);
  screen.nodes.find(node => node.props.accessibilityLabel === 'Workout, partly complete. View details').props.onPress();
  assert.equal(screen.calls.item[0], second);
  assert(content(screen.tree).includes('0 of 1 complete'));
});

test('completion is bound to exact plan, version, item index and local date', () => {
  const lunch = row('meal', 'Lunch');
  for (const mismatch of [{ plan_id: 'other' }, { plan_version: 1 }, { item_index: 8 }, { local_date: '2026-10-20' }]) {
    const screen = render([marked(lunch, 'done', mismatch)]);
    assert(screen.nodes.some(node => node.props.accessibilityLabel === 'Lunch, planned. View details'));
    assert(content(screen.tree).includes('0 of 1 complete'));
  }
  const screen = render([marked(lunch, 'done')]);
  assert(content(screen.tree).includes('1 of 1 complete'));
  screen.nodes.find(node => node.props.accessibilityLabel === 'Lunch, complete. View details').props.onPress();
  assert.equal(screen.calls.item.length, 1);
  assert.equal(screen.calls.complete.length, 0, 'viewing a group does not log a second completion');
});

test('the workout hero preserves unknown duration and describes only the next session it will start', () => {
  const unknown = row('workout', 'Squat');
  assert.equal(render([unknown]).hero.subtitle, 'Movement · Time not set · 1 movement');
  const timed = row('workout', 'Row', 1); timed.item.minutes = 5;
  assert.equal(render([unknown, timed]).hero.subtitle, 'Movement · 5+ min · 2 movements');
  const otherPlan = row('workout', 'Bridge', 0, { plan: { ...unknown.plan, id: 'another', title: 'Another plan' } });
  const next = render([unknown, otherPlan]);
  assert.equal(next.hero.title, unknown.plan.title);
  assert.equal(next.hero.subtitle, 'Movement · Time not set · 1 movement');
  assert.equal(next.hero.actionLabel, 'Start next session');
});

test('Today hero starts only the displayed catalog session, then advances to the next plan after completion', () => {
  const make = (id, title, index, mode, minutes) => {
    const input = row('workout', 'Synthetic movement', index, { plan: { id, title, version: 2, kind: 'workout' } });
    input.item.minutes = minutes;
    input.item.exercise = { exercise_id: exercises.exerciseCatalog.exercises.find(exercise => exercise.trainingMode === mode).id, catalog_version: exercises.exerciseCatalog.catalogVersion };
    return input;
  };
  const cardio = make('walk', 'Morning walk', 0, 'cardio', 12);
  const strength = [make('lift', 'Evening strength', 0, 'strength', 10), make('lift', 'Evening strength', 1, 'strength', 15)];
  const first = render([cardio, ...strength]);
  assert.equal(first.hero.title, 'Morning walk');
  assert.equal(first.hero.subtitle, 'Cardio · 12 min · 1 movement');
  assert.equal(first.hero.media.props.mode, 'cardio');
  first.hero.onPress();
  assert.equal(first.calls.start[0].length, 1); assert.equal(first.calls.start[0][0], cardio);

  const next = render([marked(cardio, 'done'), ...strength]);
  assert.equal(next.hero.title, 'Evening strength');
  assert.equal(next.hero.subtitle, 'Strength · Day: Partly completed · 25 min · 2 movements');
  assert.equal(next.hero.media.props.mode, 'strength');
  next.hero.onPress();
  assert.deepEqual(Array.from(next.calls.start[0]), strength);
  assert.equal(next.calls.complete.length, 0, 'choosing a session never marks it complete');
});

test('workout entry respects busy/readiness while settled plan cards review instead of resuming another draft', () => {
  const move = row('workout', 'Squat');
  for (const flags of [{ busy: true }, { workoutReady: false }]) {
    const screen = render([move], flags);
    assert.equal(screen.hero.disabled, true);
    screen.hero.onPress();
    assert.equal(screen.calls.start.length, 0);
  }
  const skipped = marked(move, 'skipped');
  const active = render([skipped], { activeWorkout: 'active-session' });
  assert.equal(active.hero.actionLabel, 'Review session');
  active.hero.onPress();
  assert.equal(active.calls.start.length, 0);
  assert.equal(active.calls.item[0], skipped);
  assert(content(active.tree).includes('active-session'), 'the actual draft remains separately accessible');
  const review = render([marked(move, 'done')], { workoutReady: false });
  assert.equal(review.hero.actionLabel, 'Review session');
  assert.equal(review.hero.disabled, false);
  review.hero.onPress();
  assert.equal(review.calls.item.length, 1);
  assert.match(review.hero.subtitle, /Completed ·/);
});

test('completed or historical workouts link to Journal and never start from their status card', () => {
  const move = row('workout', 'Walk');
  const dates = [];
  for (const [items, todayDate, expected] of [[[marked(move, 'done')], day, 'Completed'], [[move], '2026-10-22', 'Incomplete'], [[marked(move, 'partial')], '2026-10-22', 'Partly completed']]) {
    const screen = render(items, { todayDate, onHistory: date => dates.push(date), activeWorkout: 'separate-draft' });
    assert.equal(screen.hero.actionLabel, 'View in Journal');
    assert(screen.hero.subtitle.includes(`${expected} ·`));
    screen.hero.onPress();
    assert.equal(screen.calls.start.length, 0);
    assert.equal(screen.calls.item.length, 0);
  }
  assert.deepEqual(dates, [day, day, day]);
});

test('explicit recovery is visible without a fake workout milestone, completion count or start action', () => {
  const rest = row('workout', 'Rest day'); rest.item.minutes = 0; rest.item.exercise = null;
  const onlyRest = render([rest]);
  assert(content(onlyRest.tree).includes('Recovery is part of your plan.'));
  assert(!content(onlyRest.tree).includes('0 of 0'));
  assert.equal(onlyRest.hero, undefined);
  const meal = row('meal', 'Lunch');
  const withMeal = render([rest, meal]);
  assert(content(withMeal.tree).includes('0 of 1 complete'));
  assert(!withMeal.nodes.some(node => node.props.accessibilityLabel?.startsWith('Workout,')));
  assert.equal(withMeal.hero, undefined);
});

test('Today with no current items previews the next resolved session date without starting it', () => {
  const next = row('workout', 'A later session', 0, { date: '2026-10-23' });
  const screen = render([next]);
  assert.notEqual(screen.tree.type, 'TodayDeck');
  assert.equal(screen.hero.actionLabel, 'View next session');
  assert.match(screen.hero.subtitle, /^Next · Fri, Oct 23 · Movement$/);
  assert.equal(screen.hero.media.props.mode, 'neutral');
  assert.equal(screen.calls.start.length, 0);
  screen.hero.onPress();
  assert.deepEqual(screen.calls.item, [next]); assert.equal(screen.calls.start.length, 0);
  assert(render([next], { loadFailed: true }).nodes.some(node => node.type === 'TodayDeck'));
});

test('Today keeps one check-in before training without notification controls, including an empty plan', () => {
  for (const items of [[], [row('workout', 'Squat')]]) {
    const checkIn = React.createElement('CheckIn', {});
    const screen = render(items, { checkIn });
    const checkIndex = screen.nodes.findIndex(node => node.type === 'CheckIn');
    const trainingIndex = screen.nodes.findIndex(node => node.type === 'PlanMediaCard' || node.type === 'TodayDeck');
    assert(checkIndex >= 0 && checkIndex < trainingIndex);
    assert.equal(screen.nodes.filter(node => node.type === 'CheckIn').length, 1);
    assert(!screen.nodes.some(node => node.props.accessibilityLabel === 'Reminders'));
    assert(!screen.nodes.some(node => node.props.accessibilityLabel === 'Today options'));
  }
});

test('Today explicit rest retains its rest animation when the next workout is cardio', () => {
  const rest = row('workout', 'Rest day'); rest.item.minutes = 0;
  const next = row('workout', 'Future cardio', 0, { date: '2026-10-23' });
  next.item.exercise = { exercise_id: exercises.exerciseCatalog.exercises.find(exercise => exercise.trainingMode === 'cardio').id, catalog_version: exercises.exerciseCatalog.catalogVersion };
  const screen = render([rest, next]);
  assert.equal(screen.nodes.find(node => node.type === 'AnimatedTrainingHero').props.mode, 'rest');
  assert.equal(screen.hero, undefined); assert.equal(screen.calls.start.length, 0);
});

test('full-bleed meal imagery is exact-name matched and does not infer nutrition or ingredients', () => {
  const mealImages = evaluate('../src/lib/meal-images.ts', {
    '../../../data/meals/recipe-identities.json': JSON.parse(fs.readFileSync(new URL('../../data/meals/recipe-identities.json', import.meta.url), 'utf8')),
    '../../assets/forme/meal-atlas-provenance.json': JSON.parse(fs.readFileSync(new URL('../assets/forme/meal-atlas-provenance.json', import.meta.url), 'utf8')),
  });
  const { hasPlanFoodImage, PlanFoodImage } = evaluate('../src/components/PlanFoodImage.tsx', {
    react: React, 'react-native': { Image: 'Image', View: 'View' }, '../theme': theme,
    '../lib/meal-images': mealImages,
    '../lib/dish-images': { getDishImageId: name => name === 'Legacy oats' ? 'oats' : null }, './DishImage': { DishImage: 'DishImage' },
    '../../assets/forme/lemon-chicken.png': 'chicken', '../../assets/forme/yogurt-berries.png': 'yogurt', '../../assets/forme/salmon-greens.png': 'salmon',
    '../../assets/forme/overnight-oats.jpg': 'oats', '../../assets/forme/chicken-rice-bowl.jpg': 'chicken-rice', '../../assets/forme/tofu-rice-bowl.jpg': 'tofu-rice', '../../assets/forme/eggs-toast.jpg': 'eggs-toast',
    ...Object.fromEntries([1, 2, 3, 4, 5].map(index => [`../../assets/forme/meals-atlas-0${index}.png`, `atlas-${index}`])),
  });
  for (const name of ['Lemon chicken bowl', ' Yogurt  & berries ', 'SALMON & GREENS', 'Overnight oats', 'Chicken rice bowl', 'Tofu and rice bowl', 'Eggs on wholegrain toast with tomatoes']) assert.equal(hasPlanFoodImage(name), true);
  for (const name of ['Chicken bowl', 'Yogurt', 'Legacy oats', 'Salmon & greens with peanuts', 'Chicken rice bowl with peanuts', 'Tofu rice bowl with chicken', '__proto__', 'constructor', 'toString']) assert.equal(hasPlanFoodImage(name), false);
  for (const [name, source] of [['Overnight oats', 'oats'], ['Chicken rice bowl', 'chicken-rice'], ['Tofu rice bowl', 'tofu-rice'], ['Eggs on toast', 'eggs-toast']]) assert.equal(PlanFoodImage({name}).props.source, source);
  assert.equal(PlanFoodImage({ name: 'Lemon chicken bowl', width: '100%', height: 190 }).props.resizeMode, 'cover');
  assert.equal(flatten(PlanFoodImage({ name: 'Legacy oats' })).find(node => node.type === 'DishImage').props.dishId, 'oats');
  const recipe = { notes: 'Forme library: forme-meals-v1/banana-milk-smoothie.' };
  assert.equal(hasPlanFoodImage('My renamed smoothie', recipe), true);
  assert.equal(PlanFoodImage({ name: 'My renamed smoothie', recipe }).props.accessibilityLabel, 'Illustrative image: My renamed smoothie');
  assert.equal(hasPlanFoodImage('Unknown meal', { notes: 'Forme library: forme-meals-v1/unknown-meal.' }), false);
});

test('media-card disabled state reaches the actual press target', () => {
  const { PlanMediaCard } = evaluate('../src/components/PlanMediaCard.tsx', {
    react: React, 'react-native': { StyleSheet: { create: value => value }, Text: 'Text', View: 'View' },
    'react-native-svg': { __esModule: true, default: 'Svg', Defs: 'Defs', LinearGradient: 'Gradient', Path: 'Path', Rect: 'Rect', Stop: 'Stop' },
    './MotionPressable': { MotionPressable: 'Pressable' }, '../theme': theme,
  });
  const card = PlanMediaCard({ title: 'Workout', media: null, onPress() {}, disabled: true });
  assert.equal(card.props.disabled, true);
  assert.equal(card.props.accessibilityState.disabled, true);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { mobileModule } from './helpers/workout-modules.mjs';

const TODAY = '2026-10-15';
const clock = { now: Date.parse('2026-10-15T15:00:00Z') };
class Clock extends Date { constructor(...args) { super(...(args.length ? args : [clock.now])); } static now() { return clock.now; } }
const plain = value => JSON.parse(JSON.stringify(value));
// Values built inside the vm context have that realm's prototypes; compare their JSON shape.
const same = (actual, expected, message) => assert.deepEqual(plain(actual), expected, message);
function evaluate(relative, dependencies = {}) {
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(new URL(relative, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true } }).outputText;
  vm.runInNewContext(code, { module, exports: module.exports, Date: Clock, setInterval: () => 0, clearInterval() {}, setTimeout: () => 0, clearTimeout() {}, require: name => {
    if (!(name in dependencies)) throw new Error(`Unexpected dependency: ${name}`);
    return dependencies[name];
  } });
  return module.exports;
}
const recipes = evaluate('../../shared/recipes.ts');
const nutrition = evaluate('../../shared/nutrition.ts');
const calendar = evaluate('../src/lib/journal-data.ts');
const dashboard = evaluate('../src/lib/plan-dashboard.ts', { './journal-data': calendar });
const slots = evaluate('../src/lib/meal-slots.ts');
const editor = evaluate('../src/lib/meal-editor.ts', { '../../../shared/recipes': recipes });
const workoutEditor = await import(mobileModule('src/lib/workout-editor.ts'));
const rhythm = evaluate('../src/lib/daily-rhythm.ts');
const deckLib = evaluate('../src/lib/today-deck.ts', { '../../../shared/nutrition': nutrition, './plan-dashboard': dashboard, './meal-slots': slots, './meal-editor': editor });
const { todayDeck, cardIndex, mealContent, mealSteps, checkInResponse, movePhase, movedMinutes, canSaveMoveBreak, clockText, ENERGY_OPTIONS, TRAINING_WISHES, MOVE_PROMPTS, MOVE_BREAK_TOTAL_MS } = deckLib;

// ---------- Synthetic fixtures only.
const ingredient = (name, amount, unit, kind = 'ingredient', state = 'raw') => ({ name, amount, unit, state, kind, food_id: null });
const recipe = (slot, extra = {}) => ({ schema_version: 1, mode: 'home', slot, source: 'manual', servings: 4, portion_servings: 1,
  ingredients: [ingredient('Rolled oats', 200, 'g'), ingredient('Milk', 1000, 'ml', 'ingredient', 'as_sold'), ingredient('Salt', 2, 'g', 'seasoning', 'as_sold')],
  steps: ['Simmer the oats in milk.', 'Season and serve.'], notes: '', ...extra });
const meal = (label, extra = {}) => ({ label, day: TODAY, details: '', minutes: null, ...extra });
const move = (label, extra = {}) => ({ label, day: TODAY, details: 'Synthetic movement notes.', minutes: 10, ...extra });
const plan = (id, kind, items) => ({ id, kind, version: 2, title: `Synthetic ${kind}`, instructions: '', updated_at: '', deleted_at: null, structured_payload: { schema_version: 1, period: 'One week', time_commitment: '', expectations: '', items } });
const mark = (planId, index, status, date = TODAY) => ({ id: `${planId}-${index}`, user_id: 'synthetic-user', plan_id: planId, plan_version: 2, item_index: index, item_label: '', status, local_date: date, created_at: '', updated_at: '2026-10-15T12:00:00Z' });
const facts = (unit, amount, nutrients = {}) => ({ schemaVersion: 1, foodId: null, name: 'Synthetic yogurt', brand: null, barcode: null, serving: { amount, unit, household: null }, state: 'as_sold',
  nutrients: { kcal: 100, fatG: null, saturatedFatG: null, transFatG: null, carbsG: 12, fibreG: null, sugarsG: null, proteinG: 8, cholesterolMg: null, sodiumMg: null, potassiumMg: null, calciumMg: null, ironMg: null, ...nutrients },
  source: { kind: 'user_label', reference: 'Synthetic label', retrievedAt: null }, notes: null });
function fixtureDay(progress = []) {
  const workout = plan('w', 'workout', [move('Squat', { exercise: { exercise_id: 'synthetic-squat', catalog_version: 'test', sets: 3, reps: 10, rest_seconds: 60, load_kg: null, side: null } }), move('Walk', { minutes: null }), move('Tomorrow row', { day: '2026-10-16' })]);
  const meals = plan('m', 'meal', [meal('Overnight oats', { recipe: recipe('Breakfast') }), meal('Ramen out', { recipe: { ...recipe('Dinner'), mode: 'out', ingredients: [], steps: [], notes: 'Synthetic noodle bar.' } }), meal('Mystery bowl', { details: 'A bowl.' }), meal('Yesterday lunch', { day: '2026-10-14', recipe: recipe('Lunch') })]);
  const food = plan('f', 'meal', [meal('Synthetic yogurt', { details: 'Snack · 250 ml', food: { quantity: 250, unit: 'ml', facts: facts('ml', 100) } })]);
  return dashboard.scheduledItems([workout, meals, food], [], progress);
}

test('the deck keeps only today, orders cards and puts unknown meal slots on More meals', () => {
  const deck = todayDeck(fixtureDay(), TODAY);
  same(deck.cards.map(card => card.key), ['overview', 'workout', 'breakfast', 'dinner', 'snack', 'more']);
  same(deck.cards[1].rows.map(row => row.item.label), ['Squat', 'Walk']);
  same(deck.slots.lunch.rows, [], 'a meal dated yesterday is not today');
  assert.equal(deck.slots.lunch.state, 'empty');
  same(deck.slots.more.rows.map(row => row.item.label), ['Mystery bowl'], 'an unreadable slot is not guessed');
  same(deck.slots.snack.rows.map(row => row.item.label), ['Synthetic yogurt'], 'food-plan detail prefix gives the slot');
  assert.equal(deck.minutes, 10); assert.equal(deck.unknownMinutes, 1);
});

test('done means a done mark for this date; skipped settles a movement; other dates never count', () => {
  const deck = todayDeck(fixtureDay([mark('w', 0, 'skipped'), mark('w', 1, 'done', '2026-10-14'), mark('m', 0, 'done'), mark('m', 1, 'partial')]), TODAY);
  assert.equal(deck.done, 1);
  assert.equal(deck.workoutDone, 0);
  same(deck.remainingWorkout.map(row => row.item.label), ['Walk'], 'skipped today leaves Start; done yesterday does not settle today');
  assert.equal(deck.slots.breakfast.state, 'done');
  assert.equal(deck.slots.dinner.state, 'planned', 'partial is not done');
  const two = todayDeck(dashboard.scheduledItems([plan('b', 'meal', [meal('Toast', { recipe: recipe('Breakfast') }), meal('Fruit', { recipe: recipe('breakfast') })])], [], [mark('b', 0, 'done')]), TODAY);
  same([two.slots.breakfast.state, two.slots.breakfast.done], ['partial', 1]);
});

test('deriving the deck reads only; a loading day shows only the overview; a vanished card falls back', () => {
  const items = fixtureDay([mark('m', 0, 'done')]); const before = plain(items);
  todayDeck(items, TODAY); todayDeck(items, TODAY, false);
  same((items), before);
  same(todayDeck(items, TODAY, false).cards.map(card => card.key), ['overview']);
  same(todayDeck([], TODAY).cards.map(card => card.key), ['overview']);
  const cards = todayDeck(items, TODAY).cards;
  assert.equal(cardIndex(cards, 'dinner'), 3); assert.equal(cardIndex(cards, 'lunch'), 0); assert.equal(cardIndex(cards, null), 0);
});

test('a home recipe lists the planned portion; g and ml stay separate; nothing is estimated', () => {
  const content = mealContent(meal('Oats', { recipe: recipe('Breakfast') }));
  assert.equal(content.kind, 'home');
  same(content.ingredients.map(i => [i.name, i.amount, i.unit]), [['Rolled oats', 50, 'g'], ['Milk', 250, 'ml']]);
  same(content.seasonings.map(i => [i.name, i.amount, i.unit]), [['Salt', 0.5, 'g']]);
  assert.equal(content.total, '51 g + 250 ml');
  same([content.servings, content.portionServings], [4, 1]);
  same(mealSteps(content), ['Simmer the oats in milk.', 'Season and serve.']);
  assert(!('kcal' in content) && !('nutrients' in content), 'recipes carry no invented nutrition');
});

test('eating out and earlier text recipes show only what was written', () => {
  const out = mealContent(meal('Ramen', { recipe: { ...recipe('Dinner'), mode: 'out', ingredients: [], steps: [], notes: 'Noodle bar' } }));
  same((out), { kind: 'out', notes: 'Noodle bar' }); same(mealSteps(out), []);
  const written = mealContent(meal('Soup', { details: editor.encodeMeal({ mode: 'home', slot: 'Lunch', ingredients: 'A handful of lentils', steps: ['Boil.'], notes: '' }) }));
  same((written), { kind: 'written', ingredients: 'A handful of lentils', steps: ['Boil.'], notes: '' });
  const legacyOut = mealContent(meal('Cafe', { details: editor.encodeMeal({ mode: 'out', slot: 'Lunch', ingredients: '', steps: [], notes: 'Cafe near work' }) }));
  assert.equal(legacyOut.kind, 'out');
  const prose = mealContent(meal('Bowl', { details: 'Mix things.\n1. Rinse rice\n2) Cook rice' }));
  same((prose), { kind: 'text', text: 'Mix things.\n1. Rinse rice\n2) Cook rice', steps: ['Rinse rice', 'Cook rice'] });
});

test('a planned food shows its saved label for the planned quantity, keeps ml and leaves missing values unknown', () => {
  const content = mealContent(meal('Yogurt', { details: 'Snack · 250 ml', food: { quantity: 250, unit: 'ml', facts: facts('ml', 100) } }));
  assert.equal(content.kind, 'food'); assert.equal(content.unit, 'ml'); assert.equal(content.quantity, 250);
  same((content.nutrients), { kcal: 250, proteinG: 20, carbsG: 30, fatG: null });
  const broken = mealContent(meal('Odd', { food: { quantity: 1, unit: 'g', facts: facts('ml', 100) } }));
  same((broken.nutrients), { kcal: null, proteinG: null, carbsG: null, fatG: null }, 'a unit mismatch is never converted');
});

const forbidden = /too hard|streak|lazy|fail|should have|must|guilt|bad day/i;
const all = ['lighter', 'as_planned', 'push', null];
const contexts = [undefined, null, { count: 3, minutes: 30, unknownMinutes: 0 }, { count: 2, minutes: 12, unknownMinutes: 0 }, { count: 2, minutes: 12, unknownMinutes: 1 }];

test('check-in options map to energy 1–5 and the three training wishes', () => {
  same(ENERGY_OPTIONS.map(option => [option.value, option.label[0]]), [[1, 'Drained'], [2, 'Low'], [3, 'Okay'], [4, 'Good'], [5, 'Great']]);
  same(TRAINING_WISHES.map(option => option.label[0]), ['Lighter today', 'As planned', 'Push a bit']);
  assert(ENERGY_OPTIONS.every(option => option.label[1].trim()) && TRAINING_WISHES.every(option => option.label[1].trim()));
});

test('local check-in responses are kind, bilingual and only Lighter or Push offer a coach message', () => {
  for (const energy of [1, 2, 3, 4, 5, null]) for (const wish of all) for (const workout of contexts) {
    const { line, draft } = checkInResponse(energy, wish, workout);
    assert(line[0].trim() && line[1].trim(), 'both languages present');
    assert(!forbidden.test(line[0]) && !forbidden.test(draft?.[0] ?? ''), `neutral wording: ${line[0]}`);
    if (wish === 'as_planned' || wish === null) assert.equal(draft, null);
    if (draft) assert(draft[0].endsWith('?') && draft[1].trim(), 'a draft is a question the person can still edit');
  }
  assert.match(checkInResponse(1, null, null).line[0], /^Thanks for checking in\. Showing up is what counts\./);
  assert.equal(checkInResponse(2, 'lighter', { count: 3, minutes: 30, unknownMinutes: 0 }).draft[0], 'I’m low on energy today. Can you make today’s workout a 15-minute lighter version?');
  assert.equal(checkInResponse(4, 'push', { count: 3, minutes: 30, unknownMinutes: 0 }).draft[0], 'I feel good today. Can you add one more round to today’s workout?');
  assert.equal(checkInResponse(5, 'lighter', { count: 3, minutes: 30, unknownMinutes: 0 }).draft[0], 'I’d like a lighter day. Can you make today’s workout a 15-minute lighter version?');
  assert.match(checkInResponse(2, 'push', { count: 3, minutes: 30, unknownMinutes: 0 }).line[0], /stop if anything hurts/);
});

test('nothing to shorten or no workout planned gives a line without a coach message', () => {
  assert.equal(checkInResponse(2, 'lighter', { count: 2, minutes: 12, unknownMinutes: 0 }).draft, null);
  assert.match(checkInResponse(2, 'lighter', { count: 2, minutes: 12, unknownMinutes: 0 }).line[0], /already fits in 15 minutes/);
  assert.notEqual(checkInResponse(2, 'lighter', { count: 2, minutes: 12, unknownMinutes: 1 }).draft, null, 'an unknown duration is not assumed short');
  assert.equal(checkInResponse(3, 'lighter', null).draft, null);
  assert.match(checkInResponse(4, 'push', null).draft[0], /short workout/);
  assert.notEqual(checkInResponse(3, 'lighter', undefined).draft, null, 'an unknown plan still lets the person ask');
});

test('a move break is five 1-minute rounds with 10-second rests and rotating prompts', () => {
  assert.equal(MOVE_BREAK_TOTAL_MS, 340000);
  same(MOVE_PROMPTS.map(prompt => prompt[0]), ['Reach up', 'Squat low', 'Step right', 'Step left', 'Shoulder rolls']);
  same((movePhase(0)), { kind: 'move', round: 1, remainingMs: 60000, prompt: 0, activeMs: 0 });
  assert.equal(movePhase(12000).prompt, 1); assert.equal(movePhase(59999).kind, 'move');
  same((movePhase(60000)), { kind: 'rest', round: 2, remainingMs: 10000, prompt: 1, activeMs: 60000 });
  assert.equal(movePhase(69999).activeMs, 60000, 'rests are not counted as movement');
  same([movePhase(70000).kind, movePhase(70000).round, movePhase(70000).prompt], ['move', 2, 1], 'each round starts one prompt further');
  same([movePhase(339999).kind, movePhase(339999).round], ['move', 5]);
  same((movePhase(340000)), { kind: 'finished', round: 5, remainingMs: 0, prompt: 0, activeMs: 300000 });
  for (let round = 0; round < 5; round++) assert.equal(new Set([0, 12, 24, 36, 48].map(s => movePhase(round * 70000 + s * 1000).prompt)).size, 5);
  same([movePhase(-5).round, movePhase(Number.NaN).round], [1, 1]);
});

test('saved minutes round down, need at least one minute and never exceed five', () => {
  same([0, 59999, 60000, 280000, 300000, 999999, Number.NaN].map(movedMinutes), [0, 0, 1, 4, 5, 5, 0]);
  assert.equal(canSaveMoveBreak(59999), false); assert.equal(canSaveMoveBreak(60000), true);
  same([60000, 59001, 59000, 0, -1].map(clockText), ['1:00', '1:00', '0:59', '0:00', '0:00']);
});

// ---------- check-in.ts reads the UTC month of check_ins and never writes.
function checkInModule(client) { return evaluate('../src/lib/check-in.ts', { './supabase': { supabase: client }, './check-in-history': evaluate('../src/lib/check-in-history.ts') }); }
function fakeClient(rows, error = null) {
  const calls = [];
  const query = { select: value => { calls.push(['select', value]); return query; }, gte: (k, v) => { calls.push(['gte', k, v]); return query; }, lt: (k, v) => { calls.push(['lt', k, v]); return query; },
    order: k => { calls.push(['order', k]); return query; }, limit: n => { calls.push(['limit', n]); return query; }, then: resolve => resolve({ data: rows, error }) };
  return { calls, client: { from: table => { calls.push(['from', table]); return query; }, rpc: () => { throw new Error('No RPC on read'); } } };
}

test('check-in days use UTC dates and calendar months', () => {
  const { utcDay, utcMonthRange } = checkInModule(null);
  assert.equal(utcDay(new Date('2026-10-15T23:30:00-04:00')), '2026-10-16');
  same((utcMonthRange(new Date('2026-12-31T23:59:59Z'))), { start: '2026-12-01', end: '2027-01-01' });
  same((utcMonthRange(new Date('2026-11-01T00:30:00+02:00'))), { start: '2026-10-01', end: '2026-11-01' });
});

test('active days count distinct check-in days in the UTC month; today’s energy is only a valid 1–5 value', () => {
  const { summarizeCheckIns } = checkInModule(null); const now = new Date('2026-10-15T12:00:00Z');
  same((summarizeCheckIns([{ day: '2026-10-01', energy: 3 }, { day: '2026-10-01', energy: 4 }, { day: '2026-10-15', energy: 2 }, { day: '2026-09-30', energy: 5 }, { day: '2026-11-01', energy: 5 }, { day: 'bad', energy: 3 }], now)), { todayEnergy: 2, activeDaysThisMonth: 2 });
  same((summarizeCheckIns([{ day: '2026-10-15', energy: 9 }], now)), { todayEnergy: null, activeDaysThisMonth: 1 });
  same((summarizeCheckIns([], now)), { todayEnergy: null, activeDaysThisMonth: 0 });
});

test('loading the check-in summary reads check_ins for the UTC month only and surfaces errors', async () => {
  const { calls, client } = fakeClient([{ day: '2026-10-02', energy: 4 }, { day: '2026-10-16', energy: 5 }]);
  const summary = await checkInModule(client).loadCheckInSummary(new Date('2026-10-16T01:00:00Z'));
  same((summary), { todayEnergy: 5, activeDaysThisMonth: 2 });
  same(calls.slice(0, 4), [['from', 'check_ins'], ['select', 'day,energy'], ['gte', 'day', '2026-10-01'], ['lt', 'day', '2026-11-01']]);
  await assert.rejects(() => checkInModule(fakeClient(null, { message: 'Synthetic permission error' }).client).loadCheckInSummary(), /Synthetic permission error/);
  await assert.rejects(() => checkInModule(null).loadCheckInSummary(), /not configured/);
});

// ---------- Component wiring with a minimal hook harness; platform hosts stay boundaries.
function hooks() {
  const cells = []; let cursor = 0;
  const element = (type, props, ...children) => ({ type, props: { ...props, children } });
  const react = { __esModule: true, default: { createElement: element, Fragment: 'Fragment' }, Fragment: 'Fragment',
    useState(value) { const i = cursor++; if (!(i in cells)) cells[i] = typeof value === 'function' ? value() : value; return [cells[i], next => { cells[i] = typeof next === 'function' ? next(cells[i]) : next; }]; },
    useRef(value) { const i = cursor++; if (!(i in cells)) cells[i] = { current: value }; return cells[i]; },
    useCallback: value => value, useMemo: factory => factory(), useEffect() {},
  };
  return { react, render: (component, props) => { cursor = 0; return component(props); } };
}
const flatten = node => Array.isArray(node) ? node.flatMap(flatten) : node && typeof node === 'object' ? [node, ...flatten(node.props?.children)] : [];
const textOf = node => Array.isArray(node) ? node.map(textOf).join('') : node && typeof node === 'object' ? textOf(node.props?.children) : node === null || node === undefined || node === false || node === true ? '' : String(node);
const findPress = (tree, label) => {
  const found = flatten(tree).filter(node => node.props?.onPress && (node.props.title === label || node.props.accessibilityLabel === label || textOf(node) === label));
  assert(found.length, `Missing pressable: ${label}`); return found[0].props;
};
const hasText = (tree, pattern) => flatten(tree).some(node => typeof node.props?.title === 'string' && pattern.test(node.props.title)) || pattern.test(textOf(tree));
class AnimatedValue { constructor(value) { this.value = value; } setValue(value) { this.value = value; } stopAnimation() {} interpolate() { return this; } }
const animation = { start: callback => callback?.({ finished: true }) };
const native = { StyleSheet: { create: value => value, hairlineWidth: 1 }, Platform: { OS: 'web' }, AppState: { addEventListener: () => ({ remove() {} }) },
  Animated: { Value: AnimatedValue, add: (a) => a, timing: (value, config) => ({ start: callback => { value.setValue(config.toValue); callback?.({ finished: true }); } }), spring: (value, config) => ({ start: callback => { value.setValue(config.toValue); callback?.({ finished: true }); } }), sequence: () => animation, View: 'Animated.View', Text: 'Animated.Text' },
  ...Object.fromEntries(['Pressable', 'ScrollView', 'Text', 'View'].map(name => [name, name])) };
const shared = state => ({ react: state.react, 'react-native': native, '../lib/i18n': { useI18n: () => ({ t: value => value, locale: 'en-CA', language: 'en' }) }, '../theme': { useAppTheme: () => ({ colors: {}, styles: {} }), useThemeStyles: factory => factory({}, 48) },
  'expo-router': { useFocusEffect() {} },
  '../lib/daily-rhythm': rhythm, './DailyRhythmHero': { DailyRhythmHero: 'DailyRhythmHero' }, './MotionPressable': { MotionPressable: 'MotionPressable' }, './navigation/NavigationSymbol': { NavigationSymbol: 'NavigationSymbol' },
  '../lib/apple-design': { useAppleDesign: () => ({ isAppleDesign: false, reducedMotion: true }) }, './ui': { Button: 'Button' }, '../lib/today-deck': deckLib });

test('the Today deck renders without writing and routes Done, Log what I ate, Start and the empty-day buttons', () => {
  const state = hooks(); const calls = [];
  const record = name => (...args) => calls.push([name, ...args.map(arg => arg?.item?.label ?? (Array.isArray(arg) ? arg.map(row => row.item.label) : arg))]);
  const { TodayDeck } = evaluate('../src/components/TodayDeck.tsx', { ...shared(state), '../lib/plan-dashboard': dashboard, '../lib/workout-editor': workoutEditor, '../lib/journal-data': calendar, '../lib/dish-images': { getDishImageId: () => null }, '../../../shared/recipes': recipes, './DishImage': { DishImage: 'DishImage' } });
  const props = { items: fixtureDay([mark('w', 1, 'done')]), date: TODAY, ready: true, busy: false, workoutReady: true, nutrition: 'NUTRITION', onItem: record('item'), onComplete: record('complete'), onStart: record('start'), onPlan: record('plan'), onAskCoach: record('coach'), onLogMeal: record('log'), onUnplannedWorkout: record('choose') };
  let tree = state.render(TodayDeck, props);
  same(calls, [], 'rendering writes nothing');
  const hero = flatten(tree).find(node => node.type === 'DailyRhythmHero').props;
  assert.equal(hero.hideTitle, false, 'standalone detailed decks retain their existing heading');
  same([hero.rhythm.done, hero.rhythm.total, hero.rhythm.next], [1, 6, 'workout']);
  assert(flatten(tree).some(node => node === 'NUTRITION' || node.props?.children?.includes?.('NUTRITION')));
  findPress(tree, 'Breakfast: Overnight oats, planned, open card').onPress();
  tree = state.render(TodayDeck, props);
  assert(!hasText(tree, /Rolled oats50 g/), 'portions begin collapsed');
  findPress(tree, 'Portions and details for Overnight oats').onPress();
  tree = state.render(TodayDeck, props);
  assert(hasText(tree, /Ingredients · this meal · 51 g \+ 250 ml/), 'opened the breakfast portions');
  assert(hasText(tree, /Rolled oats50 g/));
  assert(!hasText(tree, /Simmer the oats/), 'steps stay hidden until asked');
  findPress(tree, 'Get steps for Overnight oats').onPress();
  tree = state.render(TodayDeck, props);
  assert(hasText(tree, /Simmer the oats in milk\./));
  findPress(tree, 'Mark Overnight oats done').onPress();
  findPress(tree, 'Log what I ate').onPress();
  same(calls, [['complete', 'Overnight oats'], ['log', 'Overnight oats']]);
  findPress(tree, 'Previous card').onPress();
  tree = state.render(TodayDeck, props);
  assert(hasText(tree, /Workout · 2 \/ 6/));
  findPress(tree, 'Start today’s workout').onPress();
  same(calls.at(-1), ['start', ['Squat']], 'a movement marked done today is left out of Start');
  tree = state.render(TodayDeck, { ...props, activeWorkout: 'ACTIVE' });
  assert(!flatten(tree).some(node => node.props?.title === 'Start today’s workout'));
  findPress(tree, 'Continue workout').onPress();
  same(calls.at(-1), ['start', ['Squat']], 'an active workout draft is continued, not restarted');
  const empty = hooks(); const emptyCalls = [];
  const { TodayDeck: EmptyDeck } = evaluate('../src/components/TodayDeck.tsx', { ...shared(empty), '../lib/plan-dashboard': dashboard, '../lib/workout-editor': workoutEditor, '../lib/journal-data': calendar, '../lib/dish-images': { getDishImageId: () => null }, '../../../shared/recipes': recipes, './DishImage': { DishImage: 'DishImage' } });
  const emptyTree = empty.render(EmptyDeck, { ...props, embedded: true, items: [], onAskCoach: () => emptyCalls.push('coach'), onPlan: () => emptyCalls.push('plan') });
  assert.equal(flatten(emptyTree).find(node => node.type === 'DailyRhythmHero').props.hideTitle, true);
  assert(hasText(emptyTree, /Nothing is planned for today\./));
  flatten(emptyTree).find(node => node.type === 'DailyRhythmHero').props.onPrimary(); findPress(emptyTree, 'Plan it myself').onPress();
  same(emptyCalls, ['coach', 'plan']);
});

test('the check-in card saves energy only on its button, then collapses into a local coach line', async () => {
  const state = hooks(); const saved = []; const drafts = [];
  const { CheckInCard, RewardsSummary } = evaluate('../src/components/CheckInCard.tsx', { ...shared(state), 'react-native-svg': { __esModule: true, default: 'Svg', Path: 'Path', Rect: 'Rect' } });
  const props = { checkedInToday: false, todayEnergy: null, workout: { count: 3, minutes: 30, unknownMinutes: 0 }, onCheckIn: async energy => { saved.push(energy); return true; }, onAskCoach: draft => drafts.push(draft) };
  let tree = state.render(CheckInCard, props);
  assert(!hasText(tree, /sleep/i), 'no sleep-hours question');
  assert.equal(findPress(tree, 'Check in').disabled, true, 'energy is required');
  assert(!hasText(tree, /Lighter today/), 'optional pace choices start collapsed');
  findPress(tree, 'Low, energy 2 of 5').onPress(); findPress(tree, 'Adjust today’s pace').onPress();
  tree = state.render(CheckInCard, props); findPress(tree, 'Lighter today').onPress();
  same(saved, [], 'choosing does not save');
  tree = state.render(CheckInCard, props);
  findPress(tree, 'Check in').onPress();
  await new Promise(resolve => setImmediate(resolve));
  same(saved, [2]);
  tree = state.render(CheckInCard, props);
  assert(hasText(tree, /Checked in · Low/));
  findPress(tree, 'Ask coach for a lighter version').onPress();
  same(drafts, ['I’m low on energy today. Can you make today’s workout a 15-minute lighter version?']);
  const later = hooks();
  const { CheckInCard: Later } = evaluate('../src/components/CheckInCard.tsx', { ...shared(later), 'react-native-svg': { __esModule: true, default: 'Svg', Path: 'Path', Rect: 'Rect' } });
  const collapsed = later.render(Later, { ...props, checkedInToday: true, todayEnergy: 4 });
  assert(hasText(collapsed, /Checked in · Good/) && !flatten(collapsed).some(node => node.type === 'Button'), 'a remembered check-in has no wish, so no coach message');
  const rewards = hooks().render(RewardsSummary, { coins: 45, activeDays: 11 });
  assert(hasText(rewards, /11 active days this month/) && hasText(rewards, /45/) && !hasText(rewards, /streak/i));
});

test('rapid check-in taps share one pending save and preserve the selected energy', async () => {
  const state = hooks(); const saved = []; let resolveSave;
  const { CheckInCard } = evaluate('../src/components/CheckInCard.tsx', { ...shared(state), 'react-native-svg': { __esModule: true, default: 'Svg', Path: 'Path', Rect: 'Rect' } });
  const props = { checkedInToday: false, todayEnergy: null, onCheckIn: energy => { saved.push(energy); return new Promise(resolve => { resolveSave = resolve; }); }, onAskCoach() {} };
  let tree = state.render(CheckInCard, props); findPress(tree, 'Okay, energy 3 of 5').onPress();
  tree = state.render(CheckInCard, props); const submit = findPress(tree, 'Check in').onPress;
  submit(); submit(); same(saved, [3]); resolveSave(true);
  await new Promise(resolve => setImmediate(resolve));
  assert(hasText(state.render(CheckInCard, props), /Checked in · Okay/));
});

test('the hero next meal opens its planned card without writing a completion or intake record', () => {
  const state = hooks(); const calls = [];
  const { TodayDeck } = evaluate('../src/components/TodayDeck.tsx', { ...shared(state), '../lib/plan-dashboard': dashboard, '../lib/workout-editor': workoutEditor, '../lib/dish-images': { getDishImageId: () => null }, '../../../shared/recipes': recipes, './DishImage': { DishImage: 'DishImage' } });
  const props = { items: fixtureDay([mark('w', 0, 'done'), mark('w', 1, 'skipped')]), date: TODAY, ready: true, busy: false, workoutReady: true,
    onItem: () => calls.push('details'), onComplete: () => calls.push('complete'), onStart: () => calls.push('start'), onPlan() {}, onAskCoach() {}, onLogMeal: () => calls.push('log'), onUnplannedWorkout() {} };
  let tree = state.render(TodayDeck, props); const hero = flatten(tree).find(node => node.type === 'DailyRhythmHero').props;
  assert.equal(hero.rhythm.next, 'meal'); hero.onPrimary(); tree = state.render(TodayDeck, props);
  assert(hasText(tree, /Overnight oats/)); assert(hasText(tree, /Portions & details/)); same(calls, []);
});

test('an existing local workout remains resumable while the day is refreshing or has failed to load', () => {
  for (const failed of [false, true]) {
    const state = hooks(); const launchState = hooks(); const routes = []; const writes = [];
    const { WorkoutLaunchCard } = evaluate('../src/components/WorkoutLaunchCard.tsx', {
      ...shared(launchState), './ui': { Button: 'Button', Card: 'Card' }, 'expo-router': { router: { push: route => routes.push(route) } },
      '../lib/workout-context': { useWorkout: () => ({ ready: true, draft: { title: 'Synthetic paused session', status: 'paused', activeMs: 90_000, exercises: [{ sets: [{ completed: true }] }] } }) },
    });
    const activeWorkout = launchState.render(WorkoutLaunchCard, { count: 0 });
    const { TodayDeck } = evaluate('../src/components/TodayDeck.tsx', { ...shared(state), '../lib/plan-dashboard': dashboard, '../lib/workout-editor': workoutEditor, '../lib/dish-images': { getDishImageId: () => null }, '../../../shared/recipes': recipes, './DishImage': { DishImage: 'DishImage' } });
    const props = { items: [], date: TODAY, ready: false, loadFailed: failed, busy: !failed, workoutReady: true, activeWorkout,
      onItem() {}, onComplete: () => writes.push('complete'), onStart: () => writes.push('prepare'), onPlan() {}, onAskCoach() {}, onLogMeal: () => writes.push('log'), onUnplannedWorkout() {} };
    const tree = state.render(TodayDeck, props);
    assert(hasText(tree, /Synthetic paused session/));
    assert(hasText(tree, failed ? /Your day couldn’t load/ : /Loading your day/));
    assert(!flatten(tree).some(node => node.type === 'DailyRhythmHero'), 'unknown schedule still has no invented progress');
    const resume = findPress(tree, 'Continue workout'); assert.notEqual(resume.disabled, true); resume.onPress();
    same(routes, ['/workout']); same(writes, []);
  }
});

test('a move break writes nothing unless Save is tapped, and saves whole moved minutes only', async () => {
  const run = async (seconds, save = true) => {
    const state = hooks(); const saved = []; let closed = 0;
    const { MoveBreak } = evaluate('../src/components/MoveBreak.tsx', shared(state));
    const props = { onClose: () => closed++, onSave: async minutes => { saved.push(minutes); return true; } };
    let tree = state.render(MoveBreak, props);
    assert(hasText(tree, /Stop if anything hurts\./));
    clock.now = Date.parse('2026-10-15T15:00:00Z'); findPress(tree, 'Start').onPress();
    tree = state.render(MoveBreak, props);
    assert(hasText(tree, /ROUND 1 OF 5/) && hasText(tree, /Reach up/) && hasText(tree, /Stop if anything hurts\./));
    clock.now += seconds * 1000; findPress(tree, 'End early').onPress();
    tree = state.render(MoveBreak, props);
    assert(hasText(tree, /Stop if anything hurts\./));
    if (save && flatten(tree).some(node => node.props?.title === 'Save as activity')) { findPress(tree, 'Save as activity').onPress(); await new Promise(resolve => setImmediate(resolve)); tree = state.render(MoveBreak, props); }
    else findPress(tree, flatten(tree).some(node => node.props?.title === 'Close without saving') ? 'Close without saving' : 'Close').onPress();
    return { saved, closed, tree };
  };
  const short = await run(45);
  same(short.saved, []); assert.equal(short.closed, 1); assert(hasText(short.tree, /Under a minute/));
  const partial = await run(160);
  same(partial.saved, [2], '160 s includes 20 s of rest; 2 whole minutes moved');
  assert(hasText(partial.tree, /Saved as a 2-minute “Move break” activity\./));
  const left = await run(400, false);
  same(left.saved, [], 'leaving without saving writes nothing');
  const full = await run(400);
  same(full.saved, [5]);
  assert(hasText(full.tree, /Move break done\./));
});

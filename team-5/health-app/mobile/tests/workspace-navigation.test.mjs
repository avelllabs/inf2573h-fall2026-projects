import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { mobileModule } from './helpers/workout-modules.mjs';
const workoutEditor = await import(mobileModule('src/lib/workout-editor.ts'));

const TODAY = '2026-10-12';
class Clock extends Date { constructor(...args) { super(...(args.length ? args : ['2026-10-12T12:00:00'])); } }
const plain = value => JSON.parse(JSON.stringify(value));
function evaluate(relative, dependencies = {}) {
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(new URL(relative, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true } }).outputText;
  vm.runInNewContext(code, { module, exports: module.exports, Date: Clock, require: name => {
    if (!(name in dependencies)) throw new Error(`Unexpected dependency: ${name}`);
    return dependencies[name];
  } });
  return module.exports;
}
// Stateful component-event harness; child screens and platform hosts remain boundaries.
function hooks() {
  const cells = []; let cursor = 0;
  const element = (type, props, ...children) => ({ type, props: { ...props, children } });
  const react = { __esModule: true, default: { createElement: element },
    useState(value) { const i = cursor++; if (!(i in cells)) cells[i] = typeof value === 'function' ? value() : value; return [cells[i], next => { cells[i] = typeof next === 'function' ? next(cells[i]) : next; }]; },
    useRef(value) { const i = cursor++; if (!(i in cells)) cells[i] = { current: value }; return cells[i]; },
    useCallback: value => value, useMemo: factory => factory(), useEffect() {},
  };
  return { react, render: (component, props) => { cursor = 0; return component(props); } };
}
const flatten = node => Array.isArray(node) ? node.flatMap(flatten) : node && typeof node === 'object' ? [node, ...flatten(node.props?.children), ...flatten(node.props?.checkIn)] : [];
const named = (tree, type) => flatten(tree).filter(node => node.type === type);
const one = (tree, type) => { const found = named(tree, type); assert.equal(found.length, 1, `Expected one ${type}`); return found[0].props; };
const button = (tree, title) => { const found = named(tree, 'Button').find(node => node.props.title === title); assert(found, `Button missing: ${title}`); return found.props; };
const flush = () => new Promise(resolve => setImmediate(resolve));
const native = { StyleSheet: { create: value => value }, Platform: { OS: 'web' }, ...Object.fromEntries(['ActivityIndicator', 'KeyboardAvoidingView', 'Modal', 'Pressable', 'RefreshControl', 'ScrollView', 'Text', 'TextInput', 'View'].map(name => [name, name])) };
const theme = { typography: { display: 'Georgia' }, useAppTheme: () => ({ colors: {}, styles: { button: { minHeight: 48 } } }), useThemeStyles: factory => factory({}, 48) };
const i18n = { useI18n: () => ({ t: value => value, locale: 'en-CA', language: 'en' }) };
const ui = { Button: 'Button', Card: 'Card', Field: 'Field', Message: 'Message', errorText: error => error.message };
const healthPrivacy = evaluate('../../shared/health-privacy.ts');
const optedIn = { considerations: '--- Forme onboarding v1 ---\nTerms version: '+JSON.stringify(healthPrivacy.HEALTH_PRIVACY_VERSION)+'\nOptional health storage: '+JSON.stringify('Yes')+'\n--- End Forme onboarding ---' };
const calendar = evaluate('../src/lib/journal-data.ts');
const rhythm = evaluate('../src/lib/daily-rhythm.ts');
const workoutDays = evaluate('../src/lib/workout-day-state.ts', { './daily-rhythm': rhythm, './journal-data': calendar });
const slots = evaluate('../src/lib/meal-slots.ts');
const dashboard = evaluate('../src/lib/plan-dashboard.ts', { './journal-data': calendar });
const onboardingDraft = evaluate('../src/lib/onboarding-draft.ts', { 'react-native':native, 'expo-secure-store':{} });
const onboarding = evaluate('../src/lib/onboarding-profile.ts', { './onboarding-draft':onboardingDraft, './onboarding-options':evaluate('../src/lib/onboarding-options.ts') });
const item = (label, day = TODAY) => ({ label, day, minutes: 20, details: 'Synthetic movement notes.' });
const plan = (items = [item('Today lift'), item('Tomorrow walk', '2026-10-13')]) => ({ id: 'synthetic-plan', version: 2, kind: 'workout', title: 'Synthetic week', instructions: '', updated_at: '', structured_payload: { schema_version: 1, period: 'One week', time_commitment: '20 minutes', expectations: 'Comfortable effort.', items } });

function workspaceHarness(tab, overrides = {}) {
  const state = hooks(); const routes = []; const writes = []; let focus; let uuid = 0; let resyncs = 0;
  const fixture = { plans: [plan()], meals: [], activities: [], checkIns: [] };
  let loadFailure = false; let loadCalls = 0; let loadGate; const writeGates = new Map();
  const writeFailures = new Set();
  const write = name => async input => { writes.push({ name, input: plain(input) }); await writeGates.get(name); if (writeFailures.has(name)) throw new Error('Synthetic save error'); return { id: 'synthetic-receipt', ...input }; };
  const api = { loadDashboard: async () => { loadCalls++; await loadGate; if (loadFailure) throw new Error('Synthetic network error'); return fixture; }, loadSchedules: async () => [], checkIn: write('checkIn'), logActivity: write('logActivity'), history: async () => [], removePlan: write('removePlan'), savePlan: write('savePlan'), saveSchedule: write('saveSchedule') };
  const wellness = { loadProfile: async () => fixture.profile ?? null, loadSleep: async () => [], loadProgress: async () => fixture.progress ?? [], clearProgress: write('clearProgress'), saveProgress: write('saveProgress'), saveSleep: write('saveSleep') };
  const dependencies = {
    react: state.react, 'react-native': native, 'react-native-safe-area-context': { SafeAreaProvider: 'SafeAreaProvider', SafeAreaView: 'SafeAreaView' },
    'expo-router': { router: Object.fromEntries(['push', 'navigate', 'replace'].map(name => [name, href => routes.push({ name, href: plain(href) })])), useFocusEffect: callback => { focus = callback; } },
    'expo-crypto': { randomUUID: () => ++uuid === 1 ? 'new-synthetic-plan' : `synthetic-${uuid}` }, '../lib/supabase': { supabase: null }, '../lib/api': api, '../lib/wellness': wellness,
    '../lib/plan-dashboard': dashboard, '../lib/journal-data': calendar, '../lib/i18n': i18n, '../lib/profile': { useProfile: () => ({ profile: fixture.healthStorage === false ? null : { ...fixture.profile, ...optedIn }, save: write('savePreferences') }) }, '../../../shared/health-privacy': healthPrivacy,
    '../lib/workout-day-state': workoutDays, '../lib/daily-rhythm': rhythm,
    '../lib/use-workout-milestones': { useWorkoutMilestones: () => ({ progress: null, loading: false, error: false, retry: () => {} }) },
    '../components/WorkoutMilestones': { NextMilestoneCard: 'NextMilestoneCard', BadgeCollection: 'BadgeCollection' },
    '../components/AccountCategories': { AccountCategories: 'AccountCategories' },
    '../components/ui': ui, '../theme': theme, '../lib/apple-design': { useAppleDesign: () => ({ isAppleDesign: false, reducedMotion: true }) },
    '../lib/recent-records': { loadRecentRecords: async () => ({ meals: [], activities: [] }) }, '../lib/workout-context': { useWorkout: () => ({ draft: fixture.workoutDraft ?? null, ready: true, prepare: value => writes.push({ name: 'prepare', value }) }) },
    '../lib/session': { useSession: () => ({ session: { user: { id: 'synthetic-user' } } }) }, '../lib/workout-engine': { routineFromPlanItems: (_id,_user,_title,items) => ({exercises:items.map((_,index)=>({id:`exercise-${index}`}))}) }, '../lib/nutrition-api': { addShoppingItems: write('shopping') },
    '../lib/planned-meal-intake': { preparePlannedMealIntake:async (userId,row)=>({userId,progress:{plan_id:row.plan.id,plan_version:row.plan.version,item_index:row.index,local_date:row.date,status:'done'}}),savePlannedMealIntake:async intent=>{await write('mealIntake')(intent);return{entry:{},progress:{id:'meal-receipt',...intent.progress}};} },
    '../lib/check-in': { loadCheckInSummary: async () => ({ todayEnergy: fixture.todayEnergy ?? null, activeDaysThisMonth: 0 }) },
    '../lib/notifications': { requestReminderResync() { resyncs++; } },
    '../lib/onboarding-profile': onboarding,
    '../components/MotionPressable': { MotionPressable: 'Pressable' }, '../components/FormMark': { FormMark: 'FormMark' }, '../components/navigation/NavigationSymbol': { NavigationSymbol: 'NavigationSymbol' },
  };
  for (const name of ['PlanOverview', 'PlanProgressView', 'JournalCalendar', 'WorkoutPlanEditor', 'MealPlanEditor', 'TodayHome', 'TrainHome', 'MealsHome', 'MoveBreak', 'PlanScheduleEditor', 'MealRecipeDetails', 'PlanExerciseDetails', 'LiquidGlassSurface', 'TodayInsights', 'WorkoutLaunchCard', 'NutritionSummaryCard', 'CoachActivity', 'RecoverySupport', 'AmbientBackground']) dependencies[`../components/${name === 'PlanProgressView' ? 'PlanProgress' : name}`] = { [name]: name };
  dependencies['../components/SleepBoard'] = { SleepBoard: 'SleepBoard', SleepLogForm: 'SleepLogForm' };
  dependencies['../components/RecordForm'] = { RecordForm: 'RecordForm' };
  dependencies['../components/CheckInCard'] = { CheckInCard: 'CheckInCard', RewardsSummary: 'RewardsSummary' };
  dependencies['../components/CheckInHistory'] = { CheckInHistory: 'CheckInHistory' };
  dependencies['../components/JournalCard'] = { JournalCard: 'JournalCard' };
  dependencies['../components/navigation/PreferencesButton'] = { PreferencesButton: 'PreferencesButton' };
  const Workspace = evaluate('../src/features/Workspace.tsx', dependencies).default;
  const render = () => state.render(Workspace, { tab, ...overrides });
  return { render, routes, writes, fixture, get loadCalls() { return loadCalls; },
    get resyncs() { return resyncs; },
    holdLoad() { let resolve; loadGate = new Promise(done => { resolve = done; }); return () => { loadGate = undefined; resolve(); }; },
    holdWrite(name) { let resolve; writeGates.set(name, new Promise(done => { resolve = done; })); return () => { writeGates.delete(name); resolve(); }; },
    failWrite: (name, failed = true) => { if (failed) writeFailures.add(name); else writeFailures.delete(name); },
    failLoad: (failed = true) => { loadFailure = failed; }, load: async () => { render(); focus(); await flush(); return render(); } };
}

const refreshControl = tree => named(tree, 'ScrollView').find(node => node.props.refreshControl)?.props.refreshControl.props;

test('pull refresh cannot overtake a pending save, even when its platform ignores enabled', async () => {
  const app = workspaceHarness('today'); let tree = await app.load();
  const staleRefresh = refreshControl(tree); const releaseSave = app.holdWrite('saveProgress');
  const deck = one(tree, 'TodayHome'); deck.onComplete(deck.items[0]);
  staleRefresh.onRefresh(); // The iOS native control can still call this before React renders busy.
  assert.equal(app.loadCalls, 1, 'pending save prevents a stale read from starting');
  tree = app.render(); assert.equal(refreshControl(tree).enabled, false);
  refreshControl(tree).onRefresh(); assert.equal(app.loadCalls, 1);
  releaseSave(); await flush(); tree = app.render();
  assert.equal(refreshControl(tree).enabled, true);
  assert.equal(one(tree, 'TodayHome').items[0].progress.status, 'done');
  assert.equal(app.writes.length, 1);
});

test('duplicate pull events share one refresh and both success and failure unlock retry', async () => {
  const app = workspaceHarness('today'); let tree = await app.load();
  for (const failed of [false, true]) {
    app.failLoad(failed); const releaseLoad = app.holdLoad(); const before = app.loadCalls;
    const refresh = refreshControl(tree); refresh.onRefresh(); refresh.onRefresh();
    assert.equal(app.loadCalls, before + 1, 'same-frame refresh events share the operation guard');
    tree = app.render(); assert.equal(refreshControl(tree).refreshing, true); assert.equal(refreshControl(tree).enabled, false);
    refreshControl(tree).onRefresh(); assert.equal(app.loadCalls, before + 1, 'loading callbacks cannot start another read');
    releaseLoad(); await flush(); tree = app.render();
    assert.equal(refreshControl(tree).refreshing, false); assert.equal(refreshControl(tree).enabled, true);
    assert.equal(one(tree, 'TodayHome').loadFailed, failed);
  }
  app.failLoad(false); refreshControl(tree).onRefresh(); await flush(); tree = app.render();
  assert.equal(one(tree, 'TodayHome').ready, true); assert.equal(refreshControl(tree).enabled, true);
  assert.deepEqual(app.writes, []);
});

test('Today, Meals, Train and Me expose distinct day, food week, movement week and monthly surfaces without writes on load', async () => {
  for (const [tab, own, absent] of [['today', 'TodayHome', ['MealsHome', 'TrainHome', 'JournalCalendar']], ['meals', 'MealsHome', ['TodayHome', 'TrainHome', 'NutritionSummaryCard', 'JournalCalendar', 'CheckInCard']], ['train', 'TrainHome', ['TodayHome', 'MealsHome', 'NutritionSummaryCard', 'JournalCalendar', 'CheckInCard']], ['me', 'JournalCalendar', ['TodayHome', 'MealsHome', 'TrainHome', 'NutritionSummaryCard', 'CheckInCard']]]) {
    const app = workspaceHarness(tab); let tree = await app.load();
    if (tab === 'me') {
      assert.equal(named(tree, 'JournalCalendar').length, 0, 'Me starts with the compact badge collection');
      one(tree, 'BadgeCollection');
      const journal = one(tree, 'JournalCard');
      assert.equal(journal.expanded, false); journal.onPress(); tree = app.render();
      assert.equal(one(tree, 'JournalCard').expanded, true);
    }
    one(tree, own);
    for (const type of absent) assert.equal(named(tree, type).length, 0, `${tab} duplicated ${type}`);
    assert.deepEqual(app.writes, []);
  }
});

test('Me routes its account cards by category and keeps recovery behind an explicit entry', async () => {
  const app=workspaceHarness('me'),tree=await app.load();
  assert.equal(named(tree,'SleepBoard').length,0);
  const categories=one(tree,'AccountCategories');
  for(const category of ['you','health','app','privacy','help']) categories.onOpen(category);
  assert.deepEqual(app.routes.map(route=>route.href),['you','health','app','privacy','help'].map(category=>({pathname:'/preferences',params:{category}})));
  assert.deepEqual(app.writes,[]);
  const recovery=workspaceHarness('me',{initialSection:'recovery'});
  one(await recovery.load(),'SleepBoard');assert.deepEqual(recovery.writes,[]);
});

test('Train selection preserves its day surface without reintroducing removed plan-management actions', async () => {
  const app=workspaceHarness('train',{selectedPlanId:'synthetic-plan'}),tree=await app.load();
  one(tree,'TrainHome');
  assert.equal(named(tree,'WorkoutPlanEditor').length,0);
  assert(!flatten(tree).some(node=>['Manage workout plans','+ Workout plan','Routine library','Edit','Build a session'].includes(node.props?.title)));
  assert(!named(tree,'Text').some(node=>node.props.children.includes('Manage workout plans')));
  assert.deepEqual(app.writes,[]);
});

test('saved movement details open a focused editor, cancel returns to Train, and reopening preserves plan identity', async () => {
  const app = workspaceHarness('train'); let tree = await app.load();
  const original = plain(app.fixture.plans[0]);
  for (let attempt = 0; attempt < 2; attempt++) {
    const train = one(tree, 'TrainHome'); train.onItem(train.items[0]);
    button(app.render(), 'Edit this plan').onPress(); tree = app.render();
    const editor = one(tree, 'WorkoutPlanEditor');
    assert.equal(editor.initial.id, original.id); assert.equal(editor.initial.version, original.version);
    assert.equal(named(tree, 'TrainHome').length, 0);
    assert(!named(tree, 'PlanExerciseDetails').length, 'detail modal closes before editing');
    assert(!flatten(tree).some(node => ['Routine library', 'Manage workout plans', 'Build a session'].includes(node.props?.title)));
    assert.deepEqual(app.writes, []); assert.deepEqual(plain(app.fixture.plans[0]), original);
    editor.onCancel(); tree = app.render(); one(tree, 'TrainHome');
    assert.equal(named(tree, 'WorkoutPlanEditor').length, 0);
  }
});

test('focused training edits close only on confirmed save, keep failed drafts and share duplicate-save protection', async () => {
  const app = workspaceHarness('train'); let tree = await app.load();
  const train = one(tree, 'TrainHome'); train.onItem(train.items[0]); button(app.render(), 'Edit this plan').onPress();
  const edited = { ...app.fixture.plans[0], title: 'Synthetic revised plan' };
  app.failWrite('savePlan'); let editor = one(app.render(), 'WorkoutPlanEditor');
  editor.onSave(edited); await flush(); tree = app.render(); one(tree, 'WorkoutPlanEditor');
  assert(named(tree, 'Message').some(node => node.props.error && node.props.text === 'Synthetic save error'));
  app.failWrite('savePlan', false); const release = app.holdWrite('savePlan'); editor = one(tree, 'WorkoutPlanEditor');
  editor.onSave(edited); editor.onSave(edited); tree = app.render();
  assert.equal(one(tree, 'WorkoutPlanEditor').busy, true); assert.equal(app.writes.length, 2);
  assert.deepEqual(app.writes[1], { name: 'savePlan', input: plain(edited) });
  release(); await flush(); tree = app.render(); one(tree, 'TrainHome');
  assert.equal(named(tree, 'WorkoutPlanEditor').length, 0);
});

test('Today edit hands the exact plan to its owning tab and consumes the explicit edit intent only once', async () => {
  for (const kind of ['workout', 'meal']) {
    const app = workspaceHarness('today'); app.fixture.plans[0].kind = kind;
    const today = one(await app.load(), 'TodayHome'); today.onItem(today.items[0]);
    button(app.render(), 'Edit this plan').onPress();
    const tab = kind === 'workout' ? 'train' : 'meals', route = '/' + tab;
    assert.deepEqual(app.routes, [{ name: 'navigate', href: { pathname: route, params: { plan_id: 'synthetic-plan', section: 'edit' } } }]);
    assert.deepEqual(app.writes, []);
    const destination = workspaceHarness(tab, { selectedPlanId: 'synthetic-plan', initialSection: 'edit' });
    destination.fixture.plans[0].kind = kind;
    const editorName = kind === 'workout' ? 'WorkoutPlanEditor' : 'MealPlanEditor';
    const editor = one(await destination.load(), editorName);
    assert.equal(editor.initial.id, 'synthetic-plan'); assert.equal(editor.initial.version, 2);
    editor.onCancel(); assert.deepEqual(destination.routes, [{ name: 'replace', href: route }]);
    assert.equal(named(await destination.load(), editorName).length, 0, 'refresh cannot reopen a consumed edit request');
    assert.deepEqual(destination.writes, []);
  }
});

test('an explicit edit route never opens a deleted workout plan', async () => {
  const app = workspaceHarness('train', { selectedPlanId: 'synthetic-plan', initialSection: 'edit' });
  app.fixture.plans[0].deleted_at = '2026-10-11T12:00:00Z';
  const tree = await app.load(); one(tree, 'TrainHome');
  assert.equal(named(tree, 'WorkoutPlanEditor').length, 0); assert.deepEqual(app.writes, []);
});

test('Today food recording targets today while planning routes to Train or a prefilled coach draft, without saving', async () => {
  const app = workspaceHarness('today'); const deck = one(await app.load(), 'TodayHome');
  assert.equal(deck.date, TODAY);
  deck.onLogMeal(); deck.onPlan(); deck.onAskCoach();
  assert.deepEqual(app.routes.slice(0, 2), [{ name: 'push', href: { pathname: '/nutrition', params: { section: 'search', context: 'day', date: TODAY } } }, { name: 'navigate', href: '/train' }]);
  assert.equal(app.routes[2].href.pathname, '/'); assert.equal(app.routes[2].href.params.intent, ''); assert.match(app.routes[2].href.params.draft, /first seven-day plan starting 2026-10-12/); assert.match(app.routes[2].href.params.draft, /Clarify any missing injury restrictions/);
  assert.deepEqual(app.writes, []);
});

test('check-in writes only on explicit save; removed move-break entries stay absent', async () => {
  const app = workspaceHarness('today'); let tree = await app.load();
  one(tree, 'CheckInCard').onCheckIn(4); await flush();
  assert.deepEqual(app.writes, [{ name: 'checkIn', input: 4 }]);
  assert.equal(app.resyncs,1,'a saved check-in immediately suppresses the reward-day reminder');
  tree = app.render(); assert.equal(named(tree, 'MoveBreak').length, 0);
  assert(!flatten(tree).some(node => node.props?.accessibilityLabel === 'More records & review'));
  assert(!flatten(tree).some(node => node.props?.accessibilityLabel === 'Start a 5-minute move break'));
  assert.equal(app.writes.length, 1);
});

test('Today embeds check-in above its cards and confirms it without unmounting the daily view for a refresh', async () => {
  const app = workspaceHarness('today'); let tree = await app.load();
  const card = named(tree, 'CheckInCard')[0];
  assert.equal(card.type, 'CheckInCard'); assert.equal(card.props.compact, true); assert.notEqual(card.props.hideAfterSuccess, true);
  const release = app.holdWrite('checkIn');
  const save = card.props.onCheckIn(4);
  tree = app.render(); assert.equal(one(tree, 'TodayHome').ready, true);
  assert.equal(one(tree, 'CheckInCard').busy, true);
  assert.equal(one(tree, 'CheckInCard').checkedInToday, false);
  release(); assert.equal(await save, true);
  tree = app.render(); assert.equal(one(tree, 'TodayHome').ready, true);
  assert.equal(one(tree, 'CheckInCard').todayEnergy, 4);
  assert.equal(app.loadCalls, 1, 'full loading replacement must not interrupt the card animation');
});

test('failed check-in remains unconfirmed and exposes retry through the same card callback', async () => {
  const app = workspaceHarness('today'); let tree = await app.load();
  app.failWrite('checkIn');
  assert.equal(await one(tree, 'CheckInCard').onCheckIn(3), false);
  tree = app.render(); assert.equal(one(tree, 'CheckInCard').checkedInToday, false);
  assert.equal(one(tree, 'CheckInCard').busy, false); assert.equal(app.resyncs, 0);
  app.failWrite('checkIn', false);
  assert.equal(await one(tree, 'CheckInCard').onCheckIn(3), true);
  assert.equal(one(app.render(), 'CheckInCard').todayEnergy, 3);
});

test('repeated daily coach requests get distinct mounts and clear a previous plan focus without sending', async () => {
  const app = workspaceHarness('today'); const deck = one(await app.load(), 'TodayHome');
  let params;
  const routeState = hooks();
  const ChatRoute = evaluate('../src/app/(main)/(tabs)/index.tsx', {
    react: routeState.react, 'expo-router': { useLocalSearchParams: () => params },
    '../../../features/coach/CoachScreen': { __esModule: true, default: 'CoachScreen' },
    '../../../components/navigation/TabScreenFrame': { TabScreenFrame: 'TabScreenFrame' },
    '../../../lib/i18n': i18n,
  }).default;
  const keys = [];
  for (let i = 0; i < 2; i++) {
    deck.onSmallerStep(); params = app.routes.at(-1).href.params;
    const coach = one(routeState.render(ChatRoute), 'CoachScreen');
    assert.equal(coach.initialFocusPlanId, '');
    assert.match(coach.initialDraft, /smaller step/);
    keys.push(coach.key);
  }
  assert.notEqual(keys[0], keys[1], 'second explicit entry must restore the starter draft after a prior send');
  const stable = one(routeState.render(ChatRoute), 'CoachScreen').key;
  assert.equal(stable, keys[1], 'ordinary rerenders must not replace an edited draft');
  assert.deepEqual(app.writes, []);
});

test('Today prioritizes the goal and day plan without the removed log-and-reflect disclosure', async () => {
  const app = workspaceHarness('today'); app.fixture.profile = { ...onboarding.profileDraftFromAnswers({...onboarding.freshAnswers(),goal:'build strength and fitness',obstacle:'Low energy',support:'Room to adapt'},onboardingDraft.emptyDraft), updated_at: '2026-10-20T12:00:00Z' }; let tree = await app.load();
  const deck = one(tree, 'TodayHome');
  assert.equal(deck.goal, 'build strength and fitness');
  assert.equal(named(tree, 'TodayInsights').length, 0);
  assert.equal(named(tree, 'NutritionSummaryCard').length, 0);
  assert(flatten(tree).findIndex(node => node.type === 'TodayHome') < flatten(tree).findIndex(node => node.type === 'CheckInCard'));
  deck.onSmallerStep();
  assert.deepEqual(app.routes[0], { name: 'navigate', href: { pathname: '/', params: { intent: 'lighter_today', draft: '', focus_plan_id: '', launch: 'new-synthetic-plan' } } });
  assert.deepEqual(app.writes, []);
  assert(!flatten(tree).some(node => node.props?.accessibilityLabel === 'More records & review'));
  assert(!flatten(tree).some(node => node.props?.accessibilityLabel === 'Start a 5-minute move break'));
  one(tree, 'JournalCard');
  assert.deepEqual(app.writes, []);
});

test('selecting a different weekly date affects new meal plans and food planning but never creates a record itself', async () => {
  const app = workspaceHarness('meals');
  one(await app.load(), 'MealsHome').onDate('2026-10-18');
  let tree = app.render();
  const meals = one(tree, 'MealsHome'); assert.equal(meals.date, '2026-10-18');
  meals.onAddFood(meals.date);
  assert.deepEqual(app.routes[0].href.params, { section: 'search', context: 'plan', date: '2026-10-18' });
  meals.onPlanMeal('2026-10-18');
  tree = app.render();
  assert.equal(one(tree, 'MealPlanEditor').defaultDate, '2026-10-18');
  assert.equal(one(tree, 'MealPlanEditor').initial.version, 0);
  assert.equal(named(tree, 'MealsHome').length, 0);
  assert.deepEqual(app.writes, []);
});

test('Today checkmark writes the exact item/date only after a press and duplicate presses share operation guard', async () => {
  const app = workspaceHarness('today'); const agenda = one(await app.load(), 'TodayHome');
  const row = agenda.items[0];
  assert.deepEqual(app.writes, []);
  agenda.onComplete(row); agenda.onComplete(row); await flush();
  assert.deepEqual(app.writes, [{ name: 'saveProgress', input: { plan_id: row.plan.id, plan_version: 2, item_index: 0, status: 'done', local_date: TODAY } }]);
  assert.equal(app.resyncs,1,'completed training refreshes reminder eligibility once');
});

test('Meals and Today record eaten intake then immediately display the confirmed completion', async () => {
  for (const tab of ['meals','today']) {
    const app=workspaceHarness(tab);app.fixture.plans=[{...plan([item('Lunch')]),kind:'meal'}];
    const screen=one(await app.load(),tab==='meals'?'MealsHome':'TodayHome');
    const press=tab==='meals'?screen.onMarkEaten:screen.onComplete;
    press(screen.items[0]);press(screen.items[0]);await flush();
    assert.equal(app.writes.length,1);assert.equal(app.writes[0].name,'mealIntake');
    assert.deepEqual(app.writes[0].input.progress,{plan_id:'synthetic-plan',plan_version:2,item_index:0,local_date:TODAY,status:'done'});
    assert.equal(one(app.render(),tab==='meals'?'MealsHome':'TodayHome').items[0].progress.status,'done');
  }
});

test('starting a subset preserves original plan item indices but records actual execution on today', async () => {
  const app=workspaceHarness('train');const screen=one(await app.load(),'TrainHome');
  screen.onStart([screen.items[1]]);
  assert.deepEqual(plain(app.writes[0].value.source),{planId:'synthetic-plan',planVersion:2,localDate:TODAY,planItemMap:{'exercise-0':1}});
  assert.deepEqual(app.routes.at(-1),{name:'push',href:'/workout'});
  const other={...screen.items[0],plan:{...screen.items[0].plan,id:'another-plan'}};
  screen.onStart([screen.items[0],other]);assert.deepEqual(plain(app.writes.at(-1).value.source),{planId:'synthetic-plan',planVersion:2,localDate:TODAY,planItemMap:{'exercise-0':0}});
  assert.equal(app.writes.at(-1).value.routine.exercises.length,1,'separate plans launch separate linked sessions');
});

test('central workout launch sends historical rows to their own Journal date before resuming an active draft', async () => {
  const app=workspaceHarness('train');app.fixture.plans=[plan([item('Today lift'),item('Past walk','2026-10-10')])];app.fixture.workoutDraft={id:'active'};
  const screen=one(await app.load(),'TrainHome');screen.onStart([screen.items[0],screen.items[1]]);
  assert.deepEqual(app.routes,[{name:'navigate',href:{pathname:'/me',params:{section:'journal',date:'2026-10-10',launch:'new-synthetic-plan'}}}]);
  assert.deepEqual(app.writes,[]);
});

test('central workout launch filters rest and exact settled marks, preserving pending original indices', async () => {
  const app=workspaceHarness('train');app.fixture.plans=[plan([{...item('Rest day'),minutes:0,exercise:null},item('Done lift'),item('Pending walk'),item('Skipped lift')])];
  app.fixture.progress=[1,3].map(index=>({id:`mark-${index}`,plan_id:'synthetic-plan',plan_version:2,item_index:index,local_date:TODAY,status:index===1?'done':'skipped',updated_at:`${TODAY}T12:00:00Z`}));
  const screen=one(await app.load(),'TrainHome');screen.onStart(screen.items);
  assert.equal(app.writes.length,1);assert.deepEqual(plain(app.writes[0].value.source.planItemMap),{'exercise-0':2});
  assert.equal(app.writes[0].value.routine.exercises.length,1);
  app.writes.length=0;app.routes.length=0;screen.onStart([screen.items[1]]);
  assert.equal(app.writes.length,0);assert(!app.routes.some(route=>route.href==='/workout'));
  app.fixture.workoutDraft={id:'another-draft'};const refreshed=one(app.render(),'TrainHome');app.routes.length=0;refreshed.onStart([refreshed.items[0]]);
  assert(!app.routes.some(route=>route.href==='/workout'),'rest-only launch cannot resume an unrelated workout');
});

test('historical and completed movement detail offers Journal rather than a start or resume button',async()=>{
 for(const past of [true,false]){
  const date=past?'2026-10-10':TODAY,app=workspaceHarness('train',{initialDate:date});app.fixture.plans=[plan([item('Recorded walk',date)])];app.fixture.workoutDraft={id:'another'};
  if(!past)app.fixture.progress=[{id:'done',plan_id:'synthetic-plan',plan_version:2,item_index:0,local_date:TODAY,status:'done',updated_at:`${TODAY}T12:00:00Z`}];
  const screen=one(await app.load(),'TrainHome');screen.onItem(screen.items[0]);const tree=app.render();
  assert(!named(tree,'Button').some(node=>/^(Start this movement|Continue workout)$/.test(node.props.title)));
  const journal=named(tree,'Button').find(node=>node.props.title.includes('Journal'));assert(journal);journal.props.onPress();
  assert.deepEqual(app.routes.at(-1).href,{pathname:'/me',params:{section:'journal',date,launch:'new-synthetic-plan'}});assert.deepEqual(app.writes,[]);
 }
});

test('Today and Train history links preserve dates and Me passes the requested day into Journal',async()=>{
 for(const tab of ['today','train']){
  const app=workspaceHarness(tab),screen=one(await app.load(),tab==='today'?'TodayHome':'TrainHome');
  assert.equal(screen.todayDate,TODAY);screen.onHistory('2026-09-28');
  assert.deepEqual(app.routes[0].href,{pathname:'/me',params:{section:'journal',date:'2026-09-28',launch:'new-synthetic-plan'}});
  screen.onHistory('2026-09-28');
  assert.equal(app.routes[1].href.params.date,'2026-09-28');
  assert.notEqual(app.routes[1].href.params.launch,app.routes[0].href.params.launch,'each explicit same-day history entry resets Journal selection');
 }
 const me=workspaceHarness('me',{initialDate:'2026-09-28',initialSection:'journal'}),tree=await me.load();
 assert.equal(one(tree,'JournalCalendar').initialDate,'2026-09-28');
 assert.equal(one(tree,'JournalCalendar').key,'2026-09-28');
 const today=workspaceHarness('today'),openJournal=one(await today.load(),'JournalCard');openJournal.onPress();openJournal.onPress();
 assert.deepEqual(today.routes[0].href,{pathname:'/me',params:{section:'journal',date:TODAY,launch:'new-synthetic-plan'}});
 assert.notEqual(today.routes[0].href.params.launch,today.routes[1].href.params.launch);
});

test('recovery support follows confirmed energy and exact pending movement, excluding rest notes and old-day marks',async()=>{
 const app=workspaceHarness('today');app.fixture.plans=[plan([{...item('Rest day'),minutes:0,exercise:null}])];
 let tree=await app.load();assert.equal(one(tree,'CheckInCard').workout,null);assert.equal(one(tree,'RecoverySupport').hasTraining,false);
 assert.equal(one(tree,'RecoverySupport').energy,null);const release=app.holdWrite('checkIn');const save=one(tree,'CheckInCard').onCheckIn(2);
 assert.equal(one(app.render(),'RecoverySupport').energy,null);release();assert.equal(await save,true);
 assert.equal(one(app.render(),'RecoverySupport').energy,2);assert.equal(app.writes.filter(write=>write.name!=='checkIn').length,0);
 const active=workspaceHarness('today');active.fixture.plans=[plan([item('Current walk')])];active.fixture.todayEnergy=1;
 active.fixture.progress=[{id:'old',plan_id:'synthetic-plan',plan_version:2,item_index:0,local_date:'2026-10-11',status:'done',updated_at:`${TODAY}T12:00:00Z`}];
 tree=await active.load();assert.equal(one(tree,'RecoverySupport').hasTraining,true,'a different local day cannot settle today’s training');
});

test('an existing completion opens full plan review and cannot silently overwrite its date or lose item indexes', async () => {
  const app = workspaceHarness('today'); const agenda = one(await app.load(), 'TodayHome');
  const row = { ...agenda.items[1], progress: { id: 'previous', status: 'partial', local_date: '2026-10-11' } };
  agenda.onComplete(row);
  const review = one(app.render(), 'PlanProgressView');
  assert.equal(review.plan.id, row.plan.id);
  assert.equal(review.plan.structured_payload.items.length, 2);
  assert.equal(review.plan.structured_payload.items[1].label, 'Tomorrow walk');
  assert.equal(typeof review.onSave, 'function');
  assert.deepEqual(app.writes, []);
});

test('a failed dashboard refresh cannot present retained old plans as a ready day or week', async () => {
  for (const [tab, surface] of [['today', 'TodayHome'], ['meals', 'MealsHome'], ['train', 'TrainHome']]) {
    const app = workspaceHarness(tab); await app.load(); app.failLoad(); const tree = await app.load();
    assert.equal(one(tree, surface).ready, false);
    assert.deepEqual(app.writes, []);
  }
});

test('returning to a recovered dashboard clears the old load failure and the deck exposes a retry after failure', async () => {
  const app = workspaceHarness('today');
  await app.load(); app.failLoad();
  const failed = await app.load();
  assert.equal(one(failed, 'TodayHome').loadFailed, true);
  assert.equal(typeof one(failed, 'TodayHome').onRetry, 'function');
  assert(named(failed, 'Message').some(node => node.props.error && node.props.text === 'Synthetic network error'));
  app.failLoad(false);
  const recovered = await app.load();
  assert.equal(one(recovered, 'TodayHome').ready, true);
  assert.equal(one(recovered, 'TodayHome').loadFailed, false);
  assert(!named(recovered, 'Message').some(node => node.props.error && node.props.text === 'Synthetic network error'));
  assert.deepEqual(app.writes, []);
});

test('planning a particular meal slot preserves it in both the editor and food-search route', async () => {
  const app = workspaceHarness('meals');
  const meals = one(await app.load(), 'MealsHome');
  meals.onAddFood('2026-10-18', 'dinner');
  assert.deepEqual(app.routes[0].href.params, { section: 'search', context: 'plan', date: '2026-10-18', slot: 'dinner' });
  meals.onPlanMeal('2026-10-18', 'lunch');
  const editor = one(app.render(), 'MealPlanEditor');
  assert.equal(editor.defaultDate, '2026-10-18');
  assert.equal(editor.defaultSlot, 'lunch');
  assert.deepEqual(app.writes, []);
});

test('old Journal and Plans links redirect to the new tabs, and tab routes preserve requested plan/section/date', () => {
  for (const form of ['meal', 'activity', 'unknown', undefined]) {
    const state = hooks(); const dependencies = { react: state.react, 'expo-router': { useLocalSearchParams: () => ({ form }), Redirect: 'Redirect' }, '../../../features/Workspace': { __esModule: true, default: 'Workspace' }, '../../lib/journal-data': calendar };
    const Journal = evaluate('../src/app/(main)/journal.tsx', dependencies).default;
    const result = state.render(Journal, {});
    if (form === 'meal' || form === 'activity') assert.deepEqual(plain(result.props.href), { pathname: '/today', params: { form } });
    else assert.deepEqual(plain(result.props.href), { pathname: '/me', params: { section: 'journal', date: TODAY } });
    const Today = evaluate('../src/app/(main)/(tabs)/today.tsx', dependencies).default;
    assert.equal(state.render(Today, {}).props.initialForm, form === 'meal' || form === 'activity' ? form : null);
  }
  for (const [params, pathname] of [[{ plan_id: 'chosen-plan', section: 'nutrition' }, '/meals'], [{ section: 'shopping' }, '/meals'], [{ plan_id: 'chosen-plan', section: 'progress' }, '/train'], [{}, '/train']]) {
    const state = hooks();
    const Plans = evaluate('../src/app/(main)/plans.tsx', { react: state.react, 'expo-router': { useLocalSearchParams: () => params, Redirect: 'Redirect' } }).default;
    assert.deepEqual(plain(state.render(Plans, {}).props.href), { pathname, params });
  }
  const state = hooks();
  const Meals = evaluate('../src/app/(main)/(tabs)/meals.tsx', { react: state.react, 'expo-router': { useLocalSearchParams: () => ({ plan_id: 'chosen-plan', section: 'shopping', date: '2026-10-18' }) }, '../../../features/Workspace': { __esModule: true, default: 'Workspace' } }).default;
  const result = state.render(Meals, {});
  assert.equal(result.props.tab, 'meals'); assert.equal(result.props.selectedPlanId, 'chosen-plan'); assert.equal(result.props.initialSection, 'shopping'); assert.equal(result.props.initialDate, '2026-10-18');
});

test('Today workout start includes remaining same-day items only; rendering never completes a task', () => {
  const state = hooks(); const started = []; const completed = [];
  const { TodayAgenda } = evaluate('../src/components/TodayAgenda.tsx', { react: state.react, 'react-native': native, '../lib/plan-dashboard': dashboard, '../lib/i18n': i18n, '../theme': theme, './DailyPlanDashboard': { DailyItemRow: 'DailyItemRow' }, './ui': ui });
  const fixture = plan([item('done'), item('skipped'), item('partial'), item('old mark'), item('unmarked'), item('tomorrow', '2026-10-13')]);
  const marks = ['done', 'skipped', 'partial', 'done'].map((status, index) => ({ plan_id: fixture.id, plan_version: fixture.version, item_index: index, status, local_date: index === 3 ? '2026-10-11' : TODAY, updated_at: '2026-10-12T12:00:00Z' }));
  const rows = dashboard.scheduledItems([fixture], [], marks);
  const props = { items: rows, date: TODAY, ready: true, busy: false, workoutReady: true, onItem() {}, onComplete: row => completed.push(row), onStart: rows => started.push(rows), onPlan() {}, onLogMeal() {}, onFoodDiary() {}, onUnplannedWorkout() {}, nutrition: null };
  let tree = state.render(TodayAgenda, props);
  assert.deepEqual(started, []); assert.deepEqual(completed, []);
  button(tree, 'Start today’s workout').onPress();
  assert.deepEqual(plain(started[0].map(row => row.item.label)), ['partial', 'old mark', 'unmarked']);
  const firstRow = named(tree, 'DailyItemRow')[0];
  firstRow.props.trailing.props.onPress();
  assert.equal(completed.length, 1);
  tree = state.render(TodayAgenda, { ...props, ready: false });
  assert.equal(named(tree, 'DailyItemRow').length, 0);
  assert(!named(tree, 'Button').some(node => node.props.title === 'Start today’s workout'));
});

test('sleep planning only shows target and education, while fixed-day logging preserves explicit save', () => {
  const state = hooks(); const saves = [];
  const { SleepBoard, SleepLogForm } = evaluate('../src/components/SleepBoard.tsx', { react: state.react, 'react-native': native, '../lib/i18n': i18n, '../lib/journal-data': calendar, './ui': ui, '../theme': theme, './SleepResources': { SleepResources: 'SleepResources' }, './HealthPrivacyPreferences': { HealthCollectionGate: 'HealthCollectionGate' } });
  const tree = state.render(SleepBoard, { planningOnly: true, profile: null, records: [], busy: false, onTarget: async value => { saves.push(value); return true; }, onLog: async value => { saves.push(value); return true; } });
  button(tree, 'Set sleep target'); one(tree, 'SleepResources');
  assert(!named(tree, 'Button').some(node => node.props.title === '+ Record sleep'));
  assert.deepEqual(saves, []);
  const logging = hooks();
  const Form = evaluate('../src/components/SleepBoard.tsx', { react: logging.react, 'react-native': native, '../lib/i18n': i18n, '../lib/journal-data': calendar, './ui': ui, '../theme': theme, './SleepResources': { SleepResources: 'SleepResources' }, './HealthPrivacyPreferences': { HealthCollectionGate: 'HealthCollectionGate' } }).SleepLogForm;
  const formTree = logging.render(Form, { fixedDate: true, initialDate: TODAY, records: [{ local_date: TODAY, hours: 7, quality: 'good' }], busy: false, onCancel() {}, onSave: async value => { saves.push(plain(value)); return true; } });
  assert.equal(named(formTree, 'Field').find(node => node.props.label.startsWith('Wake-up')).props.disabled, true);
  button(formTree, 'Save sleep record').onPress();
  assert.deepEqual(saves, [{ local_date: TODAY, hours: 7, quality: 'good' }]);
  assert.equal(typeof SleepLogForm, 'function');
});

test('workout editor dates only newly added rows and preserves an existing exercise prescription until explicit save', () => {
  const state = hooks(); const saved = [];
  const { WorkoutPlanEditor } = evaluate('../src/components/WorkoutPlanEditor.tsx', { react: state.react, 'react-native': native, '../../../shared/exercises': { exerciseCatalog: { catalogVersion: 'synthetic-v1' }, findExercise: () => null }, '../lib/workout-editor': workoutEditor, '../lib/journal-data': calendar, '../lib/i18n': i18n, './ExerciseCatalog': { ExerciseCatalog: 'ExerciseCatalog', ExerciseReferenceDetails: 'ExerciseReferenceDetails' }, './ui': ui, '../theme': theme, './MotionPressable': { MotionPressable: 'Pressable' }, '../lib/workouts-api': {}, '../lib/workout-defaults': {}, '../lib/session': { useSession: () => ({ session: null }) }, './WorkoutLoadField': { WorkoutLoadField: 'WorkoutLoadField' }, './WorkoutLoadSetup': { WorkoutLoadSetup: 'WorkoutLoadSetup' }, '../lib/workout-load-presentation': {} });
  const initial = plan([item('Original row', '2026-10-11')]);
  initial.structured_payload.items[0].exercise = { exercise_id: 'synthetic-old-exercise', catalog_version: 'older-version', sets: 3, reps: 8, rest_seconds: 60, load_kg: 20, side: null };
  const before = plain(initial);
  const props = { initial, defaultDate: '2026-10-18', busy: false, onSave: value => saved.push(plain(value)), onCancel() {} };
  let tree = state.render(WorkoutPlanEditor, props);
  button(tree, '+ Rest / custom activity').onPress();
  tree = state.render(WorkoutPlanEditor, props);
  assert.deepEqual(saved, []);
  const save = button(tree, 'Save my plan'); assert.equal(save.disabled, false); save.onPress();
  assert.deepEqual(saved[0].structured_payload.items.map(row => row.day), ['2026-10-11', '2026-10-18']);
  assert.deepEqual(saved[0].structured_payload.items[0].exercise, before.structured_payload.items[0].exercise);
  assert.deepEqual(plain(initial), before);
});

test('meal editor retains existing dates and legacy notes; selected date applies only to new rows with invalid-date fallback', () => {
  const recipes = evaluate('../../shared/recipes.ts');
  const nutrition = evaluate('../../shared/nutrition.ts');
  const helper = evaluate('../src/lib/meal-editor.ts', { '../../../shared/recipes': recipes });
  for (const defaultDate of ['2026-10-18', '2026-02-30']) {
    const state = hooks(); const saved = [];
    const { MealPlanEditor } = evaluate('../src/components/MealPlanEditor.tsx', { react: state.react, 'react-native': native, '../../../shared/nutrition': nutrition, '../../../shared/recipes': recipes, '../lib/meal-editor': helper, '../lib/meal-slots': slots, '../lib/journal-data': calendar, '../lib/i18n': i18n, './RecipeIngredientPicker': { RecipeIngredientPicker: 'RecipeIngredientPicker' }, './ui': ui, '../theme': theme, './MotionPressable': { MotionPressable: 'Pressable' } });
    const initial = { ...plan([item('Original meal', '2026-10-11')]), kind: 'meal' };
    const props = { initial, defaultDate, busy: false, onSave: value => saved.push(plain(value)), onCancel() {} };
    let tree = state.render(MealPlanEditor, props);
    assert.deepEqual(saved, []);
    const save = button(tree, 'Save meal plan'); assert.equal(save.disabled, false); save.onPress();
    assert.equal(saved[0].structured_payload.items[0].day, '2026-10-11');
    assert.equal(saved[0].structured_payload.items[0].details, initial.structured_payload.items[0].details);
    button(tree, '+ Add meal').onPress(); tree = state.render(MealPlanEditor, props);
    assert.equal(named(tree, 'Field').find(node => node.props.label === 'Date or day (YYYY-MM-DD)').props.value, defaultDate === '2026-02-30' ? TODAY : defaultDate);
    assert.equal(saved.length, 1);
  }
});

test('a new meal begins in its requested slot while editing existing meals preserves their stored slot', () => {
  const recipes = evaluate('../../shared/recipes.ts');
  const nutrition = evaluate('../../shared/nutrition.ts');
  const helper = evaluate('../src/lib/meal-editor.ts', { '../../../shared/recipes': recipes });
  for (const existing of [false, true]) {
    const state = hooks();
    const { MealPlanEditor } = evaluate('../src/components/MealPlanEditor.tsx', { react: state.react, 'react-native': native, '../../../shared/nutrition': nutrition, '../../../shared/recipes': recipes, '../lib/meal-editor': helper, '../lib/meal-slots': slots, '../lib/journal-data': calendar, '../lib/i18n': i18n, './RecipeIngredientPicker': { RecipeIngredientPicker: 'RecipeIngredientPicker' }, './ui': ui, '../theme': theme, './MotionPressable': { MotionPressable: 'Pressable' } });
    const initial = existing ? { ...plan([item('Existing breakfast')]), kind: 'meal' } : { id: 'new-meal', version: 0, title: '', instructions: '', kind: 'meal' };
    if (existing) initial.structured_payload.items[0].recipe = { schema_version: 1, mode: 'out', slot: 'Breakfast', source: 'manual', servings: 1, portion_servings: 1, ingredients: [], steps: [], notes: 'Synthetic cafe' };
    const props = { initial, defaultDate: TODAY, defaultSlot: 'dinner', busy: false, onSave() {}, onCancel() {} };
    let tree = state.render(MealPlanEditor, props);
    if (existing) flatten(tree).find(node => node.type === 'Pressable' && node.props.accessibilityState?.expanded === false).props.onPress();
    else button(tree, '+ Add meal').onPress();
    tree = state.render(MealPlanEditor, props);
    assert.equal(named(tree, 'Field').find(node => node.props.label === 'Meal of the day').props.value, existing ? 'Breakfast' : 'Dinner');
  }
});

test('retained meal-plan completion is available on demand and deep-linked review never saves on open', async () => {
  const app = workspaceHarness('meals', { selectedPlanId: 'synthetic-plan' });
  app.fixture.plans = [{ ...plan([item('Past lunch', '2026-10-10')]), kind: 'meal' }];
  let tree = await app.load();
  assert.equal(named(tree, 'PlanProgressView').length, 0);
  const action = flatten(tree).find(node => node.props?.title === 'Correct completion records');
  assert(action); assert.equal(action.props.disabled, false); action.props.onPress();
  tree = app.render(); const review = one(tree, 'PlanProgressView');
  assert.equal(review.plan.structured_payload.items[0].day, '2026-10-10');
  assert.equal(typeof review.onSave, 'function'); assert.equal(typeof review.onClear, 'function');
  assert.deepEqual(app.writes, []);
  const linked = workspaceHarness('meals', { selectedPlanId: 'synthetic-plan', initialSection: 'progress' });
  linked.fixture.plans = app.fixture.plans;
  one(await linked.load(), 'PlanProgressView');
  assert.deepEqual(linked.writes, []);
  await review.onSave({ plan_id: 'synthetic-plan', plan_version: 2, item_index: 0, local_date: '2026-10-10', status: 'partial' });
  assert.deepEqual(app.writes, [{ name: 'saveProgress', input: { plan_id: 'synthetic-plan', plan_version: 2, item_index: 0, local_date: '2026-10-10', status: 'partial' } }]);
});

test('deleted selected plans do not expose completion editing even through a progress deep link', async () => {
  const app = workspaceHarness('train', { selectedPlanId: 'synthetic-plan', initialSection: 'progress' });
  app.fixture.plans[0].deleted_at = '2026-10-11T12:00:00Z';
  const tree = await app.load();
  assert.equal(named(tree, 'PlanProgressView').length, 0);
  assert(!flatten(tree).some(node => node.props?.title === 'Correct completion records'));
  assert.deepEqual(app.writes, []);
});

test('confirmed manual plan saves stay successful when the follow-up read fails', async () => {
  const app=workspaceHarness('meals',{selectedPlanId:'synthetic-plan'});app.fixture.plans[0].kind='meal';let tree=await app.load();
  flatten(tree).find(node=>node.props?.title==='Edit').props.onPress();
  tree=app.render();app.failLoad();one(tree,'MealPlanEditor').onSave(app.fixture.plans[0]);await flush();tree=app.render();
  assert.equal(app.writes.length,1);assert.equal(app.writes[0].name,'savePlan');
  assert.equal(named(tree,'MealPlanEditor').length,0);
  const receipt=named(tree,'Message').find(node=>node.props.text?.startsWith('Saved successfully.'));
  assert(receipt);assert.equal(receipt.props.error,false);
});

test('repeated saved-plan adjustments start fresh focused drafts and clear prior coach intents', async () => {
  const app=workspaceHarness('meals',{selectedPlanId:'synthetic-plan'});app.fixture.plans[0].kind='meal';const tree=await app.load();
  const adjust=flatten(tree).find(node=>node.props?.title==='Adjust with coach').props;
  adjust.onPress();adjust.onPress();
  assert.equal(app.routes.length,2);
  for(const route of app.routes){assert.equal(route.href.params.focus_plan_id,'synthetic-plan');assert.equal(route.href.params.draft,'');assert.equal(route.href.params.intent,'');}
  assert.notEqual(app.routes[0].href.params.launch,app.routes[1].href.params.launch);
  assert.deepEqual(app.writes,[]);
});

test('Journal presents actual workout records without plan-management navigation or unrelated health queries', async () => {
  const state = hooks(); let focus; const reads = [];
  const { JournalCalendar } = evaluate('../src/components/JournalCalendar.tsx', {
    react: state.react, 'react-native': native,
    './navigation/NavigationSymbol': { NavigationSymbol: 'NavigationSymbol' }, './MotionPressable': { MotionPressable: 'Pressable' },
    'expo-router': { useFocusEffect: callback => { focus = callback; } },
    '../lib/workouts-api': { loadWorkoutHistoryRange: async (from, to) => { reads.push([from, to]); return []; } },
    '../lib/i18n': i18n, '../lib/journal-data': calendar,
    './ui': ui, './JournalWorkoutDetails': { JournalWorkoutDetails: 'JournalWorkoutDetails' }, '../theme': theme,
  });
  const props = { plans: [plan()], progress: [], progressReady: true, refreshKey: 0, busy: false, onSleep: async () => true, schedules: [] };
  state.render(JournalCalendar, props); focus(); await flush();
  const tree = state.render(JournalCalendar, props);
  assert.deepEqual(reads, [[TODAY.slice(0, 7) + '-01', TODAY]]);
  assert.equal(one(tree, 'JournalWorkoutDetails').rows.length, 0);
  assert.equal(named(tree, 'PlanProgressView').length, 0);
  assert(!named(tree, 'Button').some(node => /Review current plan completion/.test(node.props.title)));
});
test('optional health storage off blocks new sleep, targets and check-ins while keeping review and target removal', async () => {
  const me = workspaceHarness('me', { initialSection: 'recovery' }); me.fixture.healthStorage = false;
  let tree = await me.load();
  assert.equal(named(tree, 'JournalCalendar').length, 0, 'recovery does not expand the workout journal');
  assert.equal(await one(tree, 'SleepBoard').onLog({ local_date: TODAY, hours: 7, quality: null }), false);
  tree = me.render();
  assert.equal(await one(tree, 'SleepBoard').onTarget(8), false);
  assert.equal(me.writes.length, 0);
  assert.equal(await one(me.render(), 'SleepBoard').onTarget(null), true);
  assert.equal(me.writes.filter(row => row.name === 'savePreferences').length, 1);
  const today = workspaceHarness('today'); today.fixture.healthStorage = false; tree = await today.load();
  assert.equal(named(tree, 'CheckInCard').length, 0);
  button(tree, 'Review privacy choices').onPress();
  assert.deepEqual(today.routes.at(-1), { name: 'push', href: '/preferences' });
  assert.equal(today.writes.length, 0);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import ts from 'typescript';
import { catalog, readMobile, mobileModule, feedbackModule, exercisesModule, presentationModule, moduleUrl } from './helpers/workout-modules.mjs';
import { readFileSync } from 'node:fs';

const engine = await import(mobileModule('src/lib/workout-engine.ts'));
const awaitDefaults = await import(mobileModule('src/lib/workout-defaults.ts'));
const privacy = await import(moduleUrl(readFileSync(new URL('../../shared/health-privacy.ts',import.meta.url),'utf8')));
const feedback = await import(feedbackModule), exercises = await import(exercisesModule), presentation = await import(presentationModule);
const owner = '11111111-1111-4111-8111-111111111111', otherOwner = '22222222-2222-4222-8222-222222222222';
const sessionId = '33333333-3333-4333-8333-333333333333', eventId = '44444444-4444-4444-8444-444444444444';
const now = Date.parse('2026-11-25T18:00:00Z');
const metadata = { basis: 'per_dumbbell', source: 'user', equipmentId: 'dumbbells', equipmentInstance: null, historySessionId: null, guidance: 'Confirmed actual 4 kg per dumbbell.' };
const set = (id, patch = {}) => ({ id, kind: 'working', reps: 8, weightKg: 4, durationSeconds: null, restSeconds: 30, completed: false, load: { ...metadata }, ...patch });
function draft() {
  const routine = { id: sessionId, user_id: owner, title: 'Synthetic workout', note: '', version: 0, deleted_at: null, created_at: '', updated_at: '',
    exercises: [{ id: 'row-1', exerciseId: 'dumbbell_biceps_curl', catalogVersion: catalog.catalogVersion, name: 'Dumbbell curl', trainingMode: 'strength', note: '', activeSeconds: 0, energyReferenceId: null,
      sets: [set('source'), set('warm', { kind: 'warmup' }), set('already'), set('target'), set('later')] }] };
  const value = engine.createWorkout(routine, sessionId, owner, now);
  value.exercises[0].sets[0] = set('source', { completed: true, feedback: 'too_light' });
  value.exercises[0].sets[2] = set('already', { completed: true });
  return value;
}
const sourceOf = value => value.exercises[0].sets[0];
const targetOf = value => value.exercises[0].sets.find(row => row.id === 'target');

test('available-weight confirmation updates exactly the next unfinished working set without doubling or completing it', () => {
  const before = draft(), original = structuredClone(before);
  const proposal = engine.proposeWorkoutLoadAdjustment(before, 'row-1', 'source', 5);
  assert.equal(proposal.targetSetId, 'target');
  const after = engine.confirmWorkoutLoadAdjustment(before, proposal, now + 1000);
  assert.equal(targetOf(after).weightKg, 5); assert.equal(targetOf(after).load.basis, 'per_dumbbell');
  assert.equal(targetOf(after).load.source, 'user'); assert.equal(targetOf(after).completed, false);
  assert.deepEqual(sourceOf(after), sourceOf(before));
  for (const id of ['warm', 'already', 'later']) assert.deepEqual(after.exercises[0].sets.find(row => row.id === id), before.exercises[0].sets.find(row => row.id === id));
  assert.deepEqual(before, original);
  assert.throws(() => engine.confirmWorkoutLoadAdjustment(after, proposal, now + 2000), /changed|available weight/);
});

test('stale proposals never retarget, change accounts, cross review or silently apply after source or equipment changes', () => {
  const original = draft(), proposal = engine.proposeWorkoutLoadAdjustment(original, 'row-1', 'source', 5);
  const changes = [
    value => { targetOf(value).completed = true; },
    value => { value.exercises[0].sets = value.exercises[0].sets.filter(row => row.id !== 'target'); },
    value => { targetOf(value).weightKg = 3; },
    value => { sourceOf(value).feedback = 'too_heavy'; },
    value => { sourceOf(value).reps = 9; },
    value => { targetOf(value).load.basis = 'total_external'; },
    value => { value.userId = otherOwner; },
    value => { value.id = eventId; },
    value => { value.status = 'review'; },
    value => { value.submissionPending = true; },
  ];
  for (const change of changes) { const next = structuredClone(original); change(next); assert.throws(() => engine.confirmWorkoutLoadAdjustment(next, proposal, now + 1000)); }
  const advanced = engine.advanceWorkout(original, now + 3000);
  assert.equal(targetOf(engine.confirmWorkoutLoadAdjustment(advanced, proposal, now + 4000)).weightKg, 5, 'clock progress alone does not expire an unchanged proposal');
});

test('direction, unknown basis, pain, zero and machine identity retain their distinct meanings', () => {
  const value = draft();
  for (const kg of [null, NaN, Infinity, -1, 4, 3, 500.01, 5.001]) assert.throws(() => engine.proposeWorkoutLoadAdjustment(value, 'row-1', 'source', kg));
  sourceOf(value).feedback = 'too_heavy';
  assert.equal(engine.proposeWorkoutLoadAdjustment(value, 'row-1', 'source', 0).weightKg, 0);
  for (const kind of ['about_right', 'pain']) { sourceOf(value).feedback = kind; assert.equal(engine.nextWorkoutLoadTarget(value, 'row-1', 'source'), null); }
  sourceOf(value).feedback = 'too_light'; targetOf(value).load = null;
  assert.equal(engine.nextWorkoutLoadTarget(value, 'row-1', 'source'), null);
  const machine = catalog.exercises.find(row => row.equipmentIds.some(id => catalog.equipment.some(gear => gear.id === id && gear.category === 'machine')));
  const machineId = machine.equipmentIds.find(id => catalog.equipment.some(gear => gear.id === id && gear.category === 'machine'));
  const machineDraft = draft(); machineDraft.exercises[0].exerciseId = machine.id;
  for (const row of machineDraft.exercises[0].sets) row.load = { ...metadata, basis: 'machine_stack', equipmentId: machineId, equipmentInstance: null };
  assert.equal(engine.nextWorkoutLoadTarget(machineDraft, 'row-1', 'source'), null);
  for (const row of machineDraft.exercises[0].sets) row.load.equipmentInstance = 'Synthetic machine A';
  assert.equal(engine.nextWorkoutLoadTarget(machineDraft, 'row-1', 'source').id, 'target');
  targetOf(machineDraft).load.equipmentInstance = 'Synthetic machine B';
  assert.equal(engine.nextWorkoutLoadTarget(machineDraft, 'row-1', 'source'), null);
});

test('pain can be journaled unfinished; feedback only annotates matching live snapshots and clears with edits or cloning', () => {
  const value = draft(); sourceOf(value).completed = false; delete sourceOf(value).feedback;
  assert.throws(() => engine.workoutFeedbackInput(value, 'row-1', 'source', 'too_light', eventId));
  const input = engine.workoutFeedbackInput(value, 'row-1', 'source', 'pain', eventId), snapshot = engine.workoutSetSnapshot(sourceOf(value));
  const marked = engine.applyWorkoutFeedback(value, input, snapshot);
  assert.equal(sourceOf(marked).feedback, 'pain'); assert.equal(sourceOf(marked).completed, false);
  const changed = structuredClone(value); sourceOf(changed).weightKg = 3;
  assert.equal(sourceOf(engine.applyWorkoutFeedback(changed, input, snapshot)).feedback, undefined);
  assert.equal(engine.applyWorkoutFeedback({ ...value, submissionPending: true }, input, snapshot).exercises, value.exercises);
  assert.equal(sourceOf(engine.updateWorkoutSet(marked, 'row-1', 'source', { weightKg: 3 }, now)).feedback, null);
  const completed = draft();
  assert.equal(sourceOf(engine.toggleWorkoutSet(completed, 'row-1', 'source', now)).feedback, null);
  const added = engine.addWorkoutSet(marked, 'row-1', 'working', now, () => 'new');
  assert.equal(added.exercises[0].sets.at(-1).feedback, undefined);
  const template = { id: sessionId, user_id: owner, title: 'Template', note: '', version: 0, exercises: marked.exercises.map(row => ({ ...row, sets: row.sets.map(item => ({ ...item, completed: false })) })) };
  assert.equal(sourceOf(engine.createWorkout(template, eventId, owner, now)).feedback, undefined);
});

function evaluate(path, dependencies, suffix = '') {
  const code = ts.transpileModule(readMobile(path), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true } }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(code + suffix, { module, exports: module.exports, Date, setInterval: () => 1, clearInterval() {}, require(name) {
    assert(name in dependencies, 'Unexpected dependency: ' + name); return dependencies[name];
  } });
  return module.exports;
}
function hooks() {
  let cursor = 0; const cells = [], cleanups = [], effects = [];
  const equal = (a, b) => a?.length === b?.length && a.every((value, index) => value === b[index]);
  const react = { createElement: (type, props, ...children) => ({ type, props: { ...props, children } }), createContext: () => ({ Provider: 'Provider' }),
    useState(initial) { const index = cursor++; if (!(index in cells)) cells[index] = typeof initial === 'function' ? initial() : initial;
      return [cells[index], value => { cells[index] = typeof value === 'function' ? value(cells[index]) : value; }]; },
    useRef(initial) { const index = cursor++; return cells[index] ?? (cells[index] = { current: initial }); },
    useCallback(callback, deps) { const index = cursor++; if (!cells[index] || !equal(cells[index].deps, deps)) cells[index] = { value: callback, deps }; return cells[index].value; },
    useEffect(effect, deps) { const index = cursor++; if (!cells[index] || !equal(cells[index], deps)) { cells[index] = deps; effects.push(() => { cleanups[index]?.(); cleanups[index] = effect(); }); } },
  };
  return { react, render(fn) { cursor = 0; const result = fn(); while (effects.length) effects.shift()(); return result; }, unmount() { for (const cleanup of cleanups) cleanup?.(); } };
}
const tick = () => new Promise(resolve => setImmediate(resolve));
function provider({ store = new Map(), ownerId = owner, profile = null, finish = async input=>({id:input.id,user_id:ownerId,exercises:input.exercises}), save = async input => ({ ...input, userId: ownerId, createdAt: new Date(now).toISOString() }) } = {}) {
  const state = { calls: [], finishCalls: [], flushes: [], writes: [], failWrites: false, profile }, hook = hooks();
  const secure = { getItem: async key => store.get(key) ?? null,
    setItem: async (key, value) => { if (state.failWrites) throw new Error('disk full'); state.writes.push([key, value]); store.set(key, value); },
    removeItem: async key => { if (state.failWrites) throw new Error('disk full'); store.delete(key); } };
  const module = evaluate('src/lib/workout-context.tsx', { react: hook.react,
    'react-native': { AppState: { addEventListener: () => ({ remove() {} }) } },
    '@react-native-async-storage/async-storage': { getItem: async key => store.get(key) ?? null,
      setItem: async () => assert.fail('Health recovery must never write plaintext'),
      removeItem: async key => { if (state.failWrites) throw new Error('disk full'); store.delete(key); } },
    './private-device-storage': { privateDeviceStorage: secure },
    './sensitive-storage': evaluate('src/lib/sensitive-storage.ts', {}),
    'expo-crypto': { randomUUID: () => eventId }, './session': { useSession: () => ({ session: { user: { id: ownerId } } }) },
    './workout-engine': engine, './workouts-api': { loadWorkoutHistory: async () => [], finishWorkout:async input=>{state.finishCalls.push(structuredClone(input));return finish(input);}, saveWorkoutFeedback: async (input, expectedOwner) => { state.calls.push({ input: structuredClone(input), expectedOwner }); return save(input); }, WorkoutSaveError: class extends Error {} },
    '../../../shared/workout-feedback': feedback, '../../../shared/health-privacy':privacy, './product-analytics': { flushAnalytics: async value => { state.flushes.push(value); } },
    './profile': { useProfile: () => ({ profile: state.profile }) }, './onboarding-profile': {answersFromProfile:()=>({age:'32',weight_kg:'72'})}, './workout-defaults': { ...awaitDefaults, mergeWorkoutHistory: (_id, current) => current },
    '../components/ui': { errorText: String },
  });
  return { state, store, module, unmount: hook.unmount, render: () => hook.render(() => { const wrapper = module.WorkoutProvider({ children: null }); return wrapper.type(wrapper.props).props.value; }) };
}
const draftKey = 'form.workout.draft.v1.' + owner, queueKey = 'form.workout.feedback.v1.' + owner;
const optedInProfile={user_id:owner,considerations:'--- Forme onboarding v1 ---\nTerms version: "2026-12-02"\nOptional health storage: "Yes"\n--- End Forme onboarding ---'};

test('workout collection defaults off and rejects new body details while allowing ordinary training and explicit removal',async()=>{
  const app=provider({store:new Map([[draftKey,JSON.stringify(draft())]])});app.render();await tick();let context=app.render();
  app.state.writes.length=0; // Initial owned legacy recovery was migrated to the secure boundary.
  assert.equal(context.healthStorageAllowed,false);assert.equal(context.update(value=>({...value,bodyMassKg:72})),false);assert.equal(context.update(value=>({...value,energyReferenceConfirmed:true})),false);
  assert.equal(app.state.writes.length,0);assert.equal(context.update(value=>({...value,title:'Ordinary training edit'})),true);
  app.state.profile=optedInProfile;context=app.render();assert.equal(context.healthStorageAllowed,true);assert.equal(context.update(value=>({...value,bodyMassKg:72,energyReferenceConfirmed:true})),true);
  app.state.profile={user_id:owner,considerations:null};context=app.render();assert.equal(context.update(value=>({...value,bodyMassKg:73})),false);
  assert.equal(context.update(value=>({...value,bodyMassKg:null,energyReferenceConfirmed:false})),true);context=app.render();assert.equal(context.draft.bodyMassKg,null);assert.equal(context.draft.energyReferenceConfirmed,false);assert.equal(context.draft.exercises[0].sets[0].load.guidance,metadata.guidance);app.unmount();
});

test('new workouts import saved body defaults only after an owner-scoped health opt-in',async()=>{
  const app=provider({profile:{user_id:owner,considerations:null}});app.render();await tick();let context=app.render();
  const template={id:sessionId,user_id:owner,title:'Template',note:'',version:0,exercises:draft().exercises.map(row=>({...row,activeSeconds:0,sets:row.sets.map(set=>({...set,completed:false,feedback:null}))}))};
  await context.begin(template);context=app.render();assert.equal(context.draft.bodyMassKg,null);assert.equal(context.draft.energyReferenceConfirmed,false);
  await context.discard();app.state.profile=optedInProfile;context=app.render();await context.begin(template);context=app.render();assert.equal(context.draft.bodyMassKg,72);assert.equal(context.draft.energyReferenceConfirmed,true);app.unmount();
});

test('withdrawn consent blocks an unsubmitted body payload before freezing but preserves uncertain retry bytes',async()=>{
  const initial={...draft(),status:'review',finishedAt:new Date(now+1000).toISOString(),bodyMassKg:72,energyReferenceConfirmed:true};
  const app=provider({store:new Map([[draftKey,JSON.stringify(initial)]]),finish:async()=>{throw new Error('uncertain network');}});app.render();await tick();let context=app.render();
  await context.save();context=app.render();assert.equal(app.state.finishCalls.length,0);assert.equal(context.draft.submissionPending,false);assert.match(context.error,/health storage is off/);
  app.state.profile=optedInProfile;context=app.render();await context.save();context=app.render();assert.equal(context.draft.submissionPending,true);const frozen=app.state.finishCalls[0];
  app.state.profile=null;context=app.render();await context.save();assert.equal(app.state.finishCalls.length,2);assert.deepEqual(app.state.finishCalls[1],frozen,'the API resolves the original payload instead of a silently scrubbed retry');app.unmount();
});

test('failed feedback survives discard and reopens with exactly the same frozen event for retry', async () => {
  const store = new Map([[draftKey, JSON.stringify(draft())]]);
  const first = provider({ store, save: async () => { throw new Error('offline'); } });
  first.render(); await tick(); let context = first.render();
  assert.equal(await context.submitFeedback('row-1', 'source', 'pain'), false);
  context = first.render(); assert.equal(context.pendingFeedback.length, 1); assert.equal(sourceOf(context.draft).feedback, 'too_light');
  const frozen = structuredClone(first.state.calls[0]);
  await context.discard(); assert(!store.has(draftKey)); assert(!store.has(draftKey+'.secure.v1')); assert(store.has(queueKey+'.secure.v1')); assert(!store.has(queueKey)); first.unmount();
  const reopened = provider({ store }); reopened.render(); await tick(); context = reopened.render();
  assert.equal(context.draft, null); assert.equal(context.pendingFeedback.length, 1);
  assert.equal(await context.retryFeedback(eventId), true);
  assert.deepEqual(reopened.state.calls[0], frozen); assert(!store.has(queueKey)); assert(!store.has(queueKey+'.secure.v1'));
  assert.deepEqual(reopened.state.flushes, [owner]); reopened.unmount();
});

test('feedback is backed up before dispatch and does not call the network after failed storage', async () => {
  const app = provider({ store: new Map([[draftKey, JSON.stringify(draft())]]) }); app.render(); await tick(); let context = app.render();
  app.state.failWrites = true;
  assert.equal(await context.submitFeedback('row-1', 'source', 'pain'), false); assert.equal(app.state.calls.length, 0);
  context = app.render(); assert.equal(context.pendingFeedback.length, 1); assert.match(context.feedbackError, /Keep this screen open/);
  app.state.failWrites = false;
  assert.equal(await context.retryFeedback(eventId), true); assert.equal(app.state.calls.length, 1);
  assert.equal(sourceOf(app.render().draft).feedback, 'pain'); app.unmount();
});

test('offline pain on another set blocks an already offered adjustment for that movement at the provider boundary', async () => {
  const initial = draft();
  initial.exercises.push({ ...structuredClone(initial.exercises[0]), id: 'row-2' });
  initial.exerciseActiveMs['row-2'] = 0;
  const app = provider({ store: new Map([[draftKey, JSON.stringify(initial)]]), save: async () => { throw new Error('offline'); } });
  app.render(); await tick(); let context = app.render();
  const blocked = engine.proposeWorkoutLoadAdjustment(context.draft, 'row-1', 'source', 5);
  const allowed = engine.proposeWorkoutLoadAdjustment(context.draft, 'row-2', 'source', 5);
  assert.equal(await context.submitFeedback('row-1', 'later', 'pain'), false);
  context = app.render();
  assert.equal(context.confirmLoadAdjustment(blocked), false);
  assert.equal(targetOf(app.render().draft).weightKg, 4);
  assert.match(app.render().error, /Pain was reported/);
  assert.equal(app.render().confirmLoadAdjustment(allowed), true);
  assert.equal(app.render().draft.exercises[1].sets.find(row => row.id === 'target').weightKg, 5);
  app.unmount();
});

test('a full recovery queue cannot permit a weight adjustment after pain fails to enter the queue', async () => {
  const entries = Array.from({ length: 40 }, (_, index) => ({ input: { eventId: '50000000-0000-4000-8000-' + String(index).padStart(12, '0'), sessionId, exerciseRowId: 'older-' + index, setId: 'old-set', exerciseId: null, catalogVersion: null, feedback: 'about_right' }, setSnapshot: '[]' }));
  const store = new Map([[draftKey, JSON.stringify(draft())], [queueKey, JSON.stringify({ schemaVersion: 1, userId: owner, entries })]]);
  const app = provider({ store }); app.render(); await tick(); const context = app.render();
  const proposal = engine.proposeWorkoutLoadAdjustment(context.draft, 'row-1', 'source', 5);
  assert.equal(await context.submitFeedback('row-1', 'later', 'pain'), false);
  assert.equal(app.state.calls.length, 0); assert.equal(app.render().pendingFeedback.length, 40);
  assert.equal(app.render().confirmLoadAdjustment(proposal), false);
  assert.equal(targetOf(app.render().draft).weightKg, 4);
  assert.match(app.render().error, /Pain was reported/); app.unmount();
});

test('owner switch and account deletion isolate in-flight feedback and clear both owned recovery keys', async () => {
  let finish; const response = new Promise(resolve => { finish = resolve; });
  const store = new Map([[draftKey, JSON.stringify(draft())]]), old = provider({ store, save: () => response });
  old.render(); await tick(); const sending = old.render().submitFeedback('row-1', 'source', 'pain'); await tick(); old.unmount();
  const other = provider({ store, ownerId: otherOwner }); other.render(); await tick();
  assert.equal(other.render().pendingFeedback.length, 0);
  finish({}); assert.equal(await sending, false); assert(store.has(queueKey+'.secure.v1')); assert(!store.has(queueKey)); assert.deepEqual(old.state.flushes, []);
  other.unmount();
  const deleting = provider({ store }); deleting.render(); await tick();
  await deleting.module.clearWorkoutForDeletedAccount(owner);
  assert(!store.has(queueKey)); assert(!store.has(draftKey)); assert(!store.has(queueKey+'.secure.v1')); assert(!store.has(draftKey+'.secure.v1')); assert.equal(deleting.render().pendingFeedback.length, 0); deleting.unmount();
});

test('feedback recovery rejects foreign, oversized and duplicate-event queues without erasing them', () => {
  const app = provider(), input = engine.workoutFeedbackInput(draft(), 'row-1', 'source', 'pain', eventId), entry = { input, setSnapshot: '[]' };
  for (const value of [{ schemaVersion: 1, userId: otherOwner, entries: [entry] }, { schemaVersion: 1, userId: owner, entries: [entry, entry] }, { schemaVersion: 1, userId: owner, entries: Array(41).fill(entry) }]) assert.throws(() => app.module.decodePendingWorkoutFeedback(JSON.stringify(value), owner));
  assert.throws(() => app.module.decodePendingWorkoutFeedback('x'.repeat(64001), owner));
});

const nodes = tree => Array.isArray(tree) ? tree.flatMap(nodes) : tree && typeof tree === 'object' ? [tree, ...nodes(tree.props?.children)] : [];
const text = tree => Array.isArray(tree) ? tree.map(text).join(' ') : tree && typeof tree === 'object' ? text(tree.props?.children) : tree == null || typeof tree === 'boolean' ? '' : String(tree);
function feedbackUI(props, fullScreen = false) {
  const hook = hooks();
  const source = evaluate('src/components/WorkoutSessionScreen.tsx', { react: hook.react,
    'react-native': { StyleSheet: { create: value => value }, Text: 'Text', View: 'View', TextInput: 'TextInput', KeyboardAvoidingView:'KeyboardAvoidingView',ScrollView:'ScrollView', Animated:{Value:class{}},Platform: { OS: 'web' } },
    '../../../shared/exercises': exercises, '../../../shared/workout': {}, '../lib/workout-engine': engine,
    '../lib/workout-context': { useOptionalWorkout: () => null }, '../lib/training-types': {}, '../lib/apple-design': {useAppleDesign:()=>({reducedMotion:true})},
    '../lib/i18n': {useI18n:()=>({t:en=>en,language:'en'})}, '../theme': { useAppTheme: () => ({ styles: {}, colors: {} }), useThemeStyles: factory => factory({}, 48) },
    './ExerciseCatalog': {}, './ExerciseMotionFigure': {}, './ExerciseThumbnail': {}, './MovementGuideModal': {}, './ui': { Button: 'Button' }, './WorkoutLoadSetup': {},
    '../lib/workout-defaults': awaitDefaults, '../lib/workout-load-presentation': presentation,
    './MotionPressable': { MotionPressable: 'Pressable' }, 'react-native-svg': {}, 'expo-crypto': {},
  }, '\nexports.TestFeedbackControls = SetFeedbackControls;');
  return () => hook.render(() => fullScreen ? source.WorkoutSessionScreen(props) : source.TestFeedbackControls({ exercise: props.session.exercises[0], set: sourceOf(props.session), unit: 'kg', props, validation: { invalidKeys: {}, report() {} } }));
}
const action = (tree, title) => nodes(tree).find(node => node.props?.title === title)?.props;

test('live workout UI keeps body inputs closed without consent and exposes an explicit local removal action',()=>{
  const removed=[];const props={session:draft(),elapsedSeconds:0,restRemainingSeconds:0,estimatedKcal:null,onBodyMassChange:value=>removed.push(['mass',value]),onEnergyReferenceConfirmedChange:value=>removed.push(['age',value])};
  const render=feedbackUI(props,true);nodes(render()).find(node=>node.props?.accessibilityLabel==='Calorie estimate settings').props.onPress();let tree=render();
  assert.match(text(tree),/health storage is off/);assert(!nodes(tree).some(node=>node.props?.label==='Body mass (kg, optional)'));assert(!nodes(tree).some(node=>node.props?.accessibilityLabel==='I am in the 19–59 reference age range'));
  props.healthStorageAllowed=true;tree=render();assert(nodes(tree).some(node=>node.props?.label==='Body mass (kg, optional)'));
  props.healthStorageAllowed=false;props.session={...props.session,bodyMassKg:72,energyReferenceConfirmed:true};tree=render();action(tree,'Remove body details from this workout').onPress();assert.deepEqual(removed,[['mass',null],['age',false]]);
  props.preview=true;tree=render();assert(nodes(tree).some(node=>node.props?.label==='Body mass (kg, optional)'),'isolated synthetic preview has no account upload');
});
test('per-set UI requires review and available-weight confirmation; pain never offers a load change', async () => {
  const value = draft(); const accepted = [], ratings = [];
  const render = feedbackUI({ session: value, onFeedback: async (...args) => { ratings.push(args); return true; }, onConfirmLoadAdjustment: proposal => { accepted.push(proposal); return true; } });
  action(render(), 'Set feedback: Too easy').onPress(); let tree = render();
  assert(action(tree, 'Too intense'));
  const input = nodes(tree).find(node => node.props?.label?.startsWith('Available next weight'));
  input.props.onChange(5); tree = render(); action(tree, 'Review next weight').onPress(); tree = render();
  assert.equal(accepted.length, 0); assert.match(text(tree), /not the pair total/);
  action(tree, 'Confirm available weight').onPress(); assert.equal(accepted.length, 1); assert.equal(accepted[0].weightKg, 5);
  action(render(), 'Pain').onPress(); await tick(); tree = render();
  assert.match(text(tree), /Stop this movement/); assert.equal(action(tree, 'Review next weight'), undefined);
  assert.equal(ratings[0][2], 'pain'); assert.equal(targetOf(value).completed, false);
});

test('an open weight review disappears when another set of the same movement has unsynced pain', () => {
  const props = { session: draft(), onFeedback: async () => false, onConfirmLoadAdjustment: () => assert.fail('pending pain must block UI confirmation'), pendingFeedback: [] };
  const render = feedbackUI(props);
  action(render(), 'Set feedback: Too easy').onPress();
  nodes(render()).find(node => node.props?.label?.startsWith('Available next weight')).props.onChange(5);
  action(render(), 'Review next weight').onPress(); assert(action(render(), 'Confirm available weight'));
  props.pendingFeedback.push({ input: engine.workoutFeedbackInput(props.session, 'row-1', 'later', 'pain', eventId) });
  const tree = render(); assert.equal(action(tree, 'Confirm available weight'), undefined); assert.match(text(tree), /Stop this movement/);
});

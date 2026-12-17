import test from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import { catalog, readMobile, mobileModule, exercisesModule, loadModule, presentationModule } from './helpers/workout-modules.mjs';

const engine = await import(mobileModule('src/lib/workout-engine.ts'));
const editor = await import(mobileModule('src/lib/workout-editor.ts'));
const routineEditor = await import(mobileModule('src/lib/routine-editor.ts'));
const defaults = await import(mobileModule('src/lib/workout-defaults.ts'));
const loadContracts = await import(loadModule);
const { eligibleWorkingLoad } = loadContracts;
const presentation = await import(presentationModule);
const { loadDescription, exerciseLoadDescription } = presentation;
const exercises = await import(exercisesModule);
const userId = '11111111-1111-4111-8111-111111111111';
const sessionId = '22222222-2222-4222-8222-222222222222';
const now = Date.UTC(2026, 10, 24, 12);
const load = { basis: 'per_dumbbell', source: 'coach_estimate', equipmentId: 'dumbbells', equipmentInstance: null, historySessionId: null,
  guidance: 'Start with one 4 kg dumbbell in each hand; adjust within the allocated warm-up.' };
const item = { label: 'Dumbbell curl', day: '2026-11-24', minutes: 5, details: load.guidance,
  exercise: { exercise_id: 'dumbbell_biceps_curl', catalog_version: catalog.catalogVersion, sets: 2, reps: 8, rest_seconds: 45, load_kg: 4, side: 'both', load } };
let sequence = 0;
const routine = () => engine.routineFromPlanItems('33333333-3333-4333-8333-333333333333', userId, 'Synthetic load test', [item], () => `row-${++sequence}`);

test('plan, routine editor, active recovery and explicit completion preserve weight meaning and source', () => {
  const input = routine();
  assert.deepEqual(input.exercises[0].sets[0].load, load);
  assert.notEqual(input.exercises[0].sets[0].load, load);
  assert.deepEqual(routineEditor.editorDraftToRoutine(routineEditor.routineToEditorDraft(input), input), input);
  let draft = engine.createWorkout(input, sessionId, userId, now);
  const exerciseId = draft.exercises[0].id, setId = draft.exercises[0].sets[0].id;
  draft = engine.toggleWorkoutSet(draft, exerciseId, setId, now + 1000);
  assert.equal(eligibleWorkingLoad(draft.exercises[0].sets[0]), false, 'checking Done does not certify an AI suggestion');
  assert.deepEqual(engine.decodeWorkoutDraft(JSON.stringify(draft), userId).exercises[0].sets[0].load, load);
  assert.throws(() => engine.decodeWorkoutDraft(JSON.stringify(draft), '44444444-4444-4444-8444-444444444444'));
  const locked = engine.updateWorkoutSet(draft, exerciseId, setId, { weightKg: 40 }, now + 2000);
  assert.equal(locked.exercises[0].sets[0].weightKg, 4, 'completed values must be unchecked before editing');
  draft = engine.toggleWorkoutSet(draft, exerciseId, setId, now + 2000);
  draft = engine.updateWorkoutSet(draft, exerciseId, setId, { weightKg: 3 }, now + 3000);
  assert.equal(draft.exercises[0].sets[0].load, null, 'a changed scalar clears old provenance');
  draft = engine.updateWorkoutSet(draft, exerciseId, setId, { load: { ...load, source: 'user', guidance: 'Confirmed 3 kg per dumbbell.' } }, now + 4000);
  draft = engine.toggleWorkoutSet(draft, exerciseId, setId, now + 5000);
  assert.equal(eligibleWorkingLoad(draft.exercises[0].sets[0]), true);
  assert.equal(draft.exercises[0].sets[0].weightKg, 3);
  assert.equal(item.exercise.load_kg, 4, 'original plan remains a target, not a mutated actual record');
});

test('timed conversion and movement swap do not carry an unrelated load identity', () => {
  const input = routine();
  const set = input.exercises[0].sets[0];
  const converted = routineEditor.routineSetFromDraft({ ...routineEditor.routineSetToDraft(set), tracking: 'duration', duration: '0:30' });
  assert.equal(converted.weightKg, null);
  assert.equal(converted.load, null);
  let draft = engine.createWorkout(input, sessionId, userId, now);
  const replacement = catalog.exercises.find(e => e.id === 'dumbbell_hammer_curl');
  draft = engine.swapWorkoutExercise(draft, draft.exercises[0].id, replacement, catalog.catalogVersion, replacement.nameEn, now + 1000, () => `swap-${++sequence}`);
  assert.ok(draft.exercises[0].sets.every(row => row.weightKg === null && row.load === null && !row.completed));
  assert.deepEqual(engine.decodeWorkoutDraft(JSON.stringify(draft), userId).exercises, draft.exercises);
});

for (const path of ['plan', 'saved routine']) test(`${path} user setting needs active-session confirmation before it becomes actual load evidence`, () => {
  const requestedLoad = { ...load, source: 'user', guidance: 'Requested 4 kg per dumbbell for the planned workout.' };
  const input = path === 'plan'
    ? engine.routineFromPlanItems('33333333-3333-4333-8333-333333333333', userId, 'Synthetic requested plan',
      [{ ...item, exercise: { ...item.exercise, load: requestedLoad } }], () => `plan-${++sequence}`)
    : { ...routine(), version: 3 };
  if (path === 'saved routine') input.exercises[0].sets.forEach(set => { set.load = { ...requestedLoad }; });
  const before = structuredClone(input);
  const source = path === 'plan' ? { planId: input.id, planVersion: 2 } : undefined;
  let draft = engine.createWorkout(input, sessionId, userId, now, source);
  const exerciseId = draft.exercises[0].id, setId = draft.exercises[0].sets[0].id;
  const planned = draft.exercises[0].sets[0];
  assert.equal(planned.weightKg, 4);
  assert.equal(planned.load.basis, 'per_dumbbell');
  assert.equal(planned.load.equipmentId, 'dumbbells');
  assert.equal(planned.load.source, 'coach_estimate');
  assert.match(planned.load.guidance, /Planned setting only.*actually use in this session/);
  assert.deepEqual(input, before, 'starting a session does not rewrite the source plan or routine');
  draft = engine.toggleWorkoutSet(draft, exerciseId, setId, now + 1000);
  assert.equal(eligibleWorkingLoad(draft.exercises[0].sets[0]), false, 'Done alone cannot confirm a template value');
  draft = engine.toggleWorkoutSet(draft, exerciseId, setId, now + 2000);
  draft = engine.updateWorkoutSet(draft, exerciseId, setId,
    { load: { ...requestedLoad, guidance: 'Confirmed actual 4 kg per dumbbell in this session.' } }, now + 3000);
  draft = engine.toggleWorkoutSet(draft, exerciseId, setId, now + 4000);
  assert.equal(eligibleWorkingLoad(draft.exercises[0].sets[0]), true);
  assert.equal(engine.decodeWorkoutDraft(JSON.stringify(draft), userId).exercises[0].sets[0].load.source, 'user');
});

test('plan round trip and visible summary keep source, per-dumbbell basis and executable fallback', () => {
  const draft = editor.itemToDraft(item, 'a');
  assert.deepEqual(editor.draftToItem(draft), item);
  assert.match(editor.prescriptionSummary(item, 'en'), /4 kg per dumbbell · Adjustable starting suggestion/);
  assert.ok(!editor.prescriptionSummary(item, 'en').includes(load.guidance), 'numeric summaries stay compact; detailed views own the guidance');
  assert.match(editor.prescriptionSummary(item, 'zh'), /可调整的起始建议/);
  const fallback = { ...item, exercise: { ...item.exercise, load_kg: null, load: { ...load, source: 'minimum_setting', guidance: 'Use the lightest available dumbbell during the planned warm-up; choose the unloaded version if needed.' } } };
  assert.match(editor.prescriptionSummary(fallback, 'en'), /lightest available dumbbell.*unloaded version/);
  assert.doesNotMatch(editor.prescriptionSummary(fallback, 'en'), /null kg|undefined|—/);
  assert.match(loadDescription(8, undefined), /8 kg · basis not recorded/);
  assert.match(loadDescription(0, undefined), /no external load/);
});

test('adding a working set copies the target without copying an earlier set actual confirmation', () => {
  for (const kind of ['warmup', 'working']) {
    let draft = engine.createWorkout(routine(), sessionId, userId, now);
    const exerciseId = draft.exercises[0].id, previousId = draft.exercises[0].sets.at(-1).id;
    const confirmed = { ...load, source: 'user', guidance: 'Confirmed actual 4 kg per dumbbell for this set.' };
    draft = engine.updateWorkoutSet(draft, exerciseId, previousId, { kind, load: confirmed }, now + 1000);
    draft = engine.toggleWorkoutSet(draft, exerciseId, previousId, now + 2000);
    const previous = structuredClone(draft.exercises[0].sets.at(-1));
    const addedId = `added-${kind}`;
    draft = engine.addWorkoutSet(draft, exerciseId, 'working', now + 3000, () => addedId);
    assert.deepEqual(draft.exercises[0].sets.at(-2), previous, 'completed original is unchanged');
    const added = draft.exercises[0].sets.at(-1);
    assert.equal(added.weightKg, 4);
    assert.equal(added.load.basis, 'per_dumbbell');
    assert.equal(added.load.equipmentId, 'dumbbells');
    assert.equal(added.load.source, 'coach_estimate');
    draft = engine.toggleWorkoutSet(draft, exerciseId, addedId, now + 4000);
    assert.equal(eligibleWorkingLoad(draft.exercises[0].sets.at(-1)), false, `${kind} confirmation cannot carry to the next working set`);
    draft = engine.toggleWorkoutSet(draft, exerciseId, addedId, now + 5000);
    draft = engine.updateWorkoutSet(draft, exerciseId, addedId, { load: confirmed }, now + 6000);
    draft = engine.toggleWorkoutSet(draft, exerciseId, addedId, now + 7000);
    assert.equal(eligibleWorkingLoad(draft.exercises[0].sets.at(-1)), true);
    assert.deepEqual(engine.decodeWorkoutDraft(JSON.stringify(draft), userId).exercises[0].sets.at(-2), previous);
  }
});

test('band, bodyweight and cardio descriptions do not invent a kg prescription', () => {
  assert.match(exerciseLoadDescription(null, null, { trainingMode: 'strength', equipmentIds: ['resistance_band'] }), /Band resistance.*not a kg load/);
  assert.match(exerciseLoadDescription(null, null, { trainingMode: 'cardio', equipmentIds: ['stationary_bike'] }), /Cardio effort and settings.*no kg load/);
  assert.match(exerciseLoadDescription(null, null, { trainingMode: 'strength', equipmentIds: [] }), /Bodyweight movement/);
  assert.match(exerciseLoadDescription(5, null, { trainingMode: 'cardio', equipmentIds: ['stationary_bike'] }), /5 kg · basis not recorded/, 'unexpected non-null fields remain visible');
});

test('optional 3 kg per-dumbbell reverse lunges preserve meaning through session recovery and eligible history', () => {
  const lungeLoad = { ...load, guidance: 'Use one 3 kg dumbbell in each hand; keep the current comfortable technique.' };
  const lungeItem = { ...item, label: 'Reverse lunge', details: lungeLoad.guidance,
    exercise: { ...item.exercise, exercise_id: 'reverse_lunge', load_kg: 3, side: 'each', load: lungeLoad } };
  const input = engine.routineFromPlanItems('33333333-3333-4333-8333-333333333333', userId, 'Synthetic optional load', [lungeItem], () => `lunge-${++sequence}`);
  assert.deepEqual(routineEditor.editorDraftToRoutine(routineEditor.routineToEditorDraft(input), input), input);
  let draft = engine.createWorkout(input, sessionId, userId, now);
  const exerciseId = draft.exercises[0].id, setId = draft.exercises[0].sets[0].id;
  draft = engine.updateWorkoutSet(draft, exerciseId, setId, { load: { ...lungeLoad, source: 'user', guidance: 'Confirmed actual 3 kg per dumbbell.' } }, now + 1000);
  draft = engine.toggleWorkoutSet(draft, exerciseId, setId, now + 2000);
  const restored = engine.decodeWorkoutDraft(JSON.stringify(draft), userId);
  assert.equal(restored.exercises[0].sets[0].weightKg, 3);
  assert.equal(restored.exercises[0].sets[0].load.basis, 'per_dumbbell');
  assert.equal(eligibleWorkingLoad(restored.exercises[0].sets[0]), true);
  const history = [{ id: sessionId, user_id: userId, finished_at: new Date(now + 3000).toISOString(), exercises: restored.exercises }];
  assert.equal(defaults.previousWorkoutLoadSuggestion(history, userId, 'reverse_lunge', catalog.catalogVersion, lungeLoad, now + 4000)?.weightKg, 3);
  assert.equal(defaults.previousWorkoutLoadSuggestion(history, userId, 'reverse_lunge', catalog.catalogVersion, { ...lungeLoad, basis: 'total_external' }, now + 4000), null);
  const unloaded = engine.routineFromPlanItems(input.id, userId, input.title,
    [{ ...lungeItem, exercise: { ...lungeItem.exercise, load_kg: 0, load: null } }], () => `unloaded-${++sequence}`);
  assert.equal(engine.createWorkout(unloaded, sessionId, userId, now).exercises[0].sets[0].weightKg, 0, 'dumbbells remain optional');
});

function historyViewHarness(componentName, rows) {
  const cells = []; let cursor = 0, focused = false;
  const react = { createElement: (type, props, ...children) => ({ type, props: { ...props, children } }),
    useCallback: callback => callback,
    useState(initial) { const index = cursor++; if (!(index in cells)) cells[index] = initial;
      return [cells[index], value => { cells[index] = value; }]; } };
  const dependencies = { react, 'react-native': { Text: 'Text', View: 'View' },
    'expo-router': { useFocusEffect: callback => { if (!focused) { focused = true; callback(); } } },
    '../../../shared/exercises': exercises, '../../../shared/workout-load': loadContracts, '../lib/workout-load-presentation': presentation, '../lib/workout-defaults': defaults,
    './MotionPressable': { MotionPressable: 'Pressable' }, './ExerciseThumbnail': { ExerciseThumbnail: 'ExerciseThumbnail' },
    '../lib/workouts-api': { loadWorkoutHistory: async () => rows },
    '../lib/i18n': { useI18n: () => ({ language: 'en', locale: 'en-CA', t: value => value }) },
    '../theme': { useAppTheme: () => ({ styles: {}, colors: {} }) },
    './ui': { Button: 'Button', Card: 'Card', Message: 'Message', errorText: String } };
  const code = ts.transpileModule(readMobile(`src/components/${componentName}.tsx`), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true },
  }).outputText;
  const exports = {};
  new Function('exports', 'require', code)(exports, name => { assert(name in dependencies, `Unexpected dependency: ${name}`); return dependencies[name]; });
  return () => { cursor = 0; return exports[componentName]({ rows }); };
}
const viewNodes = tree => Array.isArray(tree) ? tree.flatMap(viewNodes) : tree && typeof tree === 'object' ? [tree, ...viewNodes(tree.props.children)] : [];
const viewText = tree => Array.isArray(tree) ? tree.map(viewText).join('') : tree && typeof tree === 'object' ? viewText(tree.props.children) : tree == null || typeof tree === 'boolean' ? '' : String(tree);

for (const name of ['WorkoutHistory', 'JournalWorkoutDetails']) test(`${name} reveals full unconfirmed numeric guidance with actual-set details`, async () => {
  const guidance = `Assumed availability. ${'Adjust to the comfortable weight available today. '.repeat(10)}Confirm before lifting.`;
  const set = { id: 'set-4', kind: 'working', durationSeconds: null, weightKg: 4, reps: 8, restSeconds: 45, completed: true, load: { ...load, guidance } };
  const rows = [{ id: sessionId, title: 'Synthetic saved workout', finished_at: new Date(now).toISOString(), active_seconds: 120,
    summary: { completedWorkingSets: 4, workingVolumeKg: 64, completedWarmupSets: 0, cardioSeconds: 0, kcal: null },
    exercises: [{ id: 'exercise-a', name: 'Dumbbell curl', exerciseId: item.exercise.exercise_id, catalogVersion: catalog.catalogVersion,
      sets: [set, { ...set, id: 'set-0', weightKg: 0 }, { ...set, id: 'confirmed', load: { ...load, source: 'user', guidance: 'Confirmed exact equipment.' } },
        { ...set, id: 'unknown', weightKg: null, load: { ...load, source: 'minimum_setting', guidance: 'Use the lightest available setting.' } }] }] }];
  const render = historyViewHarness(name, rows);
  render(); await Promise.resolve();
  let tree = render();
  if (name === 'WorkoutHistory') {
  assert(!viewText(tree).includes(guidance), 'the full history screen retains its disclosure');
  viewNodes(tree).find(node => node.type === 'Button' && node.props.title === 'View actual sets').props.onPress();
  tree = render();
  }
  const fullGuidance = viewNodes(tree).filter(node => node.type === 'Text' && viewText(node) === guidance);
  assert.equal(fullGuidance.length, 2, 'both positive and zero numeric suggestions retain their full guidance');
  for (const node of fullGuidance) assert.equal(node.props.numberOfLines, undefined);
  if (name === 'WorkoutHistory') {
  assert.match(viewText(tree), /4 kg per dumbbell · Adjustable starting suggestion/);
  assert.match(viewText(tree), /0 kg per dumbbell · Adjustable starting suggestion/);
  assert.match(viewText(tree), /Confirmed by you/);
  } else {
    assert.match(viewText(tree), /4 kg · per dumbbell · unconfirmed/);
    assert.match(viewText(tree), /0 kg · per dumbbell · unconfirmed/);
    assert(!viewNodes(tree).some(node => node.props.title === 'View actual sets'));
  }
  assert(!viewText(tree).includes('Confirmed exact equipment.'));
  assert.equal(viewText(tree).split('Use the lightest available setting.').length - 1, 1, 'null-load guidance is not duplicated');
});

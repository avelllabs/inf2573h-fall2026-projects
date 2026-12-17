import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { catalog, exercisesModule, moduleUrl, readMobile } from './helpers/workout-modules.mjs';

const calendar = moduleUrl(readMobile('src/lib/journal-data.ts'));
const rhythm = moduleUrl(readMobile('src/lib/daily-rhythm.ts'));
const dayState = moduleUrl(readMobile('src/lib/workout-day-state.ts').replace("from './daily-rhythm'", `from '${rhythm}'`).replace("from './journal-data'", `from '${calendar}'`));
const selector = moduleUrl(readMobile('src/lib/training-hero.ts').replace("from '../../../shared/exercises'", `from '${exercisesModule}'`).replace("from './daily-rhythm'", `from '${rhythm}'`).replace("from './journal-data'", `from '${calendar}'`).replace("from './workout-day-state'", `from '${dayState}'`));
const { selectTrainingHero, trainingHeroMode } = await import(selector);
const today = '2026-12-02';
const exerciseId = mode => catalog.exercises.find(exercise => exercise.trainingMode === mode).id;
const row = (mode = 'strength', patch = {}) => ({ plan: { id: 'plan-a', kind: 'workout', version: 2, title: 'Synthetic session' }, index: 0, date: today,
  item: { label: 'Synthetic movement', day: today, minutes: 20, exercise: { exercise_id: exerciseId(mode), catalog_version: catalog.catalogVersion } }, ...patch });
const rest = (date = today) => row('strength', { date, item: { label: 'Rest day', day: date, minutes: 0, exercise: null } });
const mark = (input, status, patch = {}) => ({ ...input, progress: { plan_id: input.plan.id, plan_version: input.plan.version, item_index: input.index, local_date: input.date, status, ...patch } });

test('catalog identity determines cardio/strength, independent of names or prescribed load', () => {
  for (const mode of ['cardio', 'strength']) {
    const input = row(mode); input.item.label = mode === 'cardio' ? 'Heavy strength' : 'Easy running'; input.item.exercise.load_kg = 99;
    assert.equal(trainingHeroMode([input]), mode);
  }
});

test('mixed sessions, mobility, unstructured moves and unresolved catalog versions stay neutral', () => {
  for (const rows of [[row('cardio'), row('strength', { index: 1 })], [row('mixed')], [row('mobility')], [row('strength', { item: { label: 'Running', minutes: 20, exercise: null } })]]) assert.equal(trainingHeroMode(rows), 'neutral');
  const unknown = row(); unknown.item.exercise.catalog_version = 'future-release'; assert.equal(trainingHeroMode([unknown]), 'neutral');
  unknown.item.exercise.catalog_version = catalog.catalogVersion; unknown.item.exercise.exercise_id = 'not-in-catalog'; assert.equal(trainingHeroMode([unknown]), 'neutral');
  unknown.item.exercise.exercise_id = exerciseId('strength'); delete unknown.item.exercise.catalog_version; assert.equal(trainingHeroMode([unknown]), 'neutral');
  assert.equal(trainingHeroMode([]), 'neutral');
});

test('explicit rest today takes precedence over future workouts', () => {
  const future = row('cardio', { date: '2026-12-03' });
  const selected = selectTrainingHero([future, rest()], today, { allowUpcoming: true, todayDate: today });
  assert.equal(selected.mode, 'rest'); assert.equal(selected.date, today); assert.equal(selected.source, 'day');
});

test('blank or vaguely named days do not become rest', () => {
  assert.equal(selectTrainingHero([], today).source, 'empty');
  for (const item of [{ label: 'Rest day', minutes: null }, { label: 'Recovery', minutes: 0 }, { label: 'Rest day', minutes: 10 }, { label: 'Rest day', minutes: 0, exercise: row().item.exercise }]) {
    assert.notEqual(selectTrainingHero([row('strength', { item })], today).mode, 'rest');
  }
});

test('real movements win over a conflicting rest note on the same day', () => {
  const selected = selectTrainingHero([rest(), row('cardio', { index: 1 })], today);
  assert.equal(selected.mode, 'cardio'); assert.equal(selected.rows.length, 1);
});

test('resolved schedule dates win over original item.day and earliest future date wins over input order', () => {
  const far = row('strength', { date: '2027-01-02' }), near = row('cardio', { date: '2026-12-31' });
  near.item.day = today;
  const selected = selectTrainingHero([far, near], today, { allowUpcoming: true, todayDate: today });
  assert.equal(selected.source, 'upcoming'); assert.equal(selected.date, '2026-12-31'); assert.equal(selected.mode, 'cardio');
});

test('meal, deleted, undated, invalid-date, past and completed future rows cannot become next session', () => {
  const candidates = [row('cardio', { plan: { ...row().plan, kind: 'meal' } }), row('cardio', { plan: { ...row().plan, deleted_at: today } }), row('cardio', { date: null }), row('cardio', { date: '2026-02-30' }), row('cardio', { date: '2026-12-01' }), mark(row('cardio', { date: '2026-12-03' }), 'done'), mark(row('cardio', { date: '2026-12-04' }), 'skipped'), rest('2026-12-05')];
  assert.equal(selectTrainingHero(candidates, today, { allowUpcoming: true }).source, 'empty');
});

test('Train and historical date views never borrow a later workout', () => {
  const next = row('cardio', { date: '2026-12-03' });
  assert.equal(selectTrainingHero([next], today).source, 'empty');
  assert.equal(selectTrainingHero([next], '2026-12-01', { allowUpcoming: true, todayDate: today }).source, 'empty');
});

test('invalid requested local dates fail closed', () => {
  for (const date of ['2026-02-30', '2026-12-2', 'bad']) assert.equal(selectTrainingHero([row()], date, { allowUpcoming: true }).source, 'empty');
  assert.equal(selectTrainingHero([row()], today, { todayDate: 'bad' }).source, 'empty');
});

test('next session uses the same first pending plan/version as workout launch, not a majority of the whole day', () => {
  const first = row('cardio'), second = row('strength', { plan: { ...row().plan, id: 'plan-b' } });
  assert.equal(selectTrainingHero([first, second, { ...second, index: 1 }], today).mode, 'cardio');
  const selected = selectTrainingHero([mark(first, 'done'), second], today);
  assert.equal(selected.mode, 'strength'); assert.equal(selected.rows[0].plan.id, 'plan-b');
});

test('completion only settles exact plan/version/item/date marks and partial remains pending', () => {
  const current = row('cardio'), later = row('strength', { plan: { ...row().plan, id: 'plan-b' } });
  for (const patch of [{ plan_id: 'other' }, { plan_version: 1 }, { item_index: 3 }, { local_date: '2026-12-01' }]) assert.equal(selectTrainingHero([mark(current, 'done', patch), later], today).mode, 'cardio');
  assert.equal(selectTrainingHero([mark(current, 'partial'), later], today).mode, 'cardio');
});

test('completed day keeps its saved category, does not jump forward, and selector never mutates input', () => {
  const inputs = [mark(row('cardio'), 'done'), row('strength', { date: '2026-12-03' })];
  const before = JSON.stringify(inputs);
  const selected = selectTrainingHero(inputs, today, { allowUpcoming: true, todayDate: today });
  assert.equal(selected.mode, 'cardio'); assert.equal(selected.source, 'day'); assert.equal(JSON.stringify(inputs), before);
});

test('preview variants use real scheduled catalog data, preserve meals/later sessions and default fixtures', () => {
  const modules = new Map();
  function load(url) {
    if (modules.has(url.href)) return modules.get(url.href);
    if (url.pathname.endsWith('.json')) return JSON.parse(fs.readFileSync(url, 'utf8'));
    const module = { exports: {} }; modules.set(url.href, module.exports);
    const code = ts.transpileModule(fs.readFileSync(url, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
    vm.runInNewContext(code, { module, exports: module.exports, Date, require: name => {
      assert(name.startsWith('.'), 'preview variants must not import account or provider services');
      return load(new URL(/\.(ts|json)$/.test(name) ? name : `${name}.ts`, url));
    } });
    return module.exports;
  }
  const { previewPlans } = load(new URL('../src/lib/preview-plans.ts', import.meta.url));
  const { scheduledItems } = load(new URL('../src/lib/plan-dashboard.ts', import.meta.url));
  const defaults = previewPlans(today);
  assert.equal(selectTrainingHero(scheduledItems(defaults, []), today).mode, 'strength');
  for (const [variant, mode, source] of [['cardio', 'cardio', 'day'], ['rest', 'rest', 'day'], ['upcoming', 'strength', 'upcoming'], ['unsupported', 'strength', 'day']]) {
    const plans = previewPlans(today, variant);
    const selected = selectTrainingHero(scheduledItems(plans, []), today, { allowUpcoming: true, todayDate: today });
    assert.equal(selected.mode, mode); assert.equal(selected.source, source);
    assert.equal(selected.date, variant === 'upcoming' ? '2026-12-03' : today);
    for (const id of ['preview-meals', 'preview-training-1']) assert.equal(JSON.stringify(plans.find(plan => plan.id === id).structured_payload), JSON.stringify(defaults.find(plan => plan.id === id).structured_payload));
    if (variant === 'unsupported') assert.equal(JSON.stringify(plans.map(plan => plan.structured_payload)), JSON.stringify(defaults.map(plan => plan.structured_payload)));
  }
});

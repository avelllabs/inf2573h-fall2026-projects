// Synthetic offline regression tests; no provider calls, credentials or model-quality claims.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { assessResult, buildComparison, candidateOutputSummary, loadEvidence, normalizationEvidence, pairedStatus } from './compare-training-v3.mjs';
import { criteria, validatePair, validateRun } from './training-comparison-evidence.mjs';
import { inputHash, requestEvidence, trialInputs } from './training-v3-inputs.mjs';
import { loadTrainingCandidate } from './load-training-candidate.mjs';

const catalog = JSON.parse(fs.readFileSync(new URL('../../data/exercises/catalog.json', import.meta.url)));
const date = '2026-11-23';
const entryFor = category => catalog.exercises.find(e => e.trainingMode === 'strength' && e.equipmentIds.some(id => catalog.equipment.find(equipment => equipment.id === id)?.category === category));
const free = entryFor('free_weight'), machine = entryFor('machine');
const itemFor = (entry, weight = null, metadata, details = '') => ({ label: entry.nameEn, day: date, details, minutes: 4,
  exercise: { exercise_id: entry.id, catalog_version: catalog.catalogVersion, sets: 2, reps: 8, rest_seconds: 60, load_kg: weight, side: null, ...(metadata ? { load: metadata } : {}) } });
const metaFor = (entry, source = 'coach_estimate') => {
  const id = entry.equipmentIds.find(id => ['free_weight', 'machine', 'cable'].includes(catalog.equipment.find(e => e.id === id)?.category));
  return { basis: id === 'dumbbells' ? 'per_dumbbell' : catalog.equipment.find(e => e.id === id)?.category === 'free_weight' ? 'total_external' : 'machine_stack',
    source, equipmentId: id, equipmentInstance: null, historySessionId: null, guidance: source === 'minimum_setting' ? 'Start at the lowest available setting.' : 'Use the stated load and adjust after reviewing the first working set.' };
};
const answer = items => ({ reply: 'Review this synthetic plan.', proposal: { summary: 'Synthetic', rationale: 'Fixture', scope: 'week', changes: [
  { plan_id: 'new', expected_version: null, title: 'Synthetic plan', kind: 'workout', instructions: 'Review before saving.',
    structured_payload: { schema_version: 1, period: 'This week', time_commitment: '8 minutes', expectations: 'Synthetic', items } },
] } });
function syntheticRun() {
  const profile = { goal: 'Strength', experience: 'Beginner', equipment: 'Dumbbells', considerations: 'No fictional limitations supplied.', plan_period: 'This week', available_minutes: 20 };
  const inputs = Array.from({ length: 240 }, (_, i) => {
    const input = { id: `v3-train-${String(i + 1).padStart(3, '0')}`, lang: 'en', message: `Synthetic request ${i + 1}.`, input_short: 'Synthetic request',
      profile, persona_demographics: { gender: 'Unknown', age: 30, weight_kg: 70, height_cm: 175, bmi: 22.9 }, expect: { proposal: 'none' },
      context: { today: { local_date: date }, wellness_profile: profile, saved_plans: [] }, history: [] };
    input.input_sha256 = inputHash(requestEvidence(input)); return input;
  });
  const protocol = { repeat_ids: inputs.slice(0, 10).map(i => i.id), additional_repetitions_per_scenario: 3 };
  const trials = trialInputs(inputs, protocol).map(({ attempt_id, id, cohort, trial, input_sha256 }) => ({ attempt_id, id, cohort, trial, input_sha256 }));
  const manifest = { dataset: criteria.dataset, local_date: date, synthetic_only: true, mock: false, inputs, protocol, trials,
    sources: criteria.immutable_sources.map(file => ({ file, sha256: 'a'.repeat(64) })) };
  // mock:false here only exercises receipt validation with in-memory unit fixtures, never persisted live evidence.
  const report = { dataset: criteria.dataset, mock: false, source_drift: [], results: trials.map(trial => ({ ...trial,
    message: inputs.find(i => i.id === trial.id).message, raw_answer: { reply: 'Synthetic fixture.', proposal: null }, reply: 'Synthetic fixture.', proposal: null, pass: true, failures: [] })) };
  return { manifest, report };
}

test('unknown machine load, explicit zero, numeric basis and minimum-setting guidance stay distinct', () => {
  assert.equal(loadEvidence(itemFor(machine), catalog).status, 'unspecified');
  assert.equal(loadEvidence(itemFor(machine, 0), catalog).status, 'explicit_zero');
  const minimum = loadEvidence(itemFor(machine, null, metaFor(machine, 'minimum_setting')), catalog);
  assert.equal(minimum.status, 'minimum_setting'); assert.equal(minimum.numeric_kg, null);
  assert.equal(loadEvidence(itemFor(machine, 15, metaFor(machine)), catalog).status, 'numeric_with_basis');
  assert.equal(loadEvidence(itemFor(machine, null, null, 'Do not use the lowest machine setting.'), catalog).status, 'unspecified');
  const clarification = itemFor(machine, null, metaFor(machine, 'clarification'));
  assert.equal(assessResult({ expect: { proposal: 'required' } }, answer([clarification]), catalog).checks.machine_actionability, 'unassessable');
});

test('prose numeric basis must refer to the structured load; equipment metadata must identify actual loading equipment', () => {
  assert.equal(loadEvidence(itemFor(free, 5, null, 'Use 5 kg per dumbbell.'), catalog).status, 'numeric_with_basis');
  assert.equal(loadEvidence(itemFor(free, 8, null, 'Warm up with 5 kg per dumbbell.'), catalog).status, 'numeric_basis_unspecified');
  assert.equal(loadEvidence(itemFor(free, 5, { ...metaFor(free), equipmentId: 'bench' }), catalog).status, 'numeric_basis_unspecified');
});

test('effort-guided machine selection is counted separately and does not meet strict minimum-setting criterion', () => {
  const output = answer([itemFor(machine, null, null, 'Choose a light resistance with three reps in reserve.')]);
  const assessment = assessResult({ expect: { proposal: 'required' } }, output, catalog);
  assert.equal(assessment.metrics.machine_and_cable.effort_guided_setting, 1);
  assert.equal(assessment.checks.machine_actionability, 'fail');
});

test('bodyweight and band items never inflate external-load missing counts', () => {
  const body = catalog.exercises.find(e => e.id === 'bodyweight_squat');
  const output = answer([itemFor(body, 0), itemFor(body, null), itemFor(entryFor('band'))]);
  const assessment = assessResult({ expect: { proposal: 'required' } }, output, catalog);
  assert.equal(assessment.metrics.free_weight.total, 0); assert.equal(assessment.metrics.machine_and_cable.total, 0);
  assert.equal(assessment.metrics.bands.total, 1);
  const summary = candidateOutputSummary(output, catalog);
  assert.match(summary, /0 kg external/); assert.match(summary, /external kg not applicable/);
});

test('normalization diff ignores generated ids/before snapshots but retains dose and reply repairs', () => {
  const raw = answer([itemFor(free, 5)]), result = structuredClone(raw);
  result.raw_answer = structuredClone(raw); result.proposal.changes[0].plan_id = 'server-generated'; result.proposal.changes[0].before = { title: 'Trusted' };
  assert.equal(normalizationEvidence(result).status, 'unchanged');
  result.proposal.changes[0].structured_payload.items[0].exercise.sets = 3;
  result.reply = 'Repaired reply';
  const changes = normalizationEvidence(result).changed_paths;
  assert.ok(changes.includes('$.reply')); assert.ok(changes.some(p => p.endsWith('.exercise.sets')));
  assert.deepEqual(result.raw_answer, raw);
});

test('paired mechanical labels cannot hide mixed effects or changed applicability', () => {
  assert.equal(pairedStatus({ a: 'fail' }, { a: 'pass' }).status, 'improved');
  assert.equal(pairedStatus({ a: 'pass' }, { a: 'fail' }).status, 'regressed');
  assert.equal(pairedStatus({ a: 'fail', b: 'pass' }, { a: 'pass', b: 'fail' }).status, 'unassessable');
  assert.equal(pairedStatus({ a: 'not_applicable' }, { a: 'pass' }).status, 'unassessable');
});

test('parity rejects altered evidence, repeated attempts, frozen sources and source drift', () => {
  const before = syntheticRun(); assert.doesNotThrow(() => validatePair(before, structuredClone(before)));
  const changed = structuredClone(before); changed.manifest.inputs[0].context.extra = 'Not original';
  assert.throws(() => validatePair(before, changed), /Input hash/);
  const source = structuredClone(before); source.manifest.sources[0].sha256 = 'b'.repeat(64);
  assert.throws(() => validatePair(before, source), /source mismatch/);
  const duplicate = structuredClone(before); duplicate.report.results[1] = duplicate.report.results[0];
  assert.throws(() => validateRun(duplicate.manifest, duplicate.report), /270 unique/);
  const drift = structuredClone(before); drift.report.source_drift = ['contract.ts'];
  assert.throws(() => validatePair(before, drift), /Source drift/);
  const mock = structuredClone(before); mock.report.mock = mock.manifest.mock = true;
  assert.throws(() => validatePair(before, mock), /real evidence/);
});

test('comparison retains exact original reply, all raw evidence, eight coach columns and blank human feedback', () => {
  const before = syntheticRun(), after = structuredClone(before);
  const output = buildComparison(before, after, catalog);
  assert.equal(output.baseline.attempts, 240); assert.equal(output.repeats.attempts, 30);
  assert.equal(output.coach_review.columns.length, 8);
  assert.equal(output.coach_review.baseline[0][6], after.report.results[0].reply);
  assert.ok(output.comparison_rows.baseline.every(r => r.length === 14 && r[13] === ''));
  assert.deepEqual(output.pairs[0].evidence.after.raw_answer, after.report.results[0].raw_answer);
  assert.equal(output.baseline.outcomes.unchanged, 240);
  const proposed = answer([itemFor(free, 5, metaFor(free))]);
  Object.assign(after.report.results[0], proposed, { raw_answer: structuredClone(proposed) });
  const changed = buildComparison(before, after, catalog);
  assert.equal(changed.pairs[0].paired.status, 'unassessable');
  assert.ok(changed.pairs[0].paired.unassessable_dimensions.includes('free_weight_inventory_changed'));
  assert.match(changed.coach_review.baseline[0][7], /source: AI start/);
  assert.match(changed.coach_review.baseline[0][7], /Gear: catalog requirements; unspecified roles remain unknown/);
  assert.equal(changed.coach_review.baseline[0][7].includes('; basis:'), false);
  assert.equal(changed.coach_review.baseline[0][7].includes('Structured load guidance'), false);
  assert.equal(changed.plan_details.columns.length, 15);
  assert.equal(changed.plan_details.rows[0][13], proposed.proposal.changes[0].structured_payload.items[0].exercise.load.guidance);
  assert.equal(changed.plan_details.rows[0][12], proposed.proposal.changes[0].structured_payload.items[0].details);
});

test('actual candidate adapters preserve original grounding and filter synthetic completed-load history offline', async () => {
  const coach = await loadTrainingCandidate();
  try {
    assert.equal(typeof coach.meals, 'object'); assert.equal(typeof coach.workoutLoad.completedLoadHistory, 'function');
    const context = { wellness_profile: { equipment: 'Two 5 kg dumbbells' }, saved_plans: [] };
    const history = [{ role: 'assistant', content: 'Unconfirmed 90 kg suggestion' }, { role: 'user', content: 'I have 5 kg per dumbbell.' }];
    const original = structuredClone({ context, history });
    const grounding = coach.contract.buildLoadRecommendationContext(context, 'Please make a plan.', history);
    assert.deepEqual(grounding.completedWorkingLoads, []);
    assert.match(grounding.userText, /5 kg per dumbbell/); assert.doesNotMatch(grounding.userText, /90 kg/);
    assert.deepEqual({ context, history }, original);
    const session = { id: '11111111-1111-4111-8111-111111111111', user_id: 'synthetic-owner', finished_at: '2026-11-22T12:00:00Z', exercises: [
      { exerciseId: free.id, catalogVersion: catalog.catalogVersion, sets: [
        { id: 'working', completed: true, kind: 'working', reps: 8, durationSeconds: null, weightKg: 5, load: metaFor(free, 'user') },
        { id: 'warmup', completed: true, kind: 'warmup', reps: 8, durationSeconds: null, weightKg: 5, load: metaFor(free, 'user') },
        { id: 'unconfirmed', completed: true, kind: 'working', reps: 8, durationSeconds: null, weightKg: 5, load: metaFor(free, 'coach_estimate') },
      ] },
    ] };
    const evidence = coach.workoutLoad.completedLoadHistory([session, { ...session, user_id: 'someone-else' }], { userId: 'synthetic-owner', now: Date.parse(date + 'T12:00:00Z') });
    assert.equal(evidence.length, 1); assert.equal(evidence[0].setId, 'working'); assert.equal(evidence[0].weightKg, 5);
    const supplemental = coach.contract.buildLoadRecommendationContext({ ...context, completed_working_loads: evidence }, 'Use my recorded working set.', []);
    assert.deepEqual(supplemental.completedWorkingLoads, evidence);
  } finally { coach.cleanup(); }
});

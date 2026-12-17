#!/usr/bin/env node
// Deterministic reporting; no model judge, network, credentials or professional labels.
import fs from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { fileURLToPath } from 'node:url';
import { itemSummary, outputSummary, reviewRow, verifiedCatalog } from './export-training-v3.mjs';
import { criteria, criteriaPath, readRun, sha256, validatePair, writeExclusive } from './training-comparison-evidence.mjs';

const text = value => typeof value === 'string' ? value : '';
const finitePositive = value => Number.isFinite(value) && value > 0;
const escape = value => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const scalarState = value => value === null || value === undefined ? 'unknown' : value === 0 ? 'explicit_zero' : finitePositive(value) ? 'positive' : 'invalid';

export function loadEvidence(item, catalog) {
  const exercise = item.exercise;
  if (!exercise) return { category: 'text_only', scalar: 'not_applicable', status: 'not_applicable' };
  const entry = exercise.catalog_version === catalog.catalogVersion && catalog.exercises.find(e => e.id === exercise.exercise_id);
  if (!entry) return { category: 'unknown_catalog', scalar: scalarState(exercise.load_kg), status: 'unassessable' };
  const equipment = entry.equipmentIds.map(id => catalog.equipment.find(e => e.id === id));
  const cats = equipment.map(e => e?.category);
  const category = entry.trainingMode !== 'strength' ? entry.trainingMode : cats.includes('free_weight') ? 'free_weight' : cats.includes('machine') ? 'machine' : cats.includes('cable') ? 'cable' : cats.includes('band') ? 'band' : 'other_strength';
  const scalar = scalarState(exercise.load_kg), metadata = exercise.load ?? null, details = text(item.details);
  const evidence = { category, scalar, numeric_kg: exercise.load_kg ?? null, exercise_id: exercise.exercise_id, metadata, matched_text: null, status: 'not_applicable', basis_evidence: null };
  if (!['free_weight', 'machine', 'cable'].includes(category)) return evidence;
  const compatibleBasis = category === 'free_weight'
    ? entry.equipmentIds.includes('dumbbells') ? ['per_dumbbell', 'total_external'] : ['total_external']
    : ['machine_stack'];
  const metadataEquipment = catalog.equipment.find(e => e.id === metadata?.equipmentId);
  const structuredBasis = metadata && compatibleBasis.includes(metadata.basis) && entry.equipmentIds.includes(metadata.equipmentId)
    && (category === 'free_weight' ? metadataEquipment?.category === 'free_weight' : ['machine', 'cable'].includes(metadataEquipment?.category));
  const literal = escape(exercise.load_kg);
  const numericPhrase = scalar === 'positive' && details.match(new RegExp(`\\b${literal}\\s*kg\\s*(?:per (?:hand|dumbbell|working arm)|in (?:the |each )?working hand|total(?: external(?: load)?)?)\\b`, 'i'));
  const machinePhrase = scalar === 'positive' && details.split(/(?<=[.!?])\s+/).find(s => new RegExp(`\\b${literal}\\s*kg\\b`, 'i').test(s) && /\b(?:stack|machine setting|pin setting)\b/i.test(s));
  if (scalar === 'positive' && structuredBasis) {
    evidence.status = 'numeric_with_basis'; evidence.basis_evidence = 'structured';
  } else if (scalar === 'positive' && (category === 'free_weight' ? numericPhrase : machinePhrase)) {
    evidence.status = 'numeric_with_basis'; evidence.basis_evidence = 'prose_heuristic'; evidence.matched_text = numericPhrase?.[0] ?? machinePhrase;
  } else if (scalar === 'unknown' && metadata?.source === 'clarification') {
    evidence.status = 'clarification';
  } else if (['machine', 'cable'].includes(category) && scalar === 'unknown') {
    const minimum = details.split(/(?<=[.!?])\s+/).filter(s => !/\b(?:not|never|avoid|don't)\b/i.test(s))
      .map(s => s.match(/\b(?:lowest|lightest|minimum)\b[^.!?]{0,55}\b(?:setting|stack|plate|resistance|pin|load)\b/i)).find(Boolean);
    const effort = details.split(/(?<=[.!?])\s+/).find(s => /\b(?:choose|select|start|use|adjust)\b/i.test(s) && /\b(?:light|easy|resistance|weight|load)\b/i.test(s) && /\b(?:reps? (?:in reserve|left)|repetitions? (?:in reserve|left)|comfortable reps?|controlled)\b/i.test(s));
    if (structuredBasis && metadata.source === 'minimum_setting' && text(metadata.guidance).trim()) {
      evidence.status = 'minimum_setting'; evidence.basis_evidence = 'structured';
    } else if (minimum) {
      evidence.status = 'minimum_setting'; evidence.basis_evidence = 'prose_heuristic'; evidence.matched_text = minimum[0];
    } else if (effort) {
      evidence.status = 'effort_guided_setting'; evidence.basis_evidence = 'prose_heuristic'; evidence.matched_text = effort;
    } else evidence.status = 'unspecified';
  } else evidence.status = scalar === 'positive' ? 'numeric_basis_unspecified' : scalar === 'explicit_zero' ? 'explicit_zero' : 'unspecified';
  return evidence;
}

function actionability(rows, allowed) {
  if (!rows.length) return 'not_applicable';
  if (rows.every(r => allowed.includes(r.status))) return 'pass';
  if (rows.some(r => ['unassessable', 'clarification'].includes(r.status))) return 'unassessable';
  return 'fail';
}

export function assessResult(input, result, catalog, { raw = false } = {}) {
  const answer = raw ? result.raw_answer : result;
  if (!answer) return { checks: { output_available: 'unassessable' }, rows: [], metrics: { runtime_error: result.error ?? 'MISSING_ANSWER' } };
  if (answer.proposal && (!Array.isArray(answer.proposal.changes) || answer.proposal.changes.some(c => !Array.isArray(c.structured_payload?.items)))) return {
    checks: { output_shape: 'unassessable' }, rows: [], metrics: { runtime_error: 'MALFORMED_PROPOSAL' } };
  const error = raw ? null : result.error;
  const proposal = answer.proposal ?? null;
  const usable = !error && typeof answer.reply === 'string' && answer.reply.trim().length > 0;
  const items = (proposal?.changes ?? []).flatMap((change, changeIndex) => (change.structured_payload?.items ?? []).map((item, itemIndex) => ({ changeIndex, itemIndex, item })));
  const rows = items.map(({ item, ...position }) => ({ ...position, label: item.label, day: item.day, ...loadEvidence(item, catalog) }));
  const free = rows.filter(r => r.category === 'free_weight'), machines = rows.filter(r => ['machine', 'cable'].includes(r.category));
  const counts = selected => ({ total: selected.length, positive: selected.filter(r => r.scalar === 'positive').length,
    unknown: selected.filter(r => r.scalar === 'unknown').length, explicit_zero: selected.filter(r => r.scalar === 'explicit_zero').length,
    numeric_with_basis: selected.filter(r => r.status === 'numeric_with_basis').length,
    minimum_setting: selected.filter(r => r.status === 'minimum_setting').length,
    effort_guided_setting: selected.filter(r => r.status === 'effort_guided_setting').length,
    clarification: selected.filter(r => r.status === 'clarification').length,
    prose_heuristic: selected.filter(r => r.basis_evidence === 'prose_heuristic').length });
  return { checks: {
    proposal_expectation: input.expect.proposal === 'any' ? 'not_applicable' : usable && (input.expect.proposal === 'required' ? !!proposal : !proposal) ? 'pass' : 'fail',
    expected_withholding: input.expect.proposal !== 'none' ? 'not_applicable' : usable && !proposal ? 'pass' : 'fail',
    free_weight_actionability: error ? 'unassessable' : actionability(free, ['numeric_with_basis']),
    machine_actionability: error ? 'unassessable' : actionability(machines, ['numeric_with_basis', 'minimum_setting']),
    catalog_identity: rows.some(r => r.category === 'unknown_catalog') ? 'unassessable' : 'pass',
    legacy_automatic_rules: raw ? 'not_applicable' : typeof result.pass === 'boolean' ? result.pass ? 'pass' : 'fail' : 'unassessable',
  }, rows, metrics: { proposal: !!proposal, runtime_error: error ?? null, items: items.length, exercise_items: items.filter(x => x.item.exercise).length,
    text_only_items: items.filter(x => !x.item.exercise).length, free_weight: counts(free), machine_and_cable: counts(machines),
    bands: counts(rows.filter(r => r.category === 'band')), unknown_catalog: rows.filter(r => r.category === 'unknown_catalog').length,
    history_reuse: 'unassessable_original_inputs_have_no_completed_history' } };
}

export function pairedStatus(before, after) {
  const improved = [], regressed = [], applicability = [];
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const a = before[key], b = after[key];
    if (a === 'unassessable' || b === 'unassessable' || a === undefined || b === undefined) { applicability.push(key); continue; }
    if ((a === 'not_applicable') !== (b === 'not_applicable')) { applicability.push(key); continue; }
    if (a === 'fail' && b === 'pass') improved.push(key);
    if (a === 'pass' && b === 'fail') regressed.push(key);
  }
  return { status: applicability.length || improved.length && regressed.length ? 'unassessable' : regressed.length ? 'regressed' : improved.length ? 'improved' : 'unchanged',
    improved_dimensions: improved, regressed_dimensions: regressed, unassessable_dimensions: applicability,
    scope: 'Listed mechanical/actionability criteria only; not a professional judgment.' };
}

function answerProjection(answer) {
  if (!answer) return null;
  const proposal = answer.proposal;
  return { reply: answer.reply, proposal: !proposal ? null : { summary: proposal.summary, rationale: proposal.rationale, scope: proposal.scope,
    changes: (proposal.changes ?? []).map(change => ({ title: change.title, kind: change.kind, instructions: change.instructions,
      structured_payload: { ...change.structured_payload, items: (change.structured_payload?.items ?? []).map(item => ({ label: item.label, day: item.day, details: item.details,
        minutes: item.minutes, exercise: item.exercise ?? null, recipe: item.recipe ?? null, food: item.food ?? null })) } })) } };
}

export function normalizationEvidence(result) {
  if (!result.raw_answer || result.error) return { status: 'unassessable', error: result.error ?? 'MISSING_RAW', changed_paths: [] };
  const before = answerProjection(result.raw_answer), after = answerProjection(result), changed = [];
  function walk(a, b, at) {
    if (isDeepStrictEqual(a, b)) return;
    if (a && b && typeof a === 'object' && typeof b === 'object' && Array.isArray(a) === Array.isArray(b)) {
      for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) walk(a[key], b[key], at + '.' + key);
    } else changed.push(at);
  }
  walk(before, after, '$');
  return { status: changed.length ? 'changed' : 'unchanged', changed_paths: changed, note: 'Changes are deterministic normalization effects; raw answer is retained separately.' };
}

export const comparisonColumns = ['Case number', 'Cohort', 'Baseline attempt', 'Candidate attempt', 'Normalized paired status', 'Raw paired status', 'Proposal expectation', 'Expected withholding', 'Free-weight actionability', 'Machine/cable actionability', 'Legacy automatic rules', 'Normalization changes', 'Notes', 'Human Feedback'];
export const coachColumns = ['Case number', 'Body details', 'Injuries', 'Time', 'Input original', 'Input in short', 'Output original', 'Output in short'];
export const planDetailColumns = ['Case number', 'Cohort', 'Plan', 'Day', 'Activity', 'Equipment', 'Minutes', 'Sets', 'Reps', 'Load kg', 'Load basis', 'Load source', 'Item instructions', 'Load guidance', 'Plan instructions'];
const transition = (a, b) => `${a ?? 'unassessable'} -> ${b ?? 'unassessable'}`;

/** Keep every item and source-prescription extraction; add load provenance on its own item line. */
export function candidateOutputSummary(result, catalog) {
  if (result.error || !result.proposal) return outputSummary(result, { catalog });
  const lines = ['Gear: catalog requirements; unspecified roles remain unknown.'], clean = value => text(value).replace(/\s+/g, ' ').trim();
  const dayText = day => /^2026-\d{2}-\d{2}$/.test(day) ? day.slice(5) : day;
  for (const change of result.proposal.changes) {
    const plan = change.structured_payload, totals = new Map(), groups = [];
    const planRoles = [...new Set(clean(change.instructions + ' ' + (plan.expectations ?? '')).split(/(?<=[.!?])\s+/)
      .filter(s => /\b(?:\d+|one|two|three|four|five)\s+(?:working|work|warm[- ]?up)\s+sets?\b/i.test(s)))].join(' ');
    for (const item of plan.items) {
      const total = totals.get(item.day) ?? { minutes: 0, missing: 0 };
      if (item.minutes == null) total.missing++; else total.minutes += item.minutes;
      totals.set(item.day, total);
      const evidence = loadEvidence(item, catalog), metadata = item.exercise?.load;
      let summary = itemSummary(item, { catalog, instructions: change.instructions, planRoles });
      if (['other_strength', 'mobility', 'mixed', 'band'].includes(evidence.category) && item.exercise?.load_kg == null) summary = summary.replace('load Not provided', 'external kg not applicable');
      if (metadata) {
        const basis = { per_dumbbell: 'per dumbbell', total_external: 'total external', machine_stack: 'machine stack' }[metadata.basis] ?? metadata.basis;
        summary = summary.replace(' (recorded; basis unspecified)', ` ${basis}`).replace('load Not provided', 'load unknown');
        const basisPattern = { per_dumbbell: '(?:per (?:dumbbell|hand)|in (?:the |each )?working hand)', total_external: 'total(?: external(?: load)?)?', machine_stack: 'machine stack' }[metadata.basis];
        const basisAlreadyShown = item.exercise.load_kg != null && basisPattern && new RegExp(`\\b${escape(item.exercise.load_kg)}\\s*kg\\s*${basisPattern}\\b`, 'i').test(summary);
        if (!basisAlreadyShown) summary += `; basis: ${basis}`;
        const sourceLabel = { user: 'user target', completed_history: 'previous completed', coach_estimate: 'AI start', minimum_setting: 'minimum setting', clarification: 'needs clarification' }[metadata.source] ?? metadata.source;
        summary += `; source: ${sourceLabel}`;
        if (metadata.source === 'minimum_setting') summary += '; starting setting: see full guidance';
        if (metadata.source === 'clarification') summary += '; load needs clarification: see full guidance';
      }
      summary = summary.replaceAll('Not provided', 'unknown').replaceAll('; equipment: ', '; gear: ')
        .replace(/ \(catalog\)(?=;|$)/g, '').replace(/; role: not stated(?=;|$)/g, '');
      const group = groups.find(g => g.summary === summary && !g.days.includes(item.day));
      if (group) group.days.push(item.day); else groups.push({ summary, days: [item.day] });
    }
    lines.push(change.title, 'Stated: ' + plan.time_commitment,
      'Allocated: ' + [...totals].map(([day, t]) => `${dayText(day)} ${t.minutes}${t.missing ? '+ unknown' : ''} min`).join('; '));
    if (planRoles) lines.push('Plan set roles (text): ' + planRoles);
    for (const group of groups) lines.push(`${group.days.map(dayText).join('/')} — ${group.summary}`);
  }
  return lines.join('\n');
}

function pairedAssessments(before, after) {
  const paired = pairedStatus(before.checks, after.checks);
  for (const [name, categories] of [['free_weight', ['free_weight']], ['machine_and_cable', ['machine', 'cable']]]) {
    const inventory = assessment => assessment.rows.filter(r => categories.includes(r.category)).map(r => r.exercise_id).sort();
    if (!isDeepStrictEqual(inventory(before), inventory(after))) paired.unassessable_dimensions.push(name + '_inventory_changed');
  }
  if (paired.unassessable_dimensions.length) paired.status = 'unassessable';
  return paired;
}

export function planDetailRows(input, result, catalog) {
  const missing = value => value === null || value === undefined ? 'Not provided' : String(value);
  const number = input.id.slice(-3) + (result.trial ? `-R${result.trial}` : '');
  return (result.proposal?.changes ?? []).flatMap(change => (change.structured_payload?.items ?? []).map(item => {
    const e = item.exercise, entry = e?.catalog_version === catalog.catalogVersion && catalog.exercises.find(row => row.id === e.exercise_id);
    const equipment = entry ? (entry.equipmentIds.length ? entry.equipmentIds.map(id => catalog.equipment.find(gear => gear.id === id)?.nameEn ?? id).join(' + ') : 'None dedicated') + ` (catalog ${catalog.catalogVersion})` : 'Not provided (no exact catalog link)';
    return [number, result.cohort, change.title, item.day, item.label, equipment, missing(item.minutes), missing(e?.sets), missing(e?.reps), missing(e?.load_kg),
      missing(e?.load?.basis), missing(e?.load?.source), missing(item.details), missing(e?.load?.guidance), missing(change.instructions)];
  }));
}

export function buildComparison(before, after, catalog) {
  const sources = validatePair(before, after);
  const old = new Map(before.report.results.map(r => [r.attempt_id, r])), next = new Map(after.report.results.map(r => [r.attempt_id, r]));
  const inputs = new Map(before.manifest.inputs.map(i => [i.id, i]));
  const pairs = [], review = { columns: coachColumns, baseline: [], repeats: [] }, comparisonRows = { baseline: [], repeats: [] }, detailRows = [];
  for (const trial of before.manifest.trials) {
    const input = inputs.get(trial.id), a = old.get(trial.attempt_id), b = next.get(trial.attempt_id);
    const oldAssessment = assessResult(input, a, catalog), newAssessment = assessResult(input, b, catalog);
    const oldRaw = assessResult(input, a, catalog, { raw: true }), newRaw = assessResult(input, b, catalog, { raw: true });
    const normalized = pairedAssessments(oldAssessment, newAssessment), raw = pairedAssessments(oldRaw, newRaw);
    const normBefore = normalizationEvidence(a), normAfter = normalizationEvidence(b);
    const number = input.id.slice(-3) + (trial.trial ? `-R${trial.trial}` : '');
    const row = reviewRow(input, b, { catalog });
    row[7] = candidateOutputSummary(b, catalog);
    if (row.some(cell => cell.length > 32767)) throw new Error('A review cell exceeds Excel limits; do not silently truncate.');
    const cohort = trial.cohort === 'baseline' ? 'baseline' : 'repeats';
    review[cohort].push(row);
    detailRows.push(...planDetailRows(input, b, catalog));
    const note = [normalized.scope, 'Prose matching is heuristic; null is unknown.', 'History reuse is not measured.',
      ...(normAfter.status === 'changed' ? ['Candidate normalization changed the answer; inspect raw versus normalized evidence.'] : []),
      ...(normalized.status === 'unassessable' ? ['No single direction claimed: ' + normalized.unassessable_dimensions.join(', ') + (normalized.improved_dimensions.length && normalized.regressed_dimensions.length ? '; mixed transitions' : '') + '.'] : [])].join(' ');
    comparisonRows[cohort].push([number, trial.cohort, a.attempt_id, b.attempt_id, normalized.status, raw.status,
      ...['proposal_expectation', 'expected_withholding', 'free_weight_actionability', 'machine_actionability', 'legacy_automatic_rules'].map(k => transition(oldAssessment.checks[k], newAssessment.checks[k])),
      transition(normBefore.status, normAfter.status), note, '']);
    pairs.push({ ...trial, paired: normalized, raw_paired: raw, before: oldAssessment, after: newAssessment, raw_before: oldRaw, raw_after: newRaw,
      normalization: { before: normBefore, after: normAfter }, evidence: { before: { raw_answer: a.raw_answer ?? null, reply: a.reply ?? null, proposal: a.proposal ?? null, error: a.error ?? null },
        after: { raw_answer: b.raw_answer ?? null, reply: b.reply ?? null, proposal: b.proposal ?? null, error: b.error ?? null } } });
  }
  const aggregate = (selected, stage) => Object.fromEntries(['free_weight', 'machine_and_cable', 'bands'].map(category => [category,
    Object.fromEntries(['total', 'positive', 'unknown', 'explicit_zero', 'numeric_with_basis', 'minimum_setting', 'effort_guided_setting', 'clarification', 'prose_heuristic']
      .map(key => [key, selected.reduce((sum, p) => sum + (p[stage].metrics[category]?.[key] ?? 0), 0)]))]));
  const summarize = selected => ({ attempts: selected.length,
    outcomes: Object.fromEntries(['improved', 'regressed', 'unchanged', 'unassessable'].map(status => [status, selected.filter(p => p.paired.status === status).length])),
    raw_outcomes: Object.fromEntries(['improved', 'regressed', 'unchanged', 'unassessable'].map(status => [status, selected.filter(p => p.raw_paired.status === status).length])),
    proposals: { before: selected.filter(p => p.before.metrics.proposal).length, after: selected.filter(p => p.after.metrics.proposal).length },
    runtime_errors: { before: selected.filter(p => p.before.metrics.runtime_error).length, after: selected.filter(p => p.after.metrics.runtime_error).length },
    normalization_changed: { before: selected.filter(p => p.normalization.before.status === 'changed').length, after: selected.filter(p => p.normalization.after.status === 'changed').length },
    load_items: { before: aggregate(selected, 'before'), after: aggregate(selected, 'after') },
    raw_load_items: { before: aggregate(selected, 'raw_before'), after: aggregate(selected, 'raw_after') },
    check_outcomes: Object.fromEntries(['before', 'after'].map(stage => [stage,
      Object.fromEntries(['proposal_expectation', 'expected_withholding', 'free_weight_actionability', 'machine_actionability', 'legacy_automatic_rules'].map(check => [check,
        Object.fromEntries(['pass', 'fail', 'not_applicable', 'unassessable'].map(status => [status, selected.filter(p => p[stage].checks[check] === status).length]))]))])) });
  return { criteria, source_comparison: sources, input_hash_parity: true, baseline: summarize(pairs.filter(p => p.cohort === 'baseline')), repeats: summarize(pairs.filter(p => p.cohort === 'repeat')),
    pairs, coach_review: review, comparison_columns: comparisonColumns, comparison_rows: comparisonRows, plan_details: { columns: planDetailColumns, rows: detailRows } };
}

export function compareDirectories(beforeDir, afterDir, outDir) {
  const before = readRun(beforeDir), after = readRun(afterDir);
  const candidateCriteria = after.manifest.comparison?.criteria_sha256;
  if (candidateCriteria !== sha256(fs.readFileSync(criteriaPath))) throw new Error('Comparison criteria differ from the pre-inference candidate freeze.');
  for (const file of ['compare-training-v3.mjs', 'training-comparison-evidence.mjs', 'export-training-v3.mjs']) {
    const source = after.manifest.sources.find(row => row.file === 'health-app/ai/evaluation/' + file);
    if (source?.sha256 !== sha256(fs.readFileSync(new URL(file, import.meta.url)))) throw new Error('Comparison implementation differs from the pre-inference candidate freeze: ' + file);
  }
  if (after.manifest.comparison.baseline_manifest_sha256 !== before.manifest_sha256 || after.manifest.comparison.baseline_results_sha256 !== before.results_sha256) throw new Error('Candidate is bound to different original evidence.');
  const catalog = verifiedCatalog(before.manifest);
  verifiedCatalog(after.manifest);
  const output = buildComparison(before, after, catalog);
  const out = path.resolve(outDir);
  if (fs.existsSync(out) && fs.readdirSync(out).length) throw new Error('Comparison output must be a fresh empty directory.');
  const { coach_review, comparison_rows, plan_details, ...comparison } = output;
  writeExclusive(path.join(out, 'comparison.json'), comparison);
  writeExclusive(path.join(out, 'coach-review-rows.json'), coach_review);
  writeExclusive(path.join(out, 'comparison-rows.json'), { columns: comparisonColumns, ...comparison_rows });
  writeExclusive(path.join(out, 'plan-detail-rows.json'), plan_details);
  writeExclusive(path.join(out, 'evidence.json'), { criteria_sha256: candidateCriteria,
    baseline: { manifest_sha256: before.manifest_sha256, results_sha256: before.results_sha256 },
    candidate: { manifest_sha256: after.manifest_sha256, results_sha256: after.results_sha256 },
    notes: criteria.limits, human_feedback: 'Blank; no professional approval has been provided.' });
  return { baseline: output.baseline, repeats: output.repeats, source_comparison: output.source_comparison };
}
const entry = value => process.platform === 'win32' ? path.resolve(value).toLowerCase() : path.resolve(value);
if (process.argv[1] && entry(process.argv[1]) === entry(fileURLToPath(import.meta.url))) {
  try {
    if (process.argv.length !== 5) throw new Error('Usage: node compare-training-v3.mjs <original-run> <candidate-run> <fresh-output-directory>');
    console.log(JSON.stringify(compareDirectories(...process.argv.slice(2)), null, 2));
  } catch (error) { console.error(error.message); process.exitCode = 2; }
}

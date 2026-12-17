#!/usr/bin/env node
// Exact-input candidate replay. The original corpus, runner and evidence stay unchanged.
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { grade } from '../../mobile/scripts/coach-eval/grade.mjs';
import { evalOptions } from '../../mobile/scripts/coach-eval/options.mjs';
import { createTelemetry } from './run-english-v2.mjs';
import { loadTrainingCandidate } from './load-training-candidate.mjs';
import { criteria, criteriaPath, readRun, root, sha256, writeExclusive } from './training-comparison-evidence.mjs';

const safeCode = error => /^[A-Za-z0-9_]{1,80}$/.test(error?.code ?? error?.name ?? '') ? (error.code ?? error.name) : 'UNKNOWN';
const ownSources = ['replay-training-v3.mjs', 'load-training-candidate.mjs', 'training-comparison-evidence.mjs', 'compare-training-v3.mjs', 'export-training-v3.mjs', 'load-history-comparison-criteria-v1.json'];

export async function main(args = process.argv.slice(2)) {
  let coach;
  try {
    const index = args.indexOf('--baseline');
    if (index < 0 || !args[index + 1] || args[index + 1].startsWith('--')) throw new Error('--baseline requires the complete original run directory.');
    const baselineDir = path.resolve(args[index + 1]);
    const rest = args.filter((_, i) => i !== index && i !== index + 1);
    const prepareOnly = rest.includes('--prepare-only');
    const options = evalOptions(rest.filter(arg => arg !== '--prepare-only'));
    if (options.today !== criteria.local_date || options.categories) throw new Error('Use the frozen date 2026-11-23 and no category filter.');
    const before = readRun(baselineDir);
    if (options.only?.some(id => !before.manifest.inputs.some(input => input.id === id))) throw new Error('Unknown replay input.');
    const out = path.resolve(options.out);
    if (out === baselineDir || fs.existsSync(out) && fs.readdirSync(out).length) throw new Error('Replay requires a fresh empty output directory.');
    // Freeze both the complete original inputs and complete protocol, even in a bounded smoke run.
    const inputs = structuredClone(before.manifest.inputs), originalTrials = structuredClone(before.manifest.trials);
    const trials = originalTrials.filter(t => !options.only || options.only.includes(t.id));
    coach = await loadTrainingCandidate();
    const sourcePaths = [...new Set([...before.manifest.sources.map(s => s.file), ...coach.sources.map(s => s.file), ...ownSources.map(file => 'health-app/ai/evaluation/' + file)])];
    const sources = sourcePaths.map(file => ({ file, sha256: sha256(fs.readFileSync(path.join(root, file))) }));
    for (const source of coach.sources) if (sources.find(s => s.file === source.file)?.sha256 !== source.sha256) throw new Error('Source changed while loading candidate adapters.');
    for (const file of criteria.immutable_sources) if (sources.find(s => s.file === file)?.sha256 !== before.manifest.sources.find(s => s.file === file)?.sha256) throw new Error('Frozen input, grader or catalog source changed.');
    const manifest = {
      version: 1, dataset: before.manifest.dataset, created_at: new Date().toISOString(), prepare_only: prepareOnly,
      source_commit: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
      source_note: 'Candidate adapter replay; exact original inputs retained. Git commit is only the base; hashes bind evaluated bytes.',
      sources, configured_model: coach.contract.MODEL, reasoning_effort: 'low', temperature: 'not specified',
      local_date: before.manifest.local_date, evaluation_timezone: before.manifest.evaluation_timezone,
      node_version: process.version, concurrency: options.concurrency, mock: options.mock, synthetic_only: true,
      protocol: structuredClone(before.manifest.protocol), selected_attempts: trials.length,
      inputs, trials: originalTrials, execution_trials: trials,
      comparison: { version: criteria.version, criteria_sha256: sha256(fs.readFileSync(criteriaPath)),
        baseline_manifest_sha256: before.manifest_sha256, baseline_results_sha256: before.results_sha256,
        original_protocol_note: 'Original input-policy wording describes the baseline. Candidate production sources can change; input bytes cannot.',
        history_reuse: 'Not measured: exact original inputs contain no completed-workout history.' },
      limitations: criteria.limits,
    };
    // No credential read or provider call is needed for preparation.
    if (prepareOnly) {
      writeExclusive(path.join(out, 'manifest-inputs.json'), manifest);
      console.log(JSON.stringify({ prepared: inputs.length, attempts: trials.length, provider_calls: 0, criteria: criteria.version }));
      return 0;
    }
    const key = options.mock ? 'mock' : process.env.OPENAI_API_KEY;
    if (!key) throw new Error('Approved OPENAI_API_KEY is required for live replay.');
    writeExclusive(path.join(out, 'manifest-inputs.json'), manifest);
    const results = [], redirect = coach.scope.scopeRedirect();
    const byId = new Map(inputs.map(input => [input.id, input]));
    const run = async trial => {
      const input = byId.get(trial.id), telemetry = createTelemetry({ message: input.message, mock: options.mock });
      const started = Date.now();
      const result = { ...trial, category: input.category, lang: 'en', message: input.message, started_at: new Date(started).toISOString() };
      try {
        coach.contract.parseRequest({ request_id: randomUUID(), message: input.message, local_date: manifest.local_date });
        const raw = await coach.provider.generateScopedReply(key, input.message.trim(), structuredClone(input.context), structuredClone(input.history), telemetry.fetcher, 80000);
        result.raw_answer = structuredClone(raw);
        const loadContext = coach.contract.buildLoadRecommendationContext(input.context, input.message, input.history);
        const normalized = coach.contract.normalizeResponse(raw, structuredClone(input.context.saved_plans), () => randomUUID(), manifest.local_date, loadContext);
        result.reply = normalized.reply; result.proposal = normalized.proposal;
      } catch (error) { result.error = safeCode(error); }
      result.ms = Date.now() - started;
      result.usage = telemetry.usage; result.events = telemetry.events; result.fetch_attempt_events = telemetry.fetch_attempt_events;
      result.failures = grade(input, result, { today: manifest.local_date, redirect }); result.pass = result.failures.length === 0;
      result.review_status = 'Professional review pending';
      fs.appendFileSync(path.join(out, 'results.jsonl'), JSON.stringify(result) + '\n'); results.push(result);
      console.log(`${results.length}/${trials.length} ${result.pass ? 'PASS' : 'FAIL'} ${result.attempt_id} ${result.ms}ms`);
    };
    const queue = [...trials];
    await Promise.all(Array.from({ length: options.concurrency }, async () => { while (queue.length) await run(queue.shift()); }));
    results.sort((a, b) => trials.findIndex(t => t.attempt_id === a.attempt_id) - trials.findIndex(t => t.attempt_id === b.attempt_id));
    const drift = sources.filter(s => !fs.existsSync(path.join(root, s.file)) || sha256(fs.readFileSync(path.join(root, s.file))) !== s.sha256).map(s => s.file);
    writeExclusive(path.join(out, 'results.json'), { dataset: manifest.dataset, mock: options.mock, completed_at: new Date().toISOString(), source_drift: drift, results });
    console.log(JSON.stringify({ outputs: results.length, baseline: results.filter(r => r.cohort === 'baseline').length, repeats: results.filter(r => r.cohort === 'repeat').length, source_drift: drift }));
    return drift.length ? 2 : results.every(r => r.pass) ? 0 : 1;
  } catch (error) {
    console.error(`Replay failed: ${safeCode(error)}${error.message && !/https?:|sk-|bearer|api.key/i.test(error.message) ? ' ' + error.message : ''}`);
    return 2;
  } finally { coach?.cleanup(); }
}
const entry = value => process.platform === 'win32' ? path.resolve(value).toLowerCase() : path.resolve(value);
if (process.argv[1] && entry(process.argv[1]) === entry(fileURLToPath(import.meta.url))) process.exitCode = await main();

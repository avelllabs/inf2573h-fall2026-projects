import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { inputHash, requestEvidence, trialInputs } from './training-v3-inputs.mjs';

export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
export const criteriaPath = new URL('load-history-comparison-criteria-v1.json', import.meta.url);
export const criteria = JSON.parse(fs.readFileSync(criteriaPath, 'utf8'));
export const root = path.resolve(import.meta.dirname, '../../..');
export const normalizedPath = file => file.replaceAll('\\', '/');
const assert = (condition, message) => { if (!condition) throw new Error(message); };

export function validateManifest(manifest) {
  assert(manifest.dataset === criteria.dataset && manifest.local_date === criteria.local_date, 'Wrong frozen dataset or date.');
  assert(manifest.synthetic_only === true && manifest.inputs?.length === 240 && new Set(manifest.inputs.map(i => i.id)).size === 240, 'Expected 240 unique synthetic inputs.');
  assert(manifest.inputs.every(i => i.lang === 'en' && inputHash(requestEvidence(i)) === i.input_sha256), 'Input hash or English-input contract mismatch.');
  const expected = trialInputs(manifest.inputs, manifest.protocol).map(({ attempt_id, id, cohort, trial, input_sha256 }) => ({ attempt_id, id, cohort, trial, input_sha256 }));
  assert(expected.length === 270 && isDeepStrictEqual(manifest.trials, expected), 'The 240 baseline plus same 30 trials must match the original protocol exactly.');
  assert(new Set(manifest.sources?.map(s => normalizedPath(s.file))).size === manifest.sources?.length, 'Duplicate source evidence.');
  return manifest;
}

export function validateRun(manifest, report, { allowMock = false } = {}) {
  validateManifest(manifest);
  assert(!manifest.prepare_only && (allowMock || !manifest.mock && !report.mock), 'Expected executed real evidence, not preparation or mock.');
  assert(report.dataset === manifest.dataset && report.mock === manifest.mock, 'Run/manifest identity mismatch.');
  assert(Array.isArray(report.source_drift) && report.source_drift.length === 0, 'Source drift invalidates paired interpretation.');
  assert(report.results?.length === 270 && new Set(report.results.map(r => r.attempt_id)).size === 270, 'Expected 270 unique results.');
  const byAttempt = new Map(report.results.map(r => [r.attempt_id, r]));
  for (const trial of manifest.trials) {
    const result = byAttempt.get(trial.attempt_id), input = manifest.inputs.find(i => i.id === trial.id);
    assert(result && ['id', 'cohort', 'trial', 'input_sha256'].every(k => result[k] === trial[k]) && result.message === input.message, 'Result identity/input mismatch.');
    assert(result.error || result.raw_answer && typeof result.reply === 'string' && Object.hasOwn(result, 'proposal'), 'Missing raw or normalized answer evidence.');
  }
  return report;
}

export function readRun(directory, options) {
  const manifestBytes = fs.readFileSync(path.join(directory, 'manifest-inputs.json'));
  const reportBytes = fs.readFileSync(path.join(directory, 'results.json'));
  const manifest = JSON.parse(manifestBytes), report = JSON.parse(reportBytes);
  validateRun(manifest, report, options);
  const checkpointPath = path.join(directory, 'results.jsonl');
  assert(fs.existsSync(checkpointPath), 'Run checkpoints are required.');
  const checkpoints = fs.readFileSync(checkpointPath, 'utf8').trim().split('\n').map(line => JSON.parse(line));
  assert(checkpoints.length === 270 && new Set(checkpoints.map(r => r.attempt_id)).size === 270, 'Checkpoint count/identity mismatch.');
  const byId = new Map(checkpoints.map(r => [r.attempt_id, r]));
  assert(report.results.every(r => isDeepStrictEqual(r, byId.get(r.attempt_id))), 'Final results differ from checkpoints.');
  return { directory: path.resolve(directory), manifest, report, manifest_sha256: sha256(manifestBytes), results_sha256: sha256(reportBytes) };
}

export function sourceComparison(before, after) {
  const a = new Map(before.sources.map(s => [normalizedPath(s.file), s.sha256]));
  const b = new Map(after.sources.map(s => [normalizedPath(s.file), s.sha256]));
  const changed = [], added = [], removed = [];
  for (const [file, digest] of a) { if (!b.has(file)) removed.push(file); else if (digest !== b.get(file)) changed.push(file); }
  for (const file of b.keys()) if (!a.has(file)) added.push(file);
  const immutableMismatches = criteria.immutable_sources.filter(file => !a.has(file) || a.get(file) !== b.get(file));
  return { changed, added, removed, immutable_mismatches: immutableMismatches, same_all_source_hashes: !changed.length && !added.length && !removed.length };
}

export function validatePair(before, after) {
  validateRun(before.manifest, before.report);
  validateRun(after.manifest, after.report);
  assert(isDeepStrictEqual(before.manifest.inputs, after.manifest.inputs), 'Candidate inputs differ from original evidence.');
  assert(isDeepStrictEqual(before.manifest.trials, after.manifest.trials), 'Candidate trial selection/order differs.');
  const sources = sourceComparison(before.manifest, after.manifest);
  assert(!sources.immutable_mismatches.length, 'Frozen corpus, grader or catalog source mismatch.');
  return sources;
}

export function writeExclusive(file, data) {
  fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' });
}

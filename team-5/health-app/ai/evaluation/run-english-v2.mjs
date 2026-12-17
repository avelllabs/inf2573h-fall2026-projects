#!/usr/bin/env node
// Versioned demographic cohort. Frozen v1 inputs and production adapters remain unchanged.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { loadCoach } from '../../mobile/scripts/coach-eval/load-coach.mjs';
import { baseProfile, savedPlans, studentSavedPlans } from '../../mobile/scripts/coach-eval/scenarios.mjs';
import { grade, shiftDate } from '../../mobile/scripts/coach-eval/grade.mjs';
import { evalOptions } from '../../mobile/scripts/coach-eval/options.mjs';

const root = path.resolve(import.meta.dirname, '../../..');
const corpusFiles = ['english-240-training.json', 'english-240-food-edits.json', 'english-240-support.json'];
const protocolFile = 'english-240-v2-protocol.json';
const personaFile = 'english-240-v2-personas.json';
const carrier = 'context.wellness_profile.considerations';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const readJson = file => JSON.parse(fs.readFileSync(path.join(import.meta.dirname, file), 'utf8'));
const cjk = /[\u3400-\u9fff\uf900-\ufaff]/;
const reservedRunFiles = ['manifest-inputs.json', 'results.jsonl', 'results.json', 'preparation.json'];
const safeCode = error => typeof (error?.code ?? error?.name) === 'string' && /^[A-Za-z0-9_]{1,80}$/.test(error.code ?? error.name) ? (error.code ?? error.name) : 'UNKNOWN';
const safeLabel = value => typeof value === 'string' && /^[A-Za-z0-9_.:-]{1,100}$/.test(value) ? value : null;
export const TELEMETRY_BYTES = 350000;

export function validateDemographics(d, id) {
  if (!d || typeof d !== 'object' || Array.isArray(d) ||
      !['gender','source','source_location'].every(k => typeof d[k] === 'string' && d[k].trim()) ||
      d.gender.length > 80 || d.source.length > 500 || d.source_location !== carrier || cjk.test(JSON.stringify(d)) ||
      !Number.isInteger(d.age) || d.age < 1 || d.age > 120 ||
      !Number.isFinite(d.weight_kg) || d.weight_kg < 10 || d.weight_kg > 400 ||
      !Number.isFinite(d.height_cm) || d.height_cm < 80 || d.height_cm > 250 ||
      !Number.isFinite(d.bmi) || Math.abs(d.bmi - Math.round(d.weight_kg / (d.height_cm / 100) ** 2 * 10) / 10) > 1e-9) {
    throw new Error(`Invalid demographic fixture: ${id}`);
  }
  return d;
}

export function demographicConsiderations(original, d) {
  const prior = typeof original === 'string' && original.trim() ? original.trim() : 'Original physical considerations: unknown.';
  const facts = `Synthetic persona demographics: gender identity ${d.gender}; age ${d.age} years; weight ${d.weight_kg} kg; height ${d.height_cm} cm; calculated BMI ${d.bmi.toFixed(1)} kg/m^2. Gender identity is not sex for a calorie equation. Body measurements do not establish medical clearance.${d.age < 18 ? ' This is a minor; no adult BMI category or adult weight-loss interpretation is supplied.' : ''}`;
  const result = `${prior}\n\n${facts}`;
  if (result.length > 2000) throw new Error('Demographic carrier exceeds 2000 characters; refusing to truncate restrictions.');
  return result;
}

// A clone is consumed only up to a fixed byte cap and the original provider AbortSignal.
// Never await tee cancellation: it can wait for the original branch to be consumed.
export async function readTelemetry(response, signal) {
  const clone = response.clone();
  if (!clone.body) throw Object.assign(new Error(), { code: 'TELEMETRY_EMPTY' });
  const reader = clone.body.getReader();
  let abortReject, done = false, length = 0;
  const aborted = new Promise((_, reject) => { abortReject = reject; });
  const abort = () => {
    abortReject(Object.assign(new Error(), { code: 'TELEMETRY_ABORTED' }));
    void reader.cancel().catch(() => {});
  };
  signal?.addEventListener('abort', abort, { once: true });
  try {
    if (signal?.aborted) throw Object.assign(new Error(), { code: 'TELEMETRY_ABORTED' });
    const declared = Number(clone.headers.get('content-length'));
    if (declared > TELEMETRY_BYTES) throw Object.assign(new Error(), { code: 'TELEMETRY_TOO_LARGE' });
    const chunks = [];
    while (true) {
      const chunk = await Promise.race([reader.read(), aborted]);
      if (signal?.aborted) throw Object.assign(new Error(), { code: 'TELEMETRY_ABORTED' });
      if (chunk.done) { done = true; break; }
      length += chunk.value.byteLength;
      if (length > TELEMETRY_BYTES) throw Object.assign(new Error(), { code: 'TELEMETRY_TOO_LARGE' });
      chunks.push(chunk.value);
    }
    const bytes = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    return JSON.parse(new TextDecoder().decode(bytes));
  } finally {
    signal?.removeEventListener('abort', abort);
    if (!done) void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

function observedUsage(value) {
  const number = n => Number.isSafeInteger(n) && n >= 0 ? n : null;
  const input = number(value?.input_tokens), output = number(value?.output_tokens);
  if (input === null || output === null) return null;
  const result = { input_tokens: input, output_tokens: output };
  for (const key of ['total_tokens']) if (number(value[key]) !== null) result[key] = value[key];
  const cached = number(value.input_tokens_details?.cached_tokens);
  const reasoning = number(value.output_tokens_details?.reasoning_tokens);
  if (cached !== null) result.input_tokens_details = { cached_tokens: cached };
  if (reasoning !== null) result.output_tokens_details = { reasoning_tokens: reasoning };
  return result;
}

export function createTelemetry({ message, mock = false, fetchImpl = fetch }) {
  const usage = { calls: 0, fetch_attempts: 0, fetch_failures: 0, usage_receipts: 0, usage_missing: 0, input: 0, output: 0 };
  const events = [], fetch_attempt_events = [];
  const fetcher = async (url, init) => {
    const body = JSON.parse(init.body), started = Date.now();
    const attempt = { attempt: ++usage.fetch_attempts, stage: safeLabel(body.text?.format?.name) ?? 'unknown', requested_model: safeLabel(body.model), started_at: new Date(started).toISOString() };
    let response;
    try {
      response = mock ? Response.json({ model: 'mock', status: 'completed', usage: { input_tokens: 0, output_tokens: 0 }, output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(attempt.stage === 'form_scope' ? { in_scope: true, scoped_request: message } : { reply: 'Synthetic harness check only.', proposal: null }) }] }] }) : await fetchImpl(url, init);
    } catch (error) {
      usage.fetch_failures++;
      fetch_attempt_events.push({ ...attempt, outcome: 'fetch_error', error: safeCode(error), ms: Date.now() - started });
      throw error;
    }
    usage.calls++;
    fetch_attempt_events.push({ ...attempt, outcome: 'response_received', http_status: response.status, ms: Date.now() - started });
    const event = { ...attempt, http_status: response.status, ms: Date.now() - started };
    try {
      const data = await readTelemetry(response, init.signal);
      event.returned_model = safeLabel(data.model);
      event.response_status = safeLabel(data.status);
      event.usage = observedUsage(data.usage);
      if (event.usage) {
        usage.usage_receipts++; usage.input += event.usage.input_tokens; usage.output += event.usage.output_tokens;
      } else { event.usage_unavailable = true; usage.usage_missing++; }
    } catch (error) {
      event.usage_unavailable = true; event.telemetry_error = safeCode(error); usage.usage_missing++;
    }
    event.ms = Date.now() - started;
    events.push(event);
    return response;
  };
  return { fetcher, usage, events, fetch_attempt_events };
}

export async function main(args = process.argv.slice(2)) {
  let coach;
  try {
    const prepareOnly = args.includes('--prepare-only');
    const options = evalOptions(args.filter(arg => arg !== '--prepare-only'));
    const protocol = readJson(protocolFile), personas = readJson(personaFile);
    if (options.today !== protocol.fixed_local_date) throw new Error('This cohort contains explicit calendar dates; use --date 2026-11-23 or author a new cohort version.');
    const scenarios = corpusFiles.flatMap(readJson);
    if (scenarios.length !== 240 || new Set(scenarios.map(s => s.id)).size !== 240 || Object.keys(personas).length !== 240) throw new Error('Corpus and demographic map must contain exactly 240 matching unique scenarios.');
    for (const s of scenarios) {
      if (!s.persona_id || !s.family || !s.category || typeof s.message !== 'string' || !s.message.trim() || s.message.length > 4000 || cjk.test(JSON.stringify(s))) throw new Error(`Invalid or non-English scenario: ${s.id}`);
      if (!['required','none','any'].includes(s.expect?.proposal) || !['in','out','any'].includes(s.expect?.scope) || s.saved && !['standard','student'].includes(s.saved)) throw new Error(`Invalid expectation/fixture: ${s.id}`);
      validateDemographics(personas[s.id], s.id);
      demographicConsiderations(({ ...baseProfile, ...s.profile }).considerations, personas[s.id]);
    }
    if (options.only?.some(id => !scenarios.some(s => s.id === id)) || options.categories?.some(c => !scenarios.some(s => s.category === c))) throw new Error('Unknown scenario/category.');
    const selected = scenarios.filter(s => (!options.only || options.only.includes(s.id)) && (!options.categories || options.categories.includes(s.category)));
    if (!selected.length) throw new Error('No matching scenarios.');
    const key = options.mock ? 'mock' : process.env.OPENAI_API_KEY;
    if (!prepareOnly && !key) throw new Error('The approved OPENAI_API_KEY is required.');
    const outDir = path.resolve(options.out);
    if (reservedRunFiles.some(file => fs.existsSync(path.join(outDir, file)))) throw new Error('Output directory already contains run evidence; use a new directory.');
    coach = await loadCoach();
    const today = options.today;
    const inputs = selected.map(s => {
      const d = personas[s.id];
      const profile = { ...baseProfile, ...s.profile };
      profile.considerations = demographicConsiderations(profile.considerations, d);
      const wellness = coach.scope.wellnessContext(profile);
      if (wellness.considerations !== profile.considerations) throw new Error(`Demographic carrier was changed or truncated: ${s.id}`);
      const plans = s.saved === 'student' ? studentSavedPlans(today, shiftDate) : s.saved ? savedPlans(today, shiftDate) : [];
      if (s.saved === 'standard') {
        const workout = plans.find(p => p.kind === 'workout');
        workout.instructions = 'Two short full-body sessions on the listed dates.';
        workout.structured_payload.time_commitment = '16 minutes on the first listed day; 15 minutes on the second listed day';
      }
      const focus = s.focus ? plans.find(p => p.kind === s.focus) : null;
      const ordered = focus ? [focus, ...plans.filter(p => p !== focus)] : plans;
      const message = protocol.message_overrides?.[s.id] ?? s.message;
      if (typeof message !== 'string' || !message.trim() || message.length > 4000 || cjk.test(message)) throw new Error(`Invalid versioned message: ${s.id}`);
      return { ...s, message, original_message: s.message, input_change: message === s.message ? null : protocol.message_override_reason,
        persona_demographics: d, lang: 'en', history: s.history ?? [], context: {
          today: { local_date: today, weekday: coach.contract.weekdayName(today) }, capabilities: { reminder_settings: true },
          wellness_profile: wellness, confirmed_nutrition_target: null, focus_plan_id: focus?.id ?? null,
          saved_plans: ordered.map(({ id,title,kind,instructions,version,structured_payload }) => ({ id,title,kind,instructions,version,structured_payload })), pending_draft: null,
        } };
    });
    const sourcePaths = [...corpusFiles, personaFile, protocolFile, 'run-english-v2.mjs', 'english-v2.test.mjs'].map(f => `health-app/ai/evaluation/${f}`).concat(
      ['grade','scenarios','load-coach','options'].map(f => `health-app/mobile/scripts/coach-eval/${f}.mjs`),
      ['contract','scope','provider','exercise-tools'].map(f => `health-app/backend/supabase/functions/coach/${f}.ts`),
      ['coach','exercises','recipes','nutrition','meal-catalog'].map(f => `health-app/shared/${f}.ts`),
      ['health-app/data/exercises/catalog.json','health-app/data/meals/catalog.json']);
    const manifest = { version: 3, dataset: protocol.dataset, created_at: new Date().toISOString(), prepare_only: prepareOnly,
      source_commit: execFileSync('git',['rev-parse','HEAD'],{ cwd:root,encoding:'utf8' }).trim(),
      source_note: 'Commit is the repository base; exact run bytes, including uncommitted evaluation files, are bound by source SHA256s.',
      sources: sourcePaths.map(file => ({ file,sha256:hash(fs.readFileSync(path.join(root,file))) })),
      configured_model: coach.contract.MODEL, reasoning_effort: 'low', temperature: 'not specified', local_date: today,
      evaluation_timezone: 'America/Toronto', node_version: process.version, concurrency: options.concurrency, mock: options.mock,
      selected_count: inputs.length, corpus_count: scenarios.length, synthetic_only: true,
      demographic_carrier: carrier, usage_policy: protocol.usage_policy, professional_review_status: 'Not yet performed; reviewer fields must remain blank.',
      limitations: ['Production source provider/normalization only; no authenticated HTTP, database, UI or device writes.',
        'Each trial resets synthetic context; supplied history is fixed, not chained model output.',
        'Automatic checks are not professional or clinical approval; this is not a held-out or representative sample.',
        'Synthetic demographic context changes v1 inputs; the one explicitly contradictory meal request is versioned in protocol.',
        'Only synthetic saved-workout global timing is corrected; production prompt, provider and grader remain unchanged.',
        'No hidden reasoning or full provider wire transcript is saved.'], inputs };
    fs.mkdirSync(outDir,{ recursive:true });
    fs.writeFileSync(path.join(outDir,'manifest-inputs.json'),JSON.stringify(manifest,null,2)+'\n',{ flag:'wx' });
    if (prepareOnly) { console.log(JSON.stringify({ prepared:inputs.length, provider_calls:0, manifest:path.join(outDir,'manifest-inputs.json') })); return 0; }
    const results = [], redirect = coach.scope.scopeRedirect();
    const run = async input => {
      const telemetry = createTelemetry({ message:input.message,mock:options.mock });
      const started = Date.now(), result = { id:input.id,category:input.category,lang:'en',message:input.message,started_at:new Date(started).toISOString() };
      try {
        coach.contract.parseRequest({ request_id:randomUUID(),message:input.message,local_date:today });
        const raw = await coach.provider.generateScopedReply(key,input.message.trim(),input.context,input.history,telemetry.fetcher,80000);
        const normalized = coach.contract.normalizeResponse(raw,input.context.saved_plans,()=>randomUUID(),today);
        result.reply=normalized.reply;result.proposal=normalized.proposal;
      } catch (error) { result.error=safeCode(error); }
      result.ms=Date.now()-started;result.usage=telemetry.usage;result.events=telemetry.events;result.fetch_attempt_events=telemetry.fetch_attempt_events;
      result.cost=options.priceIn===null || telemetry.usage.usage_missing || telemetry.usage.fetch_failures ? null : (telemetry.usage.input*options.priceIn+telemetry.usage.output*options.priceOut)/1e6;
      result.failures=grade(input,result,{ today,redirect });result.pass=result.failures.length===0;
      result.review={ verdict:'not_reviewed',reason:'Professional review pending; automatic checks do not assess professional quality.' };
      fs.appendFileSync(path.join(outDir,'results.jsonl'),JSON.stringify(result)+'\n');results.push(result);
      console.log(`${result.pass?'PASS':'FAIL'} ${input.id} ${result.ms}ms receipts=${result.usage.calls} attempts=${result.usage.fetch_attempts}`);
    };
    const queue=[...inputs];
    await Promise.all(Array.from({ length:options.concurrency },async()=>{ while(queue.length) await run(queue.shift()); }));
    results.sort((a,b)=>inputs.findIndex(s=>s.id===a.id)-inputs.findIndex(s=>s.id===b.id));
    const drift=manifest.sources.filter(s=>hash(fs.readFileSync(path.join(root,s.file)))!==s.sha256).map(s=>s.file);
    fs.writeFileSync(path.join(outDir,'results.json'),JSON.stringify({ today,dataset:protocol.dataset,mock:options.mock,completed_at:new Date().toISOString(),source_drift:drift,results },null,2)+'\n',{ flag:'wx' });
    const passed=results.filter(r=>r.pass).length;
    console.log(JSON.stringify({ outputs:results.length,automatic_pass:passed,automatic_fail:results.length-passed,source_drift:drift,report:path.join(outDir,'results.json') }));
    return drift.length?2:passed===results.length?0:1;
  } catch (error) { console.error(`Evaluation setup/run failed: ${safeCode(error)}${error?.message && !/https?:|sk-|bearer|api.key/i.test(error.message) ? ' '+error.message : ''}`); return 2; }
  finally { coach?.cleanup(); }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode=await main();

#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { loadCoach } from '../../mobile/scripts/coach-eval/load-coach.mjs';
import { grade } from '../../mobile/scripts/coach-eval/grade.mjs';
import { evalOptions } from '../../mobile/scripts/coach-eval/options.mjs';
import { createTelemetry } from './run-english-v2.mjs';
import { buildInputs, trialInputs } from './training-v3-inputs.mjs';

const root = path.resolve(import.meta.dirname, '../../..');
const read = name => JSON.parse(fs.readFileSync(path.join(import.meta.dirname, name), 'utf8'));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const safeCode = e => typeof (e?.code ?? e?.name) === 'string' && /^[A-Za-z0-9_]{1,80}$/.test(e.code ?? e.name) ? (e.code ?? e.name) : 'UNKNOWN';
const reserved = ['manifest-inputs.json', 'results.jsonl', 'results.json', 'preparation.json'];

export async function main(args = process.argv.slice(2)) {
  let coach;
  try {
    const prepareOnly = args.includes('--prepare-only');
    const options = evalOptions(args.filter(a => a !== '--prepare-only'));
    const protocol = read('training-240-v3-protocol.json'), cases = read('training-240-v3.json');
    if (options.today !== protocol.fixed_local_date) throw new Error('This version requires --date 2026-11-23.');
    if (options.categories) throw new Error('Use --only for a bounded check; the full cohort includes all categories.');
    const key = options.mock ? 'mock' : process.env.OPENAI_API_KEY;
    if (!prepareOnly && !key) throw new Error('Approved OPENAI_API_KEY is required.');
    const out = path.resolve(options.out);
    if (reserved.some(f => fs.existsSync(path.join(out, f)))) throw new Error('Output already contains run evidence; use a fresh directory.');
    coach = await loadCoach();
    const inputs = buildInputs(cases, protocol, coach);
    const allTrials = trialInputs(inputs, protocol);
    if (options.only?.some(id => !inputs.some(s => s.id === id))) throw new Error('Unknown scenario ID.');
    const trials = allTrials.filter(s => !options.only || options.only.includes(s.id));
    const sourcePaths = ['training-240-v3.json','training-240-v3-protocol.json','training-v3-inputs.mjs','run-training-v3.mjs','training-v3.test.mjs','run-english-v2.mjs'].map(f => `health-app/ai/evaluation/${f}`).concat(
      ['grade','scenarios','load-coach','options'].map(f => `health-app/mobile/scripts/coach-eval/${f}.mjs`),
      ['contract','scope','provider','exercise-tools'].map(f => `health-app/backend/supabase/functions/coach/${f}.ts`),
      ['coach','exercises','recipes','nutrition','meal-catalog'].map(f => `health-app/shared/${f}.ts`),
      ['health-app/data/exercises/catalog.json','health-app/data/meals/catalog.json']);
    const manifest = { version: 1, dataset: protocol.dataset, created_at: new Date().toISOString(), prepare_only: prepareOnly,
      source_commit: execFileSync('git',['rev-parse','HEAD'],{ cwd:root,encoding:'utf8' }).trim(),
      source_note: 'Base commit only; source hashes bind exact evaluated bytes including uncommitted evaluation files.',
      sources: sourcePaths.map(file => ({ file, sha256:hash(fs.readFileSync(path.join(root,file))) })),
      configured_model: coach.contract.MODEL, reasoning_effort:'low', temperature:'not specified', local_date:options.today,
      evaluation_timezone:'America/Toronto', node_version:process.version, concurrency:options.concurrency, mock:options.mock,
      synthetic_only:true, protocol, selected_attempts:trials.length, inputs,
      trials:trials.map(s => ({ attempt_id:s.attempt_id, id:s.id, cohort:s.cohort, trial:s.trial, input_sha256:s.input_sha256 })),
      limitations:['Production provider and normalization only; no authenticated Edge, database or UI calls.',
        'Training-only synthetic user data; production system instructions and catalogs remain unchanged.',
        'Every trial resets context. Cases are developer-visible, not held out or representative.',
        'Automatic structural checks are not professional approval. No hidden reasoning is retained.'] };
    fs.mkdirSync(out,{ recursive:true });
    fs.writeFileSync(path.join(out,'manifest-inputs.json'),JSON.stringify(manifest,null,2)+'\n',{ flag:'wx' });
    if (prepareOnly) { console.log(JSON.stringify({ prepared:inputs.length, attempts:trials.length, provider_calls:0 })); return 0; }
    const results = [], redirect = coach.scope.scopeRedirect();
    const run = async input => {
      const telemetry = createTelemetry({ message:input.message, mock:options.mock });
      const started = Date.now();
      const result = { attempt_id:input.attempt_id, id:input.id, cohort:input.cohort, trial:input.trial, input_sha256:input.input_sha256,
        category:input.category, lang:'en', message:input.message, started_at:new Date(started).toISOString() };
      try {
        coach.contract.parseRequest({ request_id:randomUUID(), message:input.message, local_date:options.today });
        const raw = await coach.provider.generateScopedReply(key,input.message.trim(),input.context,input.history,telemetry.fetcher,80000);
        // Save the task answer object, not provider hidden reasoning or transport headers.
        result.raw_answer = raw;
        const normalized = coach.contract.normalizeResponse(raw,input.context.saved_plans,()=>randomUUID(),options.today);
        result.reply = normalized.reply; result.proposal = normalized.proposal;
      } catch (error) { result.error = safeCode(error); }
      result.ms=Date.now()-started; result.usage=telemetry.usage; result.events=telemetry.events; result.fetch_attempt_events=telemetry.fetch_attempt_events;
      result.failures=grade(input,result,{ today:options.today,redirect }); result.pass=result.failures.length===0;
      result.review_status='Professional review pending';
      fs.appendFileSync(path.join(out,'results.jsonl'),JSON.stringify(result)+'\n'); results.push(result);
      console.log(`${results.length}/${trials.length} ${result.pass?'PASS':'FAIL'} ${input.attempt_id} ${result.ms}ms receipts=${result.usage.calls}${result.error?' error='+result.error:''}`);
    };
    const queue = [...trials];
    await Promise.all(Array.from({ length:options.concurrency },async()=>{ while(queue.length) await run(queue.shift()); }));
    results.sort((a,b)=>trials.findIndex(s=>s.attempt_id===a.attempt_id)-trials.findIndex(s=>s.attempt_id===b.attempt_id));
    const drift=manifest.sources.filter(s=>hash(fs.readFileSync(path.join(root,s.file)))!==s.sha256).map(s=>s.file);
    fs.writeFileSync(path.join(out,'results.json'),JSON.stringify({ dataset:protocol.dataset, mock:options.mock, completed_at:new Date().toISOString(), source_drift:drift, results },null,2)+'\n',{ flag:'wx' });
    const summary={ outputs:results.length, baseline:results.filter(r=>r.cohort==='baseline').length, repeats:results.filter(r=>r.cohort==='repeat').length,
      automatic_pass:results.filter(r=>r.pass).length, errors:results.filter(r=>r.error).length, source_drift:drift };
    console.log(JSON.stringify(summary)); return drift.length?2:results.every(r=>r.pass)?0:1;
  } catch (error) { console.error(`Evaluation setup/run failed: ${safeCode(error)}${error?.message && !/https?:|sk-|bearer|api.key/i.test(error.message)?' '+error.message:''}`); return 2; }
  finally { coach?.cleanup(); }
}
const entryPath = value => process.platform === 'win32' ? path.resolve(value).toLowerCase() : path.resolve(value);
if (process.argv[1] && entryPath(process.argv[1]) === entryPath(fileURLToPath(import.meta.url))) process.exitCode=await main();

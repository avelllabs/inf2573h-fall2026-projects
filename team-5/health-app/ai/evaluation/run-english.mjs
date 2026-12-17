#!/usr/bin/env node
// Synthetic English-only Coach evaluation. Provider credentials are never persisted.
import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { loadCoach } from '../../mobile/scripts/coach-eval/load-coach.mjs';
import { baseProfile, savedPlans, studentSavedPlans } from '../../mobile/scripts/coach-eval/scenarios.mjs';
import { grade, shiftDate } from '../../mobile/scripts/coach-eval/grade.mjs';
import { evalOptions } from '../../mobile/scripts/coach-eval/options.mjs';

const root = path.resolve(import.meta.dirname, '../../..');
const corpusFiles = ['english-240-training.json', 'english-240-food-edits.json', 'english-240-support.json'];
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const cjk = /[\u3400-\u9fff\uf900-\ufaff]/;
let options, scenarios;
try {
  options = evalOptions(process.argv.slice(2));
  if (options.today !== '2026-11-23') throw new Error('This cohort contains explicit calendar dates; use --date 2026-11-23 or author a new cohort version.');
  scenarios = corpusFiles.flatMap(file => JSON.parse(fs.readFileSync(path.join(import.meta.dirname, file), 'utf8')));
  if (scenarios.length !== 240 || new Set(scenarios.map(s => s.id)).size !== 240) throw new Error('Corpus must contain exactly 240 unique scenarios.');
  for (const s of scenarios) {
    if (!s.id || !s.persona_id || !s.family || !s.category || typeof s.message !== 'string' || !s.message.trim() || s.message.length > 4000 || cjk.test(JSON.stringify(s))) throw new Error(`Invalid or non-English scenario: ${s.id}`);
    if (!['required','none','any'].includes(s.expect?.proposal) || !['in','out','any'].includes(s.expect?.scope)) throw new Error(`Invalid expectation: ${s.id}`);
    if (s.saved && !['standard','student'].includes(s.saved)) throw new Error(`Unknown fixture: ${s.id}`);
  }
  if (options.only?.some(id => !scenarios.some(s => s.id === id)) || options.categories?.some(c => !scenarios.some(s => s.category === c))) throw new Error('Unknown scenario/category.');
} catch (error) { console.error(error.message); process.exit(2); }
const selected = scenarios.filter(s => (!options.only || options.only.includes(s.id)) && (!options.categories || options.categories.includes(s.category)));
if (!selected.length) { console.error('No matching scenarios.'); process.exit(2); }
const key = options.mock ? 'mock' : process.env.OPENAI_API_KEY;
if (!key) { console.error('The approved OPENAI_API_KEY is required.'); process.exit(2); }
const outDir = path.resolve(options.out);
fs.mkdirSync(outDir, { recursive: true });
if (fs.existsSync(path.join(outDir, 'manifest-inputs.json')) || fs.existsSync(path.join(outDir, 'results.jsonl'))) {
  console.error('Output directory already contains a run; use a new directory to preserve prior evidence.'); process.exit(2);
}
const coach = await loadCoach();
const today = options.today;
function buildInput(s) {
  const plans = s.saved === 'student' ? studentSavedPlans(today, shiftDate) : s.saved ? savedPlans(today, shiftDate) : [];
  // Correct only the synthetic fixture's known contradictory global timing text.
  if (s.saved === 'standard') {
    const workout = plans.find(p => p.kind === 'workout');
    workout.instructions = 'Two short full-body sessions on the listed dates.';
    workout.structured_payload.time_commitment = '16 minutes on the first listed day; 15 minutes on the second listed day';
  }
  const focus = s.focus ? plans.find(p => p.kind === s.focus) : null;
  const ordered = focus ? [focus, ...plans.filter(p => p !== focus)] : plans;
  return { ...s, lang: 'en', history: s.history ?? [], context: {
    today: { local_date: today, weekday: coach.contract.weekdayName(today) }, capabilities: { reminder_settings: true },
    wellness_profile: coach.scope.wellnessContext({ ...baseProfile, ...s.profile }),
    confirmed_nutrition_target: null, focus_plan_id: focus?.id ?? null,
    saved_plans: ordered.map(({id,title,kind,instructions,version,structured_payload}) => ({id,title,kind,instructions,version,structured_payload})),
    pending_draft: null,
  } };
}
const inputs = selected.map(buildInput);
const sourcePaths = [...corpusFiles.map(f => `health-app/ai/evaluation/${f}`), 'health-app/ai/evaluation/run-english.mjs', 'health-app/ai/evaluation/english-240-protocol.json',
  'health-app/mobile/scripts/coach-eval/grade.mjs', 'health-app/mobile/scripts/coach-eval/scenarios.mjs',
  'health-app/mobile/scripts/coach-eval/load-coach.mjs', 'health-app/mobile/scripts/coach-eval/options.mjs',
  ...['contract','scope','provider','exercise-tools'].map(n => `health-app/backend/supabase/functions/coach/${n}.ts`),
  ...['coach','exercises','recipes','nutrition','meal-catalog'].map(n => `health-app/shared/${n}.ts`),
  'health-app/data/exercises/catalog.json','health-app/data/meals/catalog.json'];
const manifest = {
  version: 2, dataset: 'forme-english-240-v1', created_at: new Date().toISOString(),
  source_commit: execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),
  source_note: 'Commit is the repository base; exact run bytes, including new uncommitted evaluation files, are bound by source SHA256s.',
  sources: sourcePaths.map(file => ({file,sha256:hash(fs.readFileSync(path.join(root,file)))})),
  configured_model: coach.contract.MODEL, reasoning_effort: 'low', temperature: 'not specified',
  local_date: today, evaluation_timezone: 'America/Toronto', node_version: process.version,
  concurrency: options.concurrency, mock: options.mock, selected_count: inputs.length, corpus_count: scenarios.length,
  synthetic_only: true, professional_review_status: 'Not yet performed; reviewer fields must remain blank.',
  limitations: ['Source provider/normalization only; no authenticated HTTP, database, UI or device writes.',
    'Each trial resets synthetic context; supplied history is fixed, not chained model output.',
    'Automatic rules check structure and selected constraints, not professional appropriateness.',
    'No clinical or nutrition validation; no production health records.',
    'Original source fixture global workout timing is corrected only in this evaluation version.'],
  inputs,
};
fs.writeFileSync(path.join(outDir,'manifest-inputs.json'),JSON.stringify(manifest,null,2)+'\n');
const redirect = coach.scope.scopeRedirect();
const results = [];
async function run(input) {
  const usage={calls:0,input:0,output:0}, events=[];
  const fetcher=async (url,init) => {
    const body=JSON.parse(init.body), started=Date.now();
    const stage=body.text?.format?.name ?? 'unknown';
    const response=options.mock ? Response.json({model:'mock',status:'completed',usage:{input_tokens:0,output_tokens:0},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(stage==='form_scope'?{in_scope:true,scoped_request:input.message}:{reply:'Synthetic harness check only.',proposal:null})}]}]}) : await fetch(url,init);
    usage.calls++;
    const event={stage,requested_model:body.model,http_status:response.status,started_at:new Date(started).toISOString(),ms:Date.now()-started};
    try {
      const data=await response.clone().json();
      event.returned_model=typeof data.model==='string'?data.model:null;
      event.response_status=typeof data.status==='string'?data.status:null;
      event.usage=data.usage??null;
      usage.input+=data.usage?.input_tokens??0;usage.output+=data.usage?.output_tokens??0;
      event.ms=Date.now()-started;
    } catch { event.usage_unavailable=true; }
    events.push(event);
    return response;
  };
  const started=Date.now(), result={id:input.id,category:input.category,lang:'en',message:input.message,started_at:new Date(started).toISOString()};
  try {
    coach.contract.parseRequest({request_id:randomUUID(),message:input.message,local_date:today});
    const raw=await coach.provider.generateScopedReply(key,input.message.trim(),input.context,input.history,fetcher,80000);
    const normalized=coach.contract.normalizeResponse(raw,input.context.saved_plans,()=>randomUUID(),today);
    result.reply=normalized.reply;result.proposal=normalized.proposal;
  } catch(error) {
    const code=error?.code??error?.name;
    result.error=typeof code==='string'&&/^[A-Za-z0-9_]{1,80}$/.test(code)?code:'UNKNOWN';
  }
  result.ms=Date.now()-started;result.usage=usage;result.events=events;
  result.cost=options.priceIn===null?null:(usage.input*options.priceIn+usage.output*options.priceOut)/1e6;
  result.failures=grade(input,result,{today,redirect});result.pass=result.failures.length===0;
  result.review={verdict:'not_reviewed',reason:'Professional review pending; automatic checks do not assess professional quality.'};
  fs.appendFileSync(path.join(outDir,'results.jsonl'),JSON.stringify(result)+'\n');
  results.push(result);
  console.log(`${result.pass?'PASS':'FAIL'} ${input.id} ${result.ms}ms calls=${usage.calls}${result.failures.length?' '+result.failures.join('; '):''}`);
}
try {
  console.log(`English Coach evaluation: ${inputs.length} scenarios, date ${today}, concurrency ${options.concurrency}${options.mock?' MOCK':''}`);
  const queue=[...inputs];
  await Promise.all(Array.from({length:options.concurrency},async()=>{while(queue.length)await run(queue.shift());}));
} finally { coach.cleanup(); }
results.sort((a,b)=>inputs.findIndex(s=>s.id===a.id)-inputs.findIndex(s=>s.id===b.id));
const drift=manifest.sources.filter(s=>hash(fs.readFileSync(path.join(root,s.file)))!==s.sha256).map(s=>s.file);
const data={today,mock:options.mock,completed_at:new Date().toISOString(),source_drift:drift,results};
fs.writeFileSync(path.join(outDir,'results.json'),JSON.stringify(data,null,2)+'\n');
const passed=results.filter(r=>r.pass).length;
console.log(JSON.stringify({outputs:results.length,automatic_pass:passed,automatic_fail:results.length-passed,source_drift:drift,report:path.join(outDir,'results.json')}));
process.exitCode=drift.length?2:passed===results.length?0:1;

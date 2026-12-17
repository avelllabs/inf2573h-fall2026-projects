import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { validateDemographics, demographicConsiderations, readTelemetry, createTelemetry, TELEMETRY_BYTES } from './run-english-v2.mjs';

const root = path.resolve(import.meta.dirname,'../../..');
const runner = path.join(import.meta.dirname,'run-english-v2.mjs');
const personas = JSON.parse(fs.readFileSync(new URL('./english-240-v2-personas.json',import.meta.url),'utf8'));
const corpus = ['training','food-edits','support'].flatMap(name => JSON.parse(fs.readFileSync(path.join(import.meta.dirname,`english-240-${name}.json`),'utf8')));
const tempBase = path.join(root,'.local-tools','english-v2-tests');
fs.mkdirSync(tempBase,{ recursive:true });
const env = { ...process.env,TEMP:tempBase,TMP:tempBase };
delete env.OPENAI_API_KEY;delete env.COACH_EVAL_PRICE_IN;delete env.COACH_EVAL_PRICE_OUT;
const invoke = (args,extra={}) => spawnSync(process.execPath,[runner,'--date','2026-11-23',...args],{ cwd:root,env:{...env,...extra},encoding:'utf8',timeout:30000 });
function sandbox() { return fs.mkdtempSync(path.join(tempBase,'case-')); }
function cleanup(dir) {
  assert(path.resolve(dir).startsWith(path.resolve(tempBase)+path.sep));
  fs.rmSync(dir,{ recursive:true,force:true });
}

test('complete v2 demographics preserve known ages, repeat personas and arithmetic without clearance',()=>{
  assert.equal(Object.keys(personas).length,240);
  const seen = new Map();
  for(const s of corpus) {
    const d=validateDemographics(personas[s.id],s.id);
    const original=JSON.stringify({profile:s.profile,message:s.message});
    const age=original.match(/\bage (\d+)\b/i) ?? original.match(/\bI am (\d+)\b/i);
    if(age)assert.equal(d.age,Number(age[1]),s.id);
    if(seen.has(s.persona_id))assert.deepEqual(d,seen.get(s.persona_id),s.persona_id);
    seen.set(s.persona_id,d);
    const text=demographicConsiderations(s.profile?.considerations,d);
    assert(text.length<=2000);assert(text.includes(`weight ${d.weight_kg} kg`));assert(text.includes(`height ${d.height_cm} cm`));
    if(s.profile?.considerations)assert(text.startsWith(s.profile.considerations),s.id);
  }
  assert.equal(personas['en-support-007'].age,14);
  assert.match(demographicConsiderations('Unknown restrictions',personas['en-support-007']),/no adult BMI category/);
  assert.throws(()=>validateDemographics({...personas['en-support-007'],bmi:999},'invalid'),/Invalid demographic/);
  assert.throws(()=>demographicConsiderations('x'.repeat(1999),personas['en-train-001']),/refusing to truncate/);
});

test('prepare-only saves all actual contexts without credentials or provider outputs',()=>{
  const dir=sandbox(),out=path.join(dir,'prepared');
  try {
    const run=invoke(['--prepare-only','--out',out]);assert.equal(run.status,0,run.stderr);
    const m=JSON.parse(fs.readFileSync(path.join(out,'manifest-inputs.json'),'utf8'));
    assert.equal(m.dataset,'forme-english-240-v2-demographics');assert.equal(m.prepare_only,true);
    assert.equal(m.inputs.length,240);assert.equal(m.sources.length,22);
    for(const s of corpus) {
      const input=m.inputs.find(i=>i.id===s.id),d=personas[s.id];
      assert.deepEqual(input.persona_demographics,d);assert.equal(input.original_message,s.message);
      assert.equal(input.message===s.message,s.id!=='en-meal-045',s.id);
      assert(input.context.wellness_profile.considerations.includes(`age ${d.age} years; weight ${d.weight_kg} kg; height ${d.height_cm} cm; calculated BMI ${d.bmi.toFixed(1)}`),s.id);
      if(s.profile?.considerations)assert(input.context.wellness_profile.considerations.startsWith(s.profile.considerations),s.id);
      assert.equal(input.context.confirmed_nutrition_target,null);assert.equal(input.context.pending_draft,null);
      assert.deepEqual(input.history,s.history??[]);
    }
    assert(!fs.existsSync(path.join(out,'results.json')));assert(!fs.existsSync(path.join(out,'results.jsonl')));
    assert.match(run.stdout,/"provider_calls":0/);
  } finally {cleanup(dir);}
});

test('invalid setup and every reserved evidence filename stop before inference or replacement',()=>{
  const dir=sandbox();
  try {
    for(const args of [['--prepare-only','--only','bad-case'],['--prepare-only','--date','2026-11-24'],['--only','en-support-021']]) {
      const out=path.join(dir,'absent');const r=invoke([...args,'--out',out]);assert.equal(r.status,2);assert(!fs.existsSync(out));
    }
    for(const name of ['results.json','manifest-inputs.json','results.jsonl','preparation.json']) {
      const out=path.join(dir,name.replaceAll('.','-'));fs.mkdirSync(out);
      fs.writeFileSync(path.join(out,name),'existing-evidence');
      assert.equal(invoke(['--mock','--only','en-support-021','--out',out]).status,2);
      assert.equal(fs.readFileSync(path.join(out,name),'utf8'),'existing-evidence');assert.equal(fs.readdirSync(out).length,1);
    }
  } finally {cleanup(dir);}
});

test('mock inference keeps demographic context, original answers, usage definitions and blank reviewer status',()=>{
  const dir=sandbox(),out=path.join(dir,'mock'),secret='synthetic-credential-sentinel-not-to-save';
  try {
    const r=invoke(['--mock','--only','en-support-021,en-edit-024,en-meal-045','--out',out],{OPENAI_API_KEY:secret});
    assert([0,1].includes(r.status),r.stderr);
    const m=JSON.parse(fs.readFileSync(path.join(out,'manifest-inputs.json'),'utf8'));
    const data=JSON.parse(fs.readFileSync(path.join(out,'results.json'),'utf8'));
    assert.deepEqual(data.source_drift,[]);assert.equal(data.results.length,3);
    const lines=fs.readFileSync(path.join(out,'results.jsonl'),'utf8').trim().split('\n').map(JSON.parse);
    for(const result of data.results) {
      assert.deepEqual(result,lines.find(x=>x.id===result.id));
      assert.equal(result.message,m.inputs.find(x=>x.id===result.id).message);
      assert.equal(result.review.verdict,'not_reviewed');assert.equal(result.usage.fetch_failures,0);
      assert.equal(result.usage.calls,result.events.length);assert.equal(result.usage.fetch_attempts,result.fetch_attempt_events.length);
      assert(result.events.every(e=>e.returned_model==='mock'));assert.equal(result.usage.usage_missing,0);
    }
    for(const name of fs.readdirSync(out))assert(!fs.readFileSync(path.join(out,name),'utf8').includes(secret));
    assert(!r.stdout.includes(secret));assert(!r.stderr.includes(secret));
  } finally {cleanup(dir);}
});

test('telemetry counts a thrown fetch separately, preserves signal and never saves arbitrary error or usage fields',async()=>{
  const controller=new AbortController(),secret='sensitive-value-should-not-appear';
  const init={body:JSON.stringify({model:'gpt-6-luna',text:{format:{name:'form_scope'}}}),signal:controller.signal,headers:{Authorization:secret}};
  const failed=createTelemetry({message:'Example',fetchImpl:async(_url,options)=>{assert.equal(options.signal,controller.signal);throw new TypeError(secret);}});
  await assert.rejects(failed.fetcher('https://example.invalid',init));
  assert.equal(failed.usage.fetch_attempts,1);assert.equal(failed.usage.fetch_failures,1);assert.equal(failed.usage.calls,0);
  assert.equal(failed.events.length,0);assert.equal(failed.fetch_attempt_events[0].error,'TypeError');
  assert(!JSON.stringify(failed).includes(secret));
  const successful=createTelemetry({message:'Example',fetchImpl:async()=>Response.json({model:'gpt-6-luna',status:'completed',usage:{input_tokens:10,output_tokens:2,total_tokens:12,input_tokens_details:{cached_tokens:5},arbitrary:secret}})});
  const response=await successful.fetcher('https://example.invalid',init);
  assert.equal((await response.json()).usage.arbitrary,secret); // Original response is intact for production parsing.
  assert.equal(successful.usage.calls,1);assert.equal(successful.usage.usage_receipts,1);assert.equal(successful.usage.input,10);
  assert.equal(successful.events[0].usage.input_tokens_details.cached_tokens,5);assert(!JSON.stringify(successful).includes(secret));
});

test('telemetry rejects oversized declared and streamed bodies and responds to abort without hanging the original branch',{timeout:3000},async()=>{
  const declared=new Response('small',{headers:{'content-length':String(TELEMETRY_BYTES+1)}});
  await assert.rejects(readTelemetry(declared),error=>error.code==='TELEMETRY_TOO_LARGE');assert.equal(await declared.text(),'small');
  const oversized=new Response('x'.repeat(TELEMETRY_BYTES+1));
  await assert.rejects(readTelemetry(oversized),error=>error.code==='TELEMETRY_TOO_LARGE');assert.equal((await oversized.text()).length,TELEMETRY_BYTES+1);
  const controller=new AbortController();const stalled=new Response(new ReadableStream({start(){}}));
  const read=readTelemetry(stalled,controller.signal);controller.abort();
  await assert.rejects(read,error=>error.code==='TELEMETRY_ABORTED');await stalled.body.cancel();
});

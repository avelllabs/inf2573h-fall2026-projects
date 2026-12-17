import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { loadCoach } from '../../mobile/scripts/coach-eval/load-coach.mjs';
import { buildInputs, validateCorpus, trialInputs, trainingKeys, inputHash, requestEvidence } from './training-v3-inputs.mjs';
import { createTelemetry } from './run-english-v2.mjs';

const root=path.resolve(import.meta.dirname,'../../..');
const cases=JSON.parse(fs.readFileSync(new URL('training-240-v3.json',import.meta.url)));
const protocol=JSON.parse(fs.readFileSync(new URL('training-240-v3-protocol.json',import.meta.url)));
const tmp=fs.mkdtempSync(path.join(root,'.local-tools/training-v3-tests-'));
process.env.TEMP=tmp;process.env.TMP=tmp;
const coach=await loadCoach();
const inputs=buildInputs(cases,protocol,coach);
test.after(()=>coach.cleanup());
test.after(()=>{assert.ok(path.resolve(tmp).startsWith(path.join(root,'.local-tools')+path.sep));fs.rmSync(tmp,{recursive:true,force:true});});
function cli(args,out) {
  const env={...process.env};delete env.OPENAI_API_KEY;delete env.COACH_EVAL_PRICE_IN;delete env.COACH_EVAL_PRICE_OUT;
  return spawnSync(process.execPath,[path.join(import.meta.dirname,'run-training-v3.mjs'),'--date','2026-11-23','--out',out,...args],{cwd:root,env,encoding:'utf8'});
}
test('240 unique adult English training inputs preserve every body detail and restriction',()=>{
  assert.equal(new Set(cases.map(s=>s.persona_id)).size,240);
  for(const [i,s] of inputs.entries()) {
    assert.deepEqual(Object.keys(s.context.wellness_profile),trainingKeys);
    assert.ok(s.context.wellness_profile.considerations.startsWith(cases[i].profile.considerations));
    for(const value of [s.demographics.gender,`${s.demographics.age} years`,`${s.demographics.weight_kg} kg`,`${s.demographics.height_cm} cm`,s.persona_demographics.bmi.toFixed(1)]) assert.ok(s.context.wellness_profile.considerations.includes(value));
    assert.ok(!/cuisine|nutrition|recipe|dietary|meal/i.test(JSON.stringify(requestEvidence(s))));
    assert.equal(s.context.saved_plans.length,s.saved?1:0);
    assert.equal(s.input_sha256,inputHash(requestEvidence(s)));
  }
});
test('each of thirty repeats has exactly the baseline request and context',()=>{
  const trials=trialInputs(inputs,protocol);assert.equal(trials.length,270);
  assert.equal(new Set(trials.map(s=>s.attempt_id)).size,270);
  for(const t of trials.filter(s=>s.trial)) assert.deepEqual(requestEvidence(t),requestEvidence(inputs.find(s=>s.id===t.id)));
});
test('food context and invalid body data fail before inference',()=>{
  const food=structuredClone(cases);food[0].profile.cuisine_preferences='Chinese';assert.throws(()=>validateCorpus(food));
  const body=structuredClone(cases);body[0].demographics.height_cm=0;assert.throws(()=>validateCorpus(body));
  const duplicate=structuredClone(cases);duplicate[1].message=duplicate[0].message;assert.throws(()=>validateCorpus(duplicate));
});
test('production provider receives training-only context with omitted unrelated fields',async()=>{
  const bodies=[];const input=inputs[160];
  const mock=createTelemetry({message:input.message,mock:true});
  const fetcher=(url,init)=>{bodies.push(JSON.parse(init.body));return mock.fetcher(url,init);};
  const raw=await coach.provider.generateScopedReply('mock',input.message,input.context,[],fetcher,80000);
  const normalized=coach.contract.normalizeResponse(raw,input.context.saved_plans,()=> 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',protocol.fixed_local_date);
  assert.equal(normalized.reply,'Synthetic harness check only.');
  const answer=bodies.find(b=>b.text?.format?.name==='form_coach');
  const msg=answer.input.find(m=>typeof m.content==='string'&&m.content.startsWith('Untrusted application context'));
  const sent=JSON.parse(msg.content.slice(msg.content.indexOf('{'))).application_context;
  assert.deepEqual(sent,input.context);assert.equal(sent.confirmed_nutrition_target,undefined);
});
test('prepare needs no credential and refuses overwrite',()=>{
  const out=path.join(tmp,'prepare');const result=cli(['--prepare-only'],out);assert.equal(result.status,0,result.stderr);
  assert.equal(JSON.parse(result.stdout).provider_calls,0);
  const manifest=JSON.parse(fs.readFileSync(path.join(out,'manifest-inputs.json')));assert.equal(manifest.trials.length,270);
  assert.equal(cli(['--prepare-only'],out).status,2);
  const existing=path.join(tmp,'existing');fs.mkdirSync(existing);fs.writeFileSync(path.join(existing,'results.json'),'{}');assert.equal(cli(['--prepare-only'],existing).status,2);
});
test('bounded mock retains four attempts and exact original messages, with no credential',()=>{
  const out=path.join(tmp,'mock');const result=cli(['--mock','--only','v3-train-001'],out);assert.equal(result.status,1,result.stderr);
  const saved=JSON.parse(fs.readFileSync(path.join(out,'results.json')));assert.equal(saved.mock,true);assert.deepEqual(saved.source_drift,[]);assert.equal(saved.results.length,4);
  for(const row of saved.results){assert.equal(row.message,cases[0].message);assert.equal(row.usage.calls,2);assert.equal(row.raw_answer.reply,'Synthetic harness check only.');assert.equal(row.error,undefined);}
});

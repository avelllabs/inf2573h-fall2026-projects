import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root = path.resolve(import.meta.dirname, '../../..');
const runner = path.join(import.meta.dirname, 'run-english.mjs');
const files = ['english-240-training.json','english-240-food-edits.json','english-240-support.json'];
const corpus = files.flatMap(file => JSON.parse(fs.readFileSync(path.join(import.meta.dirname,file),'utf8')));
const tempBase = path.join(root,'.local-tools','english-eval-tests');
fs.mkdirSync(tempBase,{recursive:true});
const env = {...process.env,TEMP:tempBase,TMP:tempBase};
delete env.OPENAI_API_KEY;
delete env.COACH_EVAL_PRICE_IN;
delete env.COACH_EVAL_PRICE_OUT;
const invoke = (args,extra={}) => spawnSync(process.execPath,[runner,'--date','2026-11-23',...args],{cwd:root,env:{...env,...extra},encoding:'utf8',timeout:30000});

test('240 English synthetic tasks have unique identities and declared expectations',()=>{
  assert.equal(corpus.length,240);
  assert.equal(new Set(corpus.map(s=>s.id)).size,240);
  assert.equal(new Set(corpus.map(s=>s.message)).size,240);
  for(const s of corpus){
    assert(s.persona_id&&s.family&&s.review_focus?.length,s.id);
    assert.equal(typeof s.message,'string');
    assert(s.message.length>0&&s.message.length<=4000,s.id);
    assert(!/[\u3400-\u9fff\uf900-\ufaff]/.test(JSON.stringify(s)),s.id);
    assert(['required','none','any'].includes(s.expect.proposal),s.id);
    if(s.expect.amend)assert(s.saved,s.id);
    if(s.saved)assert(['standard','student'].includes(s.saved),s.id);
  }
});

test('invalid selection and missing approved credentials stop before writing run evidence',()=>{
  const out=path.join(tempBase,'must-not-exist-'+Date.now());
  const invalid=invoke(['--mock','--only','not-a-case','--out',out]);
  assert.equal(invalid.status,2);assert.match(invalid.stderr,/Unknown scenario/);assert(!fs.existsSync(out));
  const wrongDate=invoke(['--mock','--date','2026-11-24','--out',out]);
  assert.equal(wrongDate.status,2);assert.match(wrongDate.stderr,/explicit calendar dates/);assert(!fs.existsSync(out));
  const noKey=invoke(['--only','en-support-021','--out',out]);
  assert.equal(noKey.status,2);assert.match(noKey.stderr,/approved OPENAI_API_KEY/);assert(!fs.existsSync(out));
});

test('mock run preserves full inputs, original result and evidence without provider secrets or overwrite',()=>{
  const sandbox=fs.mkdtempSync(path.join(tempBase,'case-'));
  const out=path.join(sandbox,'run');
  const selected=corpus.find(s=>s.saved==='standard');
  assert(selected);
  const secret='synthetic-credential-sentinel-never-record';
  const args=['--mock','--only',`en-support-021,${selected.id}`,'--date','2026-11-23','--concurrency','2','--out',out];
  try {
    const run=invoke(args,{OPENAI_API_KEY:secret});
    assert([0,1].includes(run.status),run.stderr);
    const manifest=JSON.parse(fs.readFileSync(path.join(out,'manifest-inputs.json'),'utf8'));
    const results=JSON.parse(fs.readFileSync(path.join(out,'results.json'),'utf8'));
    assert.equal(manifest.selected_count,2);assert.equal(manifest.corpus_count,240);
    assert.equal(results.results.length,2);assert.deepEqual(results.source_drift,[]);
    const input=manifest.inputs.find(s=>s.id===selected.id);
    assert.equal(input.message,selected.message);
    assert.equal(input.context.saved_plans.find(p=>p.kind==='workout').structured_payload.time_commitment,'16 minutes on the first listed day; 15 minutes on the second listed day');
    assert(results.results.every(r=>r.events.every(e=>e.returned_model==='mock')));
    assert.equal(fs.readFileSync(path.join(out,'results.jsonl'),'utf8').trim().split('\n').length,2);
    for(const f of fs.readdirSync(out))assert(!fs.readFileSync(path.join(out,f),'utf8').includes(secret));
    assert(!run.stdout.includes(secret));assert(!run.stderr.includes(secret));
    const original=fs.readFileSync(path.join(out,'results.json'),'utf8');
    assert.equal(invoke(args).status,2);
    assert.equal(fs.readFileSync(path.join(out,'results.json'),'utf8'),original);
  } finally {
    const resolved=path.resolve(sandbox);
    assert(resolved.startsWith(path.resolve(tempBase)+path.sep));
    fs.rmSync(resolved,{recursive:true,force:true});
  }
});

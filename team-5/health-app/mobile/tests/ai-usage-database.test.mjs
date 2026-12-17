import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
test('AI usage ledger enforces service-only ownership, metadata boundaries, known-cost semantics and retention',async t=>{
 const db=new PGlite(),alice=randomUUID(),bob=randomUUID(),request=randomUUID();
 const row=()=>({attempt_id:randomUUID(),started_at:new Date().toISOString(),model:'synthetic-model',status:'provider_completed',http_status:200,duration_ms:80,input_tokens:100,output_tokens:20,cached_input_tokens:30,cache_write_tokens:0,usage_status:'complete',estimated_cost_usd:null,price_version:null,cost_status:'price_missing'});
 const as=async(role,fn)=>{await db.exec('set role '+role);try{return await fn();}finally{await db.exec('reset role');}};
 const record=(events,owner=alice,id=request)=>as('service_role',()=>db.query('select public.record_ai_usage_batch($1,$2,$3,$4)',[owner,id,'coach',JSON.stringify(events)]));
 try{
  await db.exec("create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create schema private;create table auth.users(id uuid primary key);create table public.coach_turns(id uuid primary key,user_id uuid);create table private.food_photo_requests(id uuid,user_id uuid);create table private.chat_media_requests(id uuid,user_id uuid,action text);create table private.body_advice_requests(id uuid,user_id uuid);create table private.nutrition_advice_requests(id uuid,user_id uuid);");
  await db.query('insert into auth.users values($1),($2)',[alice,bob]);await db.query('insert into public.coach_turns values($1,$2)',[request,alice]);
  await db.exec(fs.readFileSync(new URL('../../backend/supabase/migrations/20261203072344_ai_usage_accounting.sql',import.meta.url),'utf8'));
  await t.test('clients cannot read/write ledger or invoke write/aggregate/cleanup APIs',async()=>{
   for(const role of ['anon','authenticated'])for(const sql of ['select * from private.ai_usage_events','select public.ai_usage_daily(7)','select private.cleanup_ai_usage(1)',"select public.record_ai_usage_batch(null,null,'coach','[]')"]){await as(role,()=>assert.rejects(db.query(sql),{code:'42501'}));}
   await as('service_role',()=>assert.rejects(db.query('select * from private.ai_usage_events'),{code:'42501'}));
  });
  await t.test('service must prove real request ownership, with metadata-only exact fields',async()=>{
   await assert.rejects(record([row()],bob),/owner mismatch/);await assert.rejects(record([row()],alice,randomUUID()),/owner mismatch/);
   await assert.rejects(record([{...row(),prompt:'private health'}]),/Only usage metadata/);
   await assert.rejects(record([{...row(),model:'private health text'}]),/check constraint/);
   await assert.rejects(record([{...row(),estimated_cost_usd:0}]),/check constraint/);
  });
  await t.test('exact replay is idempotent; conflicting payload is rejected; unknown cost stays null',async()=>{
   const entry=row();await record([entry]);await record([entry]);
   await assert.rejects(record([{...entry,duration_ms:81}]),/Conflicting usage receipt/);
   const rows=(await db.query('select * from private.ai_usage_events')).rows;assert.equal(rows.length,1);assert.equal(rows[0].estimated_cost_usd,null);
   const summary=await as('service_role',()=>db.query('select public.ai_usage_daily(7) result'));
   assert.equal(summary.rows[0].result[0].attempts,1);assert.equal(summary.rows[0].result[0].cost_unknown_attempts,1);assert.equal(summary.rows[0].result[0].known_estimated_cost_usd,null);
  });
  await t.test('multiple attempts count separately while preserving one request; estimates never include unknown calls',async()=>{
   await record([{...row(),estimated_cost_usd:0.0002,price_version:'fixture-v1',cost_status:'estimated'},{...row(),input_tokens:null,output_tokens:null,cached_input_tokens:null,cache_write_tokens:null,usage_status:'missing',status:'network_error',http_status:null}]);
   const result=(await as('service_role',()=>db.query('select public.ai_usage_daily(7) result'))).rows[0].result[0];
   assert.equal(result.requests,1);assert.equal(result.attempts,3);assert.equal(result.cost_unknown_attempts,2);assert.equal(result.known_estimated_cost_usd,0.0002);
  });
  await t.test('retention is bounded and account deletion removes every remaining receipt',async()=>{
   await db.exec("update private.ai_usage_events set recorded_at=now()-interval '31 days'");
   const result=await as('service_role',()=>db.query('select private.cleanup_ai_usage(1) removed'));assert.equal(result.rows[0].removed,1);
   assert.equal((await db.query('select count(*) n from private.ai_usage_events')).rows[0].n,2);
   await db.query('delete from auth.users where id=$1',[alice]);assert.equal((await db.query('select count(*) n from private.ai_usage_events')).rows[0].n,0);
   await assert.rejects(record([row()]),/Invalid usage owner/);
  });
 }finally{await db.close();}
});

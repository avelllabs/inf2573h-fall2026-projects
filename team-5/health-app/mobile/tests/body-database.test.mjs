import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {randomUUID} from 'node:crypto';import {PGlite} from '@electric-sql/pglite';
import { syntheticHealthConsent } from './helpers/health-consent.mjs';
test('body measurement facts preserve explicit snapshots, owner isolation and retry-safe history',async t=>{
 const db=new PGlite(),alice=randomUUID(),bob=randomUUID();
 async function as(user,fn,role='authenticated',anonymous=false){await db.exec(`set role ${role}`);await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)",[user??'',JSON.stringify({sub:user,is_anonymous:anonymous})]);try{return await fn();}finally{await db.exec('reset role');}}
 const save=(id,patch={},user=alice,anonymous=false)=>{const p={date:'2026-10-12',weight:70,height:175,waist:null,hip:null,chest:null,arm:null,thigh:null,age:25,note:'',source:'manual',...patch};return as(user,async()=>(await db.query('select public.save_body_record($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) result',[id,p.date,p.weight,p.height,p.waist,p.hip,p.chest,p.arm,p.thigh,p.age,p.note,p.source])).rows[0].result,'authenticated',anonymous);};
 const call=(name,args,role='service_role')=>as(null,async()=>(await db.query(`select public.${name}(${args.map((_,i)=>`$${i+1}`).join(',')}) result`,args)).rows[0].result,role);
 try{
  await db.exec("create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to anon,authenticated,service_role;grant execute on function auth.uid() to anon,authenticated,service_role;");await db.query('insert into auth.users values($1),($2)',[alice,bob]);
  const dir=new URL('../../backend/supabase/migrations/',import.meta.url);for(const f of fs.readdirSync(dir).filter(x=>x.endsWith('.sql')).sort())await db.exec(fs.readFileSync(new URL(f,dir),'utf8'));
  await as(alice,()=>db.query('select public.save_wellness_profile($1)',[JSON.stringify({considerations:syntheticHealthConsent})]));
  await t.test('RLS denies anonymous, nonowner and direct writes',async()=>{
   assert.equal((await db.query("select relrowsecurity from pg_class where oid='public.body_records'::regclass")).rows[0].relrowsecurity,true);
   for(const privilege of ['insert','update','delete'])assert.equal((await db.query("select has_table_privilege('authenticated','public.body_records',$1) ok",[privilege])).rows[0].ok,false);
   await as(null,()=>assert.rejects(db.query('select * from public.body_records'),{code:'42501'}),'anon');await assert.rejects(save(randomUUID(),{},alice,true),{code:'42501'});
   const fn=(await db.query("select n.nspname,p.prosecdef,p.proconfig from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.proname in ('save_body_record','delete_body_record')")).rows;assert.equal(fn.length,4);for(const row of fn){assert.equal(row.prosecdef,row.nspname==='private');assert.deepEqual(row.proconfig,['search_path=""']);}
  });
  let originalId;
  await t.test('same ID retries once; new IDs preserve dated snapshots and never alter targets',async()=>{
   originalId=randomUUID();const one=await save(originalId);assert.equal(one.bmi,22.9);assert.equal(one.weight_kg,70);assert.equal(one.height_cm,175);assert.deepEqual(await save(originalId),one);await assert.rejects(save(originalId,{weight:71}),{code:'40001'});await assert.rejects(save(originalId,{},bob),{code:'40001'});
   const two=await save(randomUUID(),{date:'2026-10-13',weight:69,source:'chat'});assert.equal(two.source,'chat');assert.equal((await db.query('select count(*)::int n from public.body_records where user_id=$1',[alice])).rows[0].n,2);
   await as(bob,async()=>assert.equal((await db.query('select count(*)::int n from public.body_records')).rows[0].n,0));assert.equal((await db.query('select count(*)::int n from public.nutrition_targets')).rows[0].n,0);
  });
  await t.test('partial records retain nulls without borrowing older height, weight or age',async()=>{
   const weight=await save(randomUUID(),{weight:69.5,height:null,age:null});assert.equal(weight.height_cm,null);assert.equal(weight.bmi,null);assert.equal(weight.age_years,null);
   const waist=await save(randomUUID(),{weight:null,height:null,waist:81});assert.equal(waist.waist_cm,81);assert.equal(waist.bmi,null);
   const rounding=await save(randomUUID(),{weight:53.98,height:200});assert.equal(rounding.bmi,13.5);
  });
  await t.test('measurement bounds, dates, null-only entries and false units cannot pass the database',async()=>{
   for(const patch of [{weight:null,height:null},{weight:0},{weight:501},{height:0},{height:251},{weight:70.001},{waist:-1},{hip:301},{chest:301},{arm:151},{thigh:201},{age:121},{date:'1800-01-01'},{source:'model_guess'},{note:'x'.repeat(2001)},{weight:'NaN'}])await assert.rejects(save(randomUUID(),patch));
  });
  await t.test('physical deletion is owner-checked, idempotent and cannot be undone by an old retry',async()=>{
   await as(bob,()=>assert.rejects(db.query('select public.delete_body_record($1)',[originalId]),{code:'42501'}));await as(alice,()=>db.query('select public.delete_body_record($1)',[originalId]));await as(alice,()=>db.query('select public.delete_body_record($1)',[originalId]));await assert.rejects(save(originalId),{code:'40001'});assert.equal((await db.query('select id from public.body_records where id=$1',[originalId])).rows.length,0);
  });
  await t.test('body advice request metadata is service-only with exact payload identity and quota',async()=>{
   const id=randomUUID(),hash='a'.repeat(64);assert.equal((await call('reserve_body_advice_request',[id,alice,hash])).created,true);assert.equal((await call('reserve_body_advice_request',[id,alice,hash])).created,false);await assert.rejects(call('reserve_body_advice_request',[id,alice,'b'.repeat(64)]),{code:'22023'});
   await call('complete_body_advice_request',[id,alice,'completed']);await call('complete_body_advice_request',[id,alice,'completed']);await call('reserve_body_advice_request',[randomUUID(),alice,hash]);await assert.rejects(call('reserve_body_advice_request',[randomUUID(),alice,hash]),{code:'P0001'});
   await as(alice,()=>assert.rejects(db.query('select public.reserve_body_advice_request($1,$2,$3)',[randomUUID(),alice,hash]),{code:'42501'}));
  });
  await t.test('account deletion removes body snapshots and request metadata',async()=>{
   await db.query('delete from auth.users where id=$1',[alice]);assert.equal((await db.query('select count(*)::int n from public.body_records where user_id=$1',[alice])).rows[0].n,0);assert.equal((await db.query('select count(*)::int n from private.body_advice_requests where user_id=$1',[alice])).rows[0].n,0);
  });
 }finally{await db.close();}
});

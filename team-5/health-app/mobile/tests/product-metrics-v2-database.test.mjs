import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';

test('private metrics v2 requires new consent and keeps only bounded owner-scoped generic actions',async t=>{
 const db=new PGlite(),alice=randomUUID(),bob=randomUUID(),carol=randomUUID();
 const value=async(sql,args=[])=> (await db.query(sql,args)).rows[0]?.result;
 async function as(owner,run,role='authenticated',anonymous=false){
  await db.exec('set role '+role);
  await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)",[owner??'',JSON.stringify({sub:owner,is_anonymous:anonymous})]);
  try{return await run();}finally{await db.exec('reset role');}
 }
 const consent=(enabled,owner=alice)=>as(owner,()=>value('select public.set_product_analytics_consent_v2($1) result',[enabled]));
 const event=(name='form_workout_load_adjustment_confirmed',id=randomUUID(),owner=alice)=>as(owner,()=>value('select public.record_product_analytics_v2($1,$2) result',[id,name]));
 const rows=async(owner=alice)=>(await db.query('select * from private.product_metrics_events where user_id=$1 order by created_at,event_name',[owner])).rows;
 const feedback=(owner=alice)=>as(owner,()=>value("select public.record_workout_feedback($1,$2,'PRIVATE_MOVEMENT','PRIVATE_SET',null,null,'pain') result",[randomUUID(),randomUUID()]));
 try{
  await db.exec("create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to anon,authenticated,service_role;grant execute on function auth.uid() to anon,authenticated,service_role;");
  await db.query('insert into auth.users values($1),($2),($3)',[alice,bob,carol]);
  const dir=new URL('../../backend/supabase/migrations/',import.meta.url);
  for(const file of fs.readdirSync(dir).filter(f=>f.endsWith('.sql')).sort()){
   try{await db.exec(fs.readFileSync(new URL(file,dir),'utf8'));}catch(error){error.message=file+': '+error.message;throw error;}
  }
  await t.test('legacy opt-in cannot authorize v2 and unauthorized callers have no private access',async()=>{
   await as(alice,()=>value('select public.set_product_analytics_consent(true) result'));
   assert.deepEqual(await as(alice,()=>value('select public.get_product_analytics_consent_v2() result')),{enabled:false,version:2});
   assert.equal(await event(),false);await feedback();assert.equal((await rows()).length,0);
   for(const role of ['anon','authenticated'])for(const sql of ['select * from private.product_metrics_consent','select * from private.product_metrics_events',"select private.record_product_metric(null,null,'form_app_opened')",'select private.prune_product_metrics()'])await as(alice,()=>assert.rejects(db.query(sql),{code:'42501'}),role);
   await as(null,()=>assert.rejects(db.query('select public.get_product_analytics_consent_v2()'),{code:'42501'}),'anon');
   for(const owner of [null,randomUUID()])await as(owner,()=>assert.rejects(db.query('select public.set_product_analytics_consent_v2(true)'),{code:'42501'}));
   await as(alice,()=>assert.rejects(db.query('select public.set_product_analytics_consent_v2(true)'),{code:'42501'}),'authenticated',true);
  });
  await t.test('client action allowlist, owner and event identity cannot be forged',async()=>{
   assert.deepEqual(await consent(true),{enabled:true,version:2});
   const id=randomUUID();assert.equal(await event(undefined,id),true);assert.equal(await event(undefined,id),true);
   assert.equal((await rows()).length,1);assert.equal(await event(undefined,randomUUID(),bob),false);
   await consent(true,bob);
   await assert.rejects(event(undefined,id,bob),/Event conflict/);await assert.rejects(event('form_app_opened',id),/Event conflict/);
   for(const name of ['form_workout_saved','form_workout_feedback_saved','form_coach_proposal_accepted','form_onboarding_completed','PRIVATE_HEALTH',null])await assert.rejects(event(name),/Invalid client action/);
   await as(alice,()=>assert.rejects(db.query('select public.record_product_analytics_v2($1,$2,$3)',[randomUUID(),'form_app_opened',bob]),{code:'42883'}));
   assert.deepEqual(await rows(bob),[]);
  });
  await t.test('clock is server-authored and app/foreground metrics deduplicate per owner per minute',async()=>{
   await db.exec('begin');
   try{for(const name of ['form_app_opened','form_foreground_minute']){await event(name);await event(name);}}
   finally{await db.exec('commit');}
   const got=await rows();
   assert.equal(got.filter(r=>r.event_name==='form_app_opened').length,1);assert.equal(got.filter(r=>r.event_name==='form_foreground_minute').length,1);
   for(const row of got){assert(Math.abs(Date.now()-Date.parse(row.created_at))<10000);if(row.minute_key)assert.equal(new Date(row.minute_key).getUTCSeconds(),0);}
   await as(alice,()=>assert.rejects(db.query('select public.record_product_analytics_v2($1,$2,$3::timestamptz)',[randomUUID(),'form_app_opened','1990-01-01']),{code:'42883'}));
  });
  await t.test('save triggers emit generic actions, never health values, titles, notes or proposal text',async()=>{
   await feedback();
   const workoutId=randomUUID(),ended=new Date().toISOString(),began=new Date(Date.now()-120000).toISOString();
   const exercises=[{id:'PRIVATE_MOVEMENT',exerciseId:null,catalogVersion:null,name:'PRIVATE_EXERCISE',trainingMode:'strength',note:'PRIVATE_NOTE',activeSeconds:30,energyReferenceId:null,sets:[{id:'PRIVATE_SET',kind:'working',reps:8,weightKg:5,durationSeconds:null,restSeconds:60,completed:true}]}];
   const save=()=>as(alice,()=>value('select public.finish_workout_session($1,null,null,null,null,$2,$3,$4,$5,120,null,false,$6,true) result',[workoutId,'PRIVATE_WORKOUT','PRIVATE_NOTE',began,ended,JSON.stringify(exercises)]));
   await save();await save();
   await as(alice,()=>value('select public.save_wellness_profile($1) result',[JSON.stringify({goal:'PRIVATE_GOAL',onboarding_completed_at:ended})]));
   await db.query('update public.wellness_profiles set onboarding_completed_at=now() where user_id=$1',[alice]);
   const turnId=randomUUID(),proposalId=randomUUID();
   await db.query("insert into public.coach_turns(id,user_id,user_message) values($1,$2,'PRIVATE_PROMPT')",[turnId,alice]);
   await db.query("insert into public.coach_proposals(id,user_id,turn_id,summary,rationale,scope,changes) values($1,$2,$3,'PRIVATE_SUMMARY','PRIVATE_RATIONALE','PRIVATE_SCOPE','[{}]')",[proposalId,alice,turnId]);
   assert.equal((await rows()).filter(r=>r.event_name==='form_coach_proposal_accepted').length,0);
   await db.query("update public.coach_proposals set status='accepted',results='[]',decided_at=now() where id=$1",[proposalId]);
   await db.query("update public.coach_proposals set status='accepted' where id=$1",[proposalId]);
   const got=await rows();for(const name of ['form_workout_saved','form_workout_feedback_saved','form_onboarding_completed','form_coach_proposal_accepted'])assert.equal(got.filter(r=>r.event_name===name).length,1,name);
   assert.doesNotMatch(JSON.stringify(got),/PRIVATE_|pain|weightKg|rationale|exercises|calorie/);
   assert.deepEqual(Object.keys(got[0]).sort(),['created_at','event_id','event_name','minute_key','user_id']);
  });
  await t.test('analytics outage does not roll back a business save',async()=>{
   await db.exec('begin');
   try{await db.exec("create or replace function private.record_product_metric(p_owner uuid,p_id uuid,p_event text) returns boolean language plpgsql security definer set search_path='' as $$begin raise exception 'Synthetic metrics outage';end$$;");const saved=await feedback();assert.equal((await db.query('select count(*) n from public.workout_feedback where event_id=$1',[saved.eventId])).rows[0].n,1);}
   finally{await db.exec('rollback');}
  });
  await t.test('withdrawal deletes owned v2 and legacy pending rows but not saved data or another account',async()=>{
   await event(undefined,randomUUID(),bob);const bobRows=await rows(bob);
   assert((await db.query('select count(*) n from private.product_analytics_outbox where user_id=$1',[alice])).rows[0].n>0);
   assert.deepEqual(await consent(false),{enabled:false,version:2});assert.deepEqual(await rows(),[]);assert.deepEqual(await rows(bob),bobRows);
   assert.equal((await db.query('select count(*) n from private.product_analytics_outbox where user_id=$1',[alice])).rows[0].n,0);
   assert.deepEqual(await as(alice,()=>value('select public.get_product_analytics_consent() result')),{enabled:false,version:1});
   await feedback();assert.equal(await event(),false);assert.deepEqual(await rows(),[]);
   assert((await db.query('select count(*) n from public.workout_sessions where user_id=$1',[alice])).rows[0].n>0);
   await consent(true);assert.deepEqual(await rows(),[]);
  });
  await t.test('daily cap is owner-specific and server-clock based',async()=>{
   await consent(true,carol);
   await db.query("insert into private.product_metrics_events(event_id,user_id,event_name) select gen_random_uuid(),$1,'form_workout_load_adjustment_confirmed' from generate_series(1,2000)",[carol]);
   assert.equal(await event(undefined,randomUUID(),carol),false);assert.equal((await rows(carol)).length,2000);
   assert.equal(await event(undefined,randomUUID(),bob),true);
   await db.query("update private.product_metrics_events set created_at=now()-interval '1 day' where user_id=$1",[carol]);
   assert.equal(await event(undefined,randomUUID(),carol),true);
  });
  await t.test('retention deletes only over-90-day metadata in bounded batches; account erasure cascades',async()=>{
   await db.query("insert into private.product_metrics_events(event_id,user_id,event_name,created_at) select gen_random_uuid(),$1,'form_workout_load_adjustment_confirmed',now()-interval '91 days' from generate_series(1,10002)",[carol]);
   assert.equal(await as(null,()=>value('select private.prune_product_metrics() result'),'service_role'),10000);
   assert.equal(await as(null,()=>value('select private.prune_product_metrics() result'),'service_role'),2);
   assert.equal((await rows(carol)).length,2001);
   await db.query('delete from auth.users where id=$1',[carol]);assert.deepEqual(await rows(carol),[]);
   assert.equal((await db.query('select count(*) n from private.product_metrics_consent where user_id=$1',[carol])).rows[0].n,0);
  });
 }finally{await db.close();}
});

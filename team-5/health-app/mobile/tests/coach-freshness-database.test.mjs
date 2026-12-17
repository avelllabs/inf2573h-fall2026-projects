import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

test('coach drafts are bound to current personal context and successful conversation', async t => {
 const db = new PGlite();
 const migrations = new URL('../../backend/supabase/migrations/', import.meta.url);
 const migrationName = '20261021231330_coach_context_freshness.sql';
 async function role(name, user, fn) {
  await db.exec('set role ' + name);
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user ?? '']);
  try { return await fn(); } finally { await db.exec('reset role'); }
 }
 const server = fn => role('service_role', null, fn);
 const as = (user, fn) => role('authenticated', user, fn);
 const user = async () => { const id=randomUUID(); await db.query('insert into auth.users values($1)',[id]); return id; };
 const reserve = (owner, message='Synthetic planning request') => server(async () =>
  (await db.query('select public.reserve_coach_turn($1,$2,$3) result',[randomUUID(),owner,message])).rows[0].result.turn);
 const complete = (turn, proposal=null, source=null) => server(async () =>
  (await db.query('select public.complete_coach_turn($1,$2,$3,$4::jsonb,$5) result',
   [turn.id,turn.user_id,'Synthetic response for explicit review.',JSON.stringify(proposal),source])).rows[0].result);
 const accept = (owner,id) => as(owner,async ()=>(await db.query('select public.accept_coach_proposal($1) result',[id])).rows[0].result);
 const profile = (owner,patch) => as(owner,()=>db.query('select public.save_wellness_profile($1::jsonb)',[JSON.stringify(patch)]));
 const status = async id => (await db.query('select status from public.coach_proposals where id=$1',[id])).rows[0].status;
 const countPlans = async () => (await db.query('select count(*)::int n from public.plans')).rows[0].n;
 const proposal = () => ({id:randomUUID(),summary:'Synthetic draft',rationale:'User requested',scope:'Today',changes:[{
  plan_id:randomUUID(),expected_version:0,title:'Synthetic comfortable walk',kind:'workout',instructions:'Rest is an option.',before:null,
  structured_payload:{schema_version:1,period:'Today',time_commitment:'10 minutes',expectations:'Comfortable movement.',
   items:[{label:'Walk',day:'2026-10-21',details:'Stop if uncomfortable.',minutes:10}]},
 }]});
 const draft = async owner => { const turn=await reserve(owner); const body=proposal(); await complete(turn,body); return {turn,body}; };
 try {
  await db.exec("create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$; create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$; grant usage on schema auth to authenticated,anon,service_role; grant execute on function auth.uid(),auth.jwt() to authenticated,anon,service_role;");
  for (const file of fs.readdirSync(migrations).filter(name=>name.endsWith('.sql')&&name<migrationName).sort()) await db.exec(fs.readFileSync(new URL(file,migrations),'utf8'));
  const legacyOwner=await user(), legacy=await draft(legacyOwner), accepted=await draft(await user());
  const acceptedResult=await accept(accepted.turn.user_id,accepted.body.id);
  const inFlight=await reserve(await user());
  await db.exec(fs.readFileSync(new URL(migrationName,migrations),'utf8'));
  await t.test('migration cancels unprovable pending cards and late work, retaining accepted history',async()=>{
   assert.equal(await status(legacy.body.id),'rejected');
   await assert.rejects(accept(legacyOwner,legacy.body.id),{code:'40001'});
   await assert.rejects(complete(inFlight,proposal()),{message:'COACH_CONTEXT_CHANGED'});
   assert.deepEqual(await accept(accepted.turn.user_id,accepted.body.id),acceptedResult);
  });
  await t.test('successful safety clarification without a replacement cancels the older draft; replay cannot restore it',async()=>{
   const owner=await user(), old=await draft(owner), next=await reserve(owner,'I have a new allergy; please clarify.');
   const plans=await countPlans();
   await complete(next,null,old.body.id);
   assert.equal(await status(old.body.id),'rejected');
   await assert.rejects(accept(owner,old.body.id),{code:'40001'});
   await complete(old.turn,old.body);
   assert.equal(await status(old.body.id),'rejected');
   assert.equal(await countPlans(),plans);
  });
  await t.test('later disclosure blocks old confirmation while processing and after provider failure or expiry',async()=>{
   const owner=await user(), old=await draft(owner), next=await reserve(owner,'A follow-up is still processing.');
   await assert.rejects(accept(owner,old.body.id),{code:'40001'});
   // Retained only as context for an explicit replacement request, never permission to accept.
   assert.equal(await status(old.body.id),'pending');
   await server(()=>db.query("update public.coach_turns set status='failed',error_code='TEST' where id=$1",[next.id]));
   await assert.rejects(accept(owner,old.body.id),{code:'40001'});
   const stalled=await reserve(owner);
   await server(()=>db.query("update public.coach_turns set created_at=now()-interval '91 seconds' where id=$1",[stalled.id]));
   await assert.rejects(accept(owner,old.body.id),{code:'40001'});
   const fresh=await reserve(owner), freshProposal=proposal();
   await complete(fresh,freshProposal,old.body.id);
   assert.equal((await accept(owner,freshProposal.id))[0].plan_id,freshProposal.changes[0].plan_id);
  });
  await t.test('exact reservation replay preserves the revision; same-transaction inserts cannot share it',async()=>{
   const owner=await user(), old=await draft(owner);
   const replay=await server(async()=>(await db.query('select public.reserve_coach_turn($1,$2,$3) result',
    [old.turn.id,owner,old.turn.user_message])).rows[0].result);
   assert.equal(replay.created,false);
   assert.equal(replay.turn.context_revision,old.turn.context_revision);
   assert.equal((await accept(owner,old.body.id))[0].plan_id,old.body.changes[0].plan_id);
   const newer=await draft(owner);
   await server(()=>db.query('select public.reserve_coach_turn($1,$2,$3)',[old.turn.id,owner,old.turn.user_message]));
   assert.equal((await accept(owner,newer.body.id))[0].plan_id,newer.body.changes[0].plan_id);
   const another=await user(), first=randomUUID(), second=randomUUID();
   await server(()=>db.exec(`begin; insert into public.coach_turns(id,user_id,user_message,status,error_code) values('${first}','${another}','Synthetic first','failed','TEST'),('${second}','${another}','Synthetic second','failed','TEST'); commit;`));
   const rows=(await db.query('select context_revision,created_at from public.coach_turns where user_id=$1 order by context_revision',[another])).rows;
   assert.equal(rows[0].created_at.getTime(),rows[1].created_at.getTime());
   assert.equal(rows[1].context_revision,rows[0].context_revision+1);
  });
  await t.test('first profile creation during generation rejects both late draft and late plain reply',async()=>{
   const owner=await user(), turn=await reserve(owner);
   assert.equal(turn.context_revision,1);
   await profile(owner,{allergies:'Synthetic peanut allergy'});
   await assert.rejects(complete(turn,proposal()),{message:'COACH_CONTEXT_CHANGED'});
   await assert.rejects(complete(turn,null),{message:'COACH_CONTEXT_CHANGED'});
   assert.equal((await db.query('select status from public.coach_turns where id=$1',[turn.id])).rows[0].status,'processing');
  });
  await t.test('changing relevant profile fields and reverting still invalidates pending and in-flight drafts',async()=>{
   const owner=await user(); await profile(owner,{allergies:'None reported'});
   const old=await draft(owner), next=await reserve(owner);
   await profile(owner,{allergies:'Synthetic peanut allergy'});
   await profile(owner,{allergies:'None reported'});
   assert.equal(await status(old.body.id),'rejected');
   await assert.rejects(accept(owner,old.body.id),{code:'40001'});
   await assert.rejects(complete(next,proposal()),{message:'COACH_CONTEXT_CHANGED'});
  });
  await t.test('no-op profile save and display-only changes preserve a valid draft',async()=>{
   const owner=await user(); await profile(owner,{allergies:'None reported',assistant_name:'Original'});
   const old=await draft(owner);
   await profile(owner,{allergies:'None reported'});
   await profile(owner,{assistant_name:'Display name'});
   await profile(owner,{onboarding_completed_at:'2026-10-21T12:00:00Z'});
   assert.equal(await status(old.body.id),'pending');
   assert.equal((await accept(owner,old.body.id))[0].plan_id,old.body.changes[0].plan_id);
  });
  await t.test('changed nutrition targets invalidate a pending nutrition-informed plan',async()=>{
   const owner=await user(), old=await draft(owner);
   await as(owner,()=>db.query("select public.save_nutrition_target(2000,100,250,67,'manual','Synthetic target',0)"));
   assert.equal(await status(old.body.id),'rejected');
   await assert.rejects(accept(owner,old.body.id),{code:'40001'});
  });
  await t.test('unrelated owners and unrelated manually edited plans do not invalidate the draft',async()=>{
   const owner=await user(), other=await user(), old=await draft(owner);
   await profile(other,{considerations:'Synthetic new limitation'});
   await complete(await reserve(other),null);
   const id=randomUUID();
   await as(owner,()=>db.query("select public.save_plan($1,'Separate plan','workout','Manual content',0)",[id]));
   await as(owner,()=>db.query("select public.save_plan($1,'Separate plan','workout','Revised manual content',1)",[id]));
   assert.equal((await accept(owner,old.body.id))[0].plan_id,old.body.changes[0].plan_id);
  });
  await t.test('private revision controls cannot be read, rewritten or invoked by clients or service callers',async()=>{
   for(const name of ['anon','authenticated','service_role']) await role(name,legacyOwner,async()=>{
    await assert.rejects(db.query('select * from private.coach_context_revisions'),{code:'42501'});
    await assert.rejects(db.query('select private.invalidate_coach_context()'),{code:'42501'});
    await assert.rejects(db.query('select private.stamp_coach_context()'),{code:'42501'});
   });
  });
  await t.test('all coach entry points take the same outer lock before their prior locks',async()=>{
   for(const name of ['reserve_coach_turn','complete_coach_turn','accept_coach_proposal']) {
    const source=(await db.query('select prosrc from pg_proc where proname=$1',[name])).rows[0].prosrc;
    const context=source.indexOf("'form-coach-context:'"), previous=source.indexOf(name==='reserve_coach_turn'?"'form-coach-global'":name==='complete_coach_turn'?"'form-coach:'":"'form-plan:'");
    assert.ok(context>=0&&context<previous,name);
   }
  });
 } finally { await db.close(); }
});

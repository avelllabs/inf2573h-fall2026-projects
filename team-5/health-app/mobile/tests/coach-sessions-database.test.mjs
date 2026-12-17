import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';

test('conversation ownership, deletion and request accounting use the real migration chain', async t => {
 const db = new PGlite();
 const migrationName='20261203072408_coach_conversation_sessions.sql';
 const migrations=new URL('../../backend/supabase/migrations/',import.meta.url);
 async function role(name,user,fn){await db.exec('set role '+name);await db.query("select set_config('request.jwt.claim.sub',$1,false)",[user??'']);try{return await fn();}finally{await db.exec('reset role');}}
 const server=fn=>role('service_role',null,fn), owned=(user,fn)=>role('authenticated',user,fn);
 const user=async()=>{const id=randomUUID();await db.query('insert into auth.users values($1)',[id]);return id;};
 const reserve=(owner,session,id=randomUUID(),message='Synthetic session message',draft=null)=>server(async()=>(await db.query('select public.reserve_coach_turn_v3($1,$2,$3,null,$4,$5) receipt',[id,owner,message,draft?JSON.stringify(draft):null,session])).rows[0].receipt);
 const complete=(turn,proposal=null)=>server(async()=>(await db.query('select public.complete_coach_turn($1,$2,$3,$4) receipt',[turn.id,turn.user_id,'Synthetic response',proposal?JSON.stringify(proposal):null])).rows[0].receipt);
 const remove=(owner,id)=>owned(owner,async()=>(await db.query('select public.delete_coach_session($1) receipt',[id])).rows[0].receipt);
 try{
  await db.exec("create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$; create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$; grant usage on schema auth to authenticated,anon,service_role; grant execute on function auth.uid(),auth.jwt() to authenticated,anon,service_role;");
  for(const name of fs.readdirSync(migrations).filter(x=>x.endsWith('.sql')&&x<migrationName).sort()){try{await db.exec(fs.readFileSync(new URL(name,migrations),'utf8'));}catch(error){error.message=name+': '+error.message;throw error;}}
  const legacyOwner=await user(),legacyTurn=randomUUID();
  await db.query("insert into public.coach_turns(id,user_id,user_message,assistant_message,status) values($1,$2,'Existing private question','Existing answer','completed')",[legacyTurn,legacyOwner]);
  for(const name of fs.readdirSync(migrations).filter(x=>x.endsWith('.sql')&&x>=migrationName).sort()){try{await db.exec(fs.readFileSync(new URL(name,migrations),'utf8'));}catch(error){error.message=name+': '+error.message;throw error;}}
  await t.test('migration retains legacy content and omitted session uses the same legacy conversation',async()=>{
   const before=(await db.query('select * from public.coach_turns where id=$1',[legacyTurn])).rows[0];
   assert(before.session_id);assert.equal(before.user_message,'Existing private question');
   const next=await reserve(legacyOwner,null);assert.equal(next.turn.session_id,before.session_id);await complete(next.turn);
   const oldWorker=await server(async()=>(await db.query('select public.reserve_coach_turn_v2($1,$2,$3) receipt',[randomUUID(),legacyOwner,'Old worker during rollout'])).rows[0].receipt);
   assert.equal(oldWorker.turn.session_id,before.session_id);await complete(oldWorker.turn);
  });
  await t.test('a session UUID is owner-bound and retries cannot move into another session',async()=>{
   const alice=await user(),bob=await user(),session=randomUUID(),other=randomUUID(),id=randomUUID();
   const first=await reserve(alice,session,id);await complete(first.turn);
   assert.equal((await db.query('select count(*)::int n from public.coach_sessions where user_id=$1',[alice])).rows[0].n,1,'new clients do not create an empty legacy session');
   assert.equal((await reserve(alice,session,id)).created,false);
   await assert.rejects(reserve(bob,session),{code:'42501'});
   await assert.rejects(reserve(alice,other,id),{message:'COACH_REQUEST_CONFLICT'});
   assert.equal((await db.query('select count(*)::int n from public.coach_sessions where id=$1',[other])).rows[0].n,0,'failed replay rolls back its new session');
   assert.equal((await owned(bob,()=>db.query('select * from public.coach_sessions where id=$1',[session]))).rows.length,0);
   await assert.rejects(owned(alice,()=>db.query('select public.reserve_coach_turn_v3($1,$2,$3)',[randomUUID(),alice,'Forbidden'])),{code:'42501'});
  });
  await t.test('confirmed deletion erases content, hides history and prevents late completion',async()=>{
   const alice=await user(),bob=await user(),session=randomUUID(),first=await reserve(alice,session);
   await assert.rejects(remove(bob,session),{code:'42501'});
   await assert.rejects(role('anon',null,()=>db.query('select public.delete_coach_session($1)',[session])),{code:'42501'});
   assert.deepEqual(await remove(alice,session),{id:session,deleted:true});
   assert.deepEqual(await remove(alice,session),{id:session,deleted:true});
   const row=(await db.query('select * from public.coach_turns where id=$1',[first.turn.id])).rows[0];
   assert.equal(row.user_message,'[Deleted conversation]');assert.equal(row.assistant_message,null);assert.equal(row.current_draft,null);assert.equal(row.focus_plan_id,null);assert(row.deleted_at);
   assert.equal((await owned(alice,()=>db.query('select * from public.coach_turns where id=$1',[row.id]))).rows.length,0);
   await assert.rejects(complete(first.turn),{message:'COACH_TURN_NOT_PROCESSING'});
   await assert.rejects(reserve(alice,session),{message:'COACH_SESSION_DELETED'});
   assert.equal((await db.query('select count(*)::int n from public.coach_turns where user_id=$1',[alice])).rows[0].n,1);
  });
  await t.test('deleting five recent turns does not reset the existing per-minute allowance',async()=>{
   const owner=await user(),session=randomUUID();
   for(let i=0;i<5;i++){const receipt=await reserve(owner,session);await complete(receipt.turn);}
   await remove(owner,session);
   await assert.rejects(reserve(owner,randomUUID()),{message:'COACH_RATE_LIMIT_MINUTE'});
   assert.equal((await db.query('select count(*)::int n from public.coach_turns where user_id=$1',[owner])).rows[0].n,5);
  });
  await t.test('deleting accepted plan cards leaves actual saved plans and immutable versions intact',async()=>{
   const owner=await user(),session=randomUUID(),receipt=await reserve(owner,session),planId=randomUUID();
   const proposal={id:randomUUID(),summary:'Synthetic draft',rationale:'User requested',scope:'Today',changes:[{plan_id:planId,expected_version:0,title:'Synthetic walk',kind:'workout',instructions:'Comfortable pace.',before:null,structured_payload:{schema_version:1,period:'Today',time_commitment:'10 minutes',expectations:'Comfortable movement.',items:[{label:'Walk',day:'2026-12-03',details:'Rest when needed.',minutes:10}]}}]};
   const finished=await complete(receipt.turn,proposal);assert.equal(finished.proposal.session_id,session);
   await owned(owner,()=>db.query('select public.accept_coach_proposal($1)',[proposal.id]));
   const before=(await db.query('select to_jsonb(p) row from public.plans p where id=$1',[planId])).rows[0].row;
   await remove(owner,session);
   assert.equal((await db.query('select count(*)::int n from public.coach_proposals where id=$1',[proposal.id])).rows[0].n,0);
   assert.deepEqual((await db.query('select to_jsonb(p) row from public.plans p where id=$1',[planId])).rows[0].row,before);
   assert.equal((await db.query('select count(*)::int n from public.plan_versions where plan_id=$1',[planId])).rows[0].n,1);
  });
 }finally{await db.close();}
});

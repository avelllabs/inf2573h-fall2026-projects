import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';

test('edited proposal confirmation and draft-bound AI retries retain ownership and atomicity', async t => {
 const db=new PGlite(),alice=randomUUID(),bob=randomUUID();
 const structure=()=>({schema_version:1,period:'2026-12-02',time_commitment:'15 min',expectations:'Synthetic review',items:[{label:'Walk',day:'2026-12-02',details:'Comfortable pace.',minutes:15}]});
 const change=()=>({plan_id:randomUUID(),expected_version:0,title:'Synthetic draft',kind:'workout',instructions:'Comfortable walk.',structured_payload:structure(),before:null});
 const editable=c=>({plan_id:c.plan_id,title:c.title,instructions:c.instructions,structured_payload:c.structured_payload});
 async function role(name,user,fn){await db.exec('set role '+name);await db.query("select set_config('request.jwt.claim.sub',$1,false)",[user??'']);try{return await fn();}finally{await db.exec('reset role');}}
 const owned=(user,fn)=>role('authenticated',user,fn); const server=fn=>role('service_role',null,fn);
 async function seed(changes=[change()]){const id=randomUUID(),turn=randomUUID();await db.query("insert into public.coach_turns(id,user_id,user_message,status,created_at) values($1,$2,'Synthetic source','completed',now()-interval '2 minutes')",[turn,alice]);await db.query("insert into public.coach_proposals(id,user_id,turn_id,summary,rationale,scope,changes) values($1,$2,$3,'Review','Synthetic','Today',$4)",[id,alice,turn,JSON.stringify(changes)]);return{id,changes,turn};}
 const save=(p,edits,user=alice,base=p.changes)=>owned(user,async()=> (await db.query('select public.accept_edited_coach_proposal($1,$2,$3) as receipt',[p.id,JSON.stringify(base),JSON.stringify(edits)])).rows[0].receipt);
 const proposal=async id=>(await db.query('select * from public.coach_proposals where id=$1',[id])).rows[0];
 try{
  await db.exec("create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$; grant usage on schema auth to authenticated,anon,service_role; grant execute on function auth.uid() to authenticated,anon,service_role;");
  await db.query('insert into auth.users values($1),($2)',[alice,bob]);
  const migrations=new URL('../../backend/supabase/migrations/',import.meta.url);
  for(const name of fs.readdirSync(migrations).filter(x=>x.endsWith('.sql')).sort())await db.exec(fs.readFileSync(new URL(name,migrations),'utf8'));
  await t.test('foreign owners and anonymous callers cannot save or reserve an edited draft',async()=>{
   const p=await seed(),edits=p.changes.map(editable);
   await assert.rejects(save(p,edits,bob),{code:'42501'});
   await assert.rejects(role('anon',null,()=>db.query('select public.accept_edited_coach_proposal($1,$2,$3)',[p.id,JSON.stringify(p.changes),JSON.stringify(edits)])),{code:'42501'});
   await assert.rejects(owned(alice,()=>db.query('select public.reserve_coach_turn_v2($1,$2,$3)',[randomUUID(),alice,'Forbidden'])),{code:'42501'});
   assert.equal((await proposal(p.id)).status,'pending');
  });
  await t.test('the saved receipt contains exact edits; identical retry is idempotent and changed retry fails',async()=>{
   const p=await seed(),edits=p.changes.map(editable);edits[0].title='Reviewed title';edits[0].structured_payload={...structure(),items:[{...structure().items[0],minutes:12}]};
   const receipt=await save(p,edits);assert.equal(receipt.status,'accepted');assert.equal(receipt.changes[0].title,edits[0].title);assert.deepEqual(receipt.changes[0].structured_payload,edits[0].structured_payload);
   assert.deepEqual(await save(p,edits),receipt);
   await assert.rejects(save(p,[{...edits[0],title:'Different after save'}]),{code:'40001'});
   assert.equal((await db.query('select count(*)::int as n from public.plan_versions where plan_id=$1',[edits[0].plan_id])).rows[0].n,1);
  });
  await t.test('forged identity, base version, before snapshot and stale base cannot be accepted',async()=>{
   const p=await seed(),edits=p.changes.map(editable);
   for(const patch of [{plan_id:randomUUID()},{expected_version:1},{before:{id:randomUUID()}},{kind:'meal'}])await assert.rejects(save(p,[{...edits[0],...patch}]),{code:'22023'});
   await assert.rejects(save(p,edits,alice,[{...p.changes[0],title:'Fabricated source'}]),{code:'40001'});
   assert.equal((await proposal(p.id)).status,'pending');
  });
  await t.test('invalid later changes roll back earlier changes and leave the proposal intact',async()=>{
   const p=await seed([change(),change()]),edits=p.changes.map(editable);edits[1].structured_payload={...structure(),items:[]};
   await assert.rejects(save(p,edits),{code:'22023'});
   assert.deepEqual((await proposal(p.id)).changes,p.changes);
   assert.equal((await db.query('select count(*)::int as n from public.plans where id=any($1::uuid[])',[p.changes.map(x=>x.plan_id)])).rows[0].n,0);
  });
  await t.test('new context still prevents an older edited draft from bypassing the freshness guard',async()=>{
   const p=await seed();await seed();
   await assert.rejects(save(p,p.changes.map(editable)),{code:'40001'});
   assert.equal((await proposal(p.id)).status,'pending');
  });
  await t.test('AI request IDs bind current draft bytes and reject foreign proposal sources',async()=>{
   const p=await seed(),id=randomUUID(),body={proposal_id:p.id,changes:p.changes.map(editable)};
   const reserve=(request,draft,user=alice)=>server(async()=> (await db.query('select public.reserve_coach_turn_v2($1,$2,$3,null,$4) as result',[request,user,'Review my current edits',JSON.stringify(draft)])).rows[0].result);
   const first=await reserve(id,body);assert.equal(first.created,true);
   assert.equal((await reserve(id,body)).created,false);
   const modified=structuredClone(body);modified.changes[0].title='Different request';
   await assert.rejects(reserve(id,modified),{code:'P0001'});
   await assert.rejects(reserve(randomUUID(),body,bob),{code:'42501'});
   assert.equal((await db.query('select current_draft from public.coach_turns where id=$1',[id])).rows[0].current_draft.changes[0].title,body.changes[0].title);
  });
 }finally{await db.close();}
});

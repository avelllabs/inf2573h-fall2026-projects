import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

test('exercise catalogue plans keep immutable references, ownership and explicit writes', async t => {
 const db = new PGlite();
 const alice = randomUUID(), bob = randomUUID(), planId = randomUUID();
 const catalog = JSON.parse(fs.readFileSync(new URL('../../data/exercises/catalog.json',import.meta.url),'utf8'));
 const prescription = {exercise_id:'bodyweight_squat',catalog_version:catalog.catalogVersion,sets:3,reps:8,rest_seconds:60,load_kg:null,side:'both'};
 const structure = {schema_version:1,period:'One week',time_commitment:'Two sessions',expectations:'Comfortable practice',items:[{label:'Squat',day:'Monday',details:'Use a comfortable range.',minutes:null,exercise:prescription}]};
 const count = async table => (await db.query('select count(*)::int as n from public.'+table)).rows[0].n;
 async function role(name,user,fn) {
  await db.exec('set role '+name);
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[user??'']);
  try {return await fn();} finally {await db.exec('reset role');}
 }
 const save = (user,version=0,payload=structure,id=planId,title='Synthetic catalogue plan') => role('authenticated',user,() => db.query('select public.save_workout_plan($1,$2,$3,$4,$5::jsonb)',[id,title,'Practice selected movements.',version,JSON.stringify(payload)]));
 try {
  await db.exec("create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$; grant usage on schema auth to authenticated,anon,service_role; grant execute on function auth.uid() to authenticated,anon,service_role;");
  await db.query('insert into auth.users values($1),($2)',[alice,bob]);
  const migrations = new URL('../../backend/supabase/migrations/',import.meta.url);
  for(const file of fs.readdirSync(migrations).filter(file=>file.endsWith('.sql')).sort()) await db.exec(fs.readFileSync(new URL(file,migrations),'utf8'));
  await t.test('public reference data is readable but clients cannot mutate it or save anonymously',async()=>{
   for(const [name,user] of [['anon',null],['authenticated',alice]]) await role(name,user,async()=>{
    assert.equal(await count('exercise_catalog_entries'),catalog.exercises.length);
    await assert.rejects(db.query("update public.exercise_catalog_entries set entry='{}'::jsonb"),{code:'42501'});
    await assert.rejects(db.query('delete from public.exercise_catalog_releases'),{code:'42501'});
    await assert.rejects(db.query("insert into public.exercise_catalog_releases(version,metadata) values('forged','{}')"),{code:'42501'});
   });
   await assert.rejects(role('anon',null,()=>db.query('select public.save_workout_plan($1,$2,$3,0,$4::jsonb)',[randomUUID(),'Test','Test',JSON.stringify(structure)])),{code:'42501'});
   await assert.rejects(save(null),{code:'42501'});
   await assert.rejects(db.query("update public.exercise_catalog_entries set entry=entry"),{code:'55000'});
  });
  await t.test('save is retryable and old prescriptions stay in revision history',async()=>{
   await save(alice); await save(alice);
   assert.equal(await count('plans'),1); assert.equal(await count('plan_versions'),1);
   const changed=structuredClone(structure); changed.items[0].exercise.reps=10;
   await save(alice,1,changed); await save(alice,1,changed);
   assert.equal(await count('plan_versions'),2);
   const rows=(await db.query('select version,structured_payload from public.plan_versions order by version')).rows;
   assert.deepEqual(rows[0].structured_payload,structure); assert.deepEqual(rows[1].structured_payload,changed);
   await assert.rejects(save(alice,1,structure),{code:'40001'});
  });
  await t.test('other owners cannot view or modify the plan and meals cannot be converted accidentally',async()=>{
   await role('authenticated',bob,async()=>assert.equal(await count('plans'),0));
   await assert.rejects(save(bob,2),{code:'40001'});
   const meal=randomUUID();
   await role('authenticated',alice,()=>db.query('select public.save_plan($1,$2,$3,$4,0)',[meal,'Meal','meal','Synthetic meal']));
   await assert.rejects(save(alice,1,structure,meal),{code:'40001'});
  });
  await t.test('unknown ids, versions and malformed prescriptions fail without writes',async()=>{
   const cases=[{exercise_id:'invented'},{catalog_version:'future'},{sets:21},{sets:1.5},{reps:101},{rest_seconds:-1},{rest_seconds:601},{load_kg:0.001},{load_kg:501},{side:'left'},{forged_kcal:100}];
   for(const bad of cases){const value=structuredClone(structure);Object.assign(value.items[0].exercise,bad);await assert.rejects(save(alice,0,value,randomUUID()),{code:'22023'});}
   const missing=structuredClone(structure);delete missing.items[0].exercise.sets;
   await assert.rejects(save(alice,0,missing,randomUUID()),{code:'22023'});
   await assert.rejects(save(alice,0,{...structure,unknown_padding:'x'.repeat(150000)},randomUUID()),{code:'22023'});
   const extraItem=structuredClone(structure);extraItem.items[0].unknown='extra';
   await assert.rejects(save(alice,0,extraItem,randomUUID()),{code:'22023'});
   const padded=structuredClone(structure);padded.items[0].details='x'+' '.repeat(2000);
   await assert.rejects(save(alice,0,padded,randomUUID()),{code:'22023'});
   await assert.rejects(save(alice,0,structure,randomUUID(),'x'+' '.repeat(120)),{code:'22023'});
  });
  await t.test('AI validation shares catalog rules and excludes exercise references from meal drafts',async()=>{
   const change={plan_id:randomUUID(),expected_version:0,title:'Draft',kind:'workout',instructions:'Practice.',structured_payload:structure,before:null};
   const valid=async value=>(await db.query('select private.valid_coach_changes($1::jsonb) as valid',[JSON.stringify([value])])).rows[0].valid;
   assert.equal(await valid(change),true);
   assert.equal(await valid({...change,kind:'meal'}),false);
   const wrong=structuredClone(change);wrong.structured_payload.items[0].exercise.exercise_id='fake';assert.equal(await valid(wrong),false);
   const legacy=structuredClone(change);delete legacy.structured_payload.items[0].exercise;assert.equal(await valid(legacy),true);
  });
  await t.test('AI catalogue draft stores prescriptions only after the owner confirms',async()=>{
   const turn=randomUUID(),proposal=randomUUID(),id=randomUUID();
   const change={plan_id:id,expected_version:0,title:'AI catalogue fixture',kind:'workout',instructions:'Practice selected movements.',structured_payload:structure,before:null};
   const before=await count('plans');
   await role('service_role',null,async()=>{
    await db.query('select public.reserve_coach_turn($1,$2,$3,null)',[turn,alice,'Synthetic catalogue fixture']);
    await db.query('select public.complete_coach_turn($1,$2,$3,$4::jsonb,null)',[turn,alice,'Review this draft.',JSON.stringify({id:proposal,summary:'Synthetic draft',rationale:'Requested movements',scope:'One week',changes:[change]})]);
   });
   assert.equal(await count('plans'),before);
   await assert.rejects(role('authenticated',bob,()=>db.query('select public.accept_coach_proposal($1)',[proposal])),{code:'42501'});
   await role('authenticated',alice,()=>db.query('select public.accept_coach_proposal($1)',[proposal]));
   assert.equal(await count('plans'),before+1);
   assert.deepEqual((await db.query('select structured_payload from public.plans where id=$1',[id])).rows[0].structured_payload,structure);
  });
  await t.test('planning never logs activities or grants rewards',async()=>{
   assert.equal(await count('activities'),0); assert.equal(await count('reward_ledger'),0);
  });
 } finally {await db.close();}
});

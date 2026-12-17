import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

test('food photo reservations and confirmed meal provenance enforce ownership and replay limits',async t=>{
 const db=new PGlite();const alice=randomUUID(),bob=randomUUID(),daily=randomUUID();const hash='a'.repeat(64);
 async function as(user,fn,role='authenticated',anonymous=false){await db.exec('set role '+role);await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)",[user??'',JSON.stringify({sub:user,is_anonymous:anonymous})]);try{return await fn();}finally{await db.exec('reset role');}}
 const reserve=(id,user=alice,digest=hash)=>as(null,async()=>(await db.query('select public.reserve_food_photo_request($1,$2,$3) result',[id,user,digest])).rows[0].result,'service_role');
 const complete=(id,user=alice,status='completed',kind='estimated')=>as(null,()=>db.query('select public.complete_food_photo_request($1,$2,$3,$4)',[id,user,status,kind]),'service_role');
 const log=(id,request,user=alice,patch={},anonymous=false)=>{const data={name:'Synthetic bowl',kcal:250,protein:18,carbs:40,fat:4,low:190,high:330,portion:'About one cup',confirmed:true,...patch};return as(user,async()=>(await db.query('select public.log_photo_meal($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) result',[id,request,data.name,data.kcal,data.protein,data.carbs,data.fat,data.low,data.high,data.portion,data.confirmed])).rows[0].result,'authenticated',anonymous);};
 try{
  await db.exec("create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;grant usage on schema auth to anon,authenticated,service_role;grant execute on function auth.uid() to anon,authenticated,service_role;");
  await db.query('insert into auth.users values($1),($2),($3)',[alice,bob,daily]);const migrations=new URL('../../backend/supabase/migrations/',import.meta.url);for(const file of fs.readdirSync(migrations).filter(file=>file.endsWith('.sql')).sort())await db.exec(fs.readFileSync(new URL(file,migrations),'utf8'));
  await t.test('only service roles reserve/complete; users cannot read or forge reservation metadata',async()=>{
   for(const role of ['anon','authenticated'])await as(alice,async()=>{await assert.rejects(db.query('select * from private.food_photo_requests'),{code:'42501'});await assert.rejects(db.query('select public.reserve_food_photo_request($1,$2,$3)',[randomUUID(),alice,hash]),{code:'42501'});await assert.rejects(db.query("select public.complete_food_photo_request($1,$2,'completed','estimated')",[randomUUID(),alice]),{code:'42501'});},role);
   const functions=(await db.query("select n.nspname,p.proname,p.prosecdef,p.proconfig from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.proname in ('reserve_food_photo_request','complete_food_photo_request','log_photo_meal')")).rows;
   assert.equal(functions.length,6);for(const fn of functions){assert.equal(fn.prosecdef,fn.nspname==='private');assert.deepEqual(fn.proconfig,['search_path=""']);}
   assert.equal((await db.query("select relrowsecurity from pg_class where oid='private.food_photo_requests'::regclass")).rows[0].relrowsecurity,true);
   const columns=(await db.query("select column_name from information_schema.columns where table_schema='private' and table_name='food_photo_requests' order by ordinal_position")).rows.map(row=>row.column_name);assert.deepEqual(columns,['user_id','id','request_hash','status','result_kind','created_at','updated_at']);
  });
  const first=randomUUID(),second=randomUUID();
  await t.test('same request is reserved once, payload reuse conflicts and completed results are not cached',async()=>{
   assert.deepEqual(await reserve(first),{created:true,status:'processing'});assert.deepEqual(await reserve(first),{created:false,status:'processing'});
   await assert.rejects(reserve(first,alice,'b'.repeat(64)),{code:'22023'});await complete(first);await complete(first);
   assert.deepEqual(await reserve(first),{created:false,status:'completed'});await assert.rejects(complete(first,alice,'failed',null),{code:'40001'});
   assert.equal((await db.query('select count(*)::int n from public.meals')).rows[0].n,0);
  });
  await t.test('two-per-minute and ten-per-24-hours quotas count failures and are isolated per account',async()=>{
   await reserve(second);await complete(second,alice,'failed',null);await assert.rejects(reserve(randomUUID()),/PHOTO_RATE_LIMIT/);
   const other=randomUUID();assert.equal((await reserve(other,bob)).created,true);await complete(other,bob,'completed','uncertain');
   for(let i=0;i<10;i++){await reserve(randomUUID(),daily);await db.query("update private.food_photo_requests set created_at=now()-interval '2 minutes' where user_id=$1",[daily]);}
   await assert.rejects(reserve(randomUUID(),daily),/PHOTO_RATE_LIMIT/);assert.equal((await db.query('select count(*)::int n from private.food_photo_requests where user_id=$1',[daily])).rows[0].n,10);
  });
  const meal=randomUUID();
  await t.test('explicit confirmation saves one owned meal with range and editable totals, keeping provenance on retry',async()=>{
   await assert.rejects(log(meal,first,alice,{confirmed:false}),{code:'22023'});await assert.rejects(log(meal,first,bob),{code:'42501'});await assert.rejects(log(meal,first,alice,{},true),{code:'42501'});
   const receipt=await log(meal,first,alice,{kcal:400});assert.equal(receipt.kcal,400);assert.equal(receipt.estimated_kcal_high,330);assert.equal(receipt.nutrition_source,'photo_estimate');assert.equal(receipt.source,'photo_confirmed');assert.equal(receipt.photo_request_id,first);assert.equal(receipt.user_id,alice);
   assert.deepEqual(await log(meal,first,alice,{kcal:400}),receipt);await assert.rejects(log(meal,first,alice,{kcal:401}),{code:'40001'});await assert.rejects(log(randomUUID(),first),{code:'40001'});
   assert.equal((await db.query('select count(*)::int n from public.meals')).rows[0].n,1);await as(bob,async()=>assert.equal((await db.query('select count(*)::int n from public.meals')).rows[0].n,0));
   await as(alice,()=>assert.rejects(db.query("update public.meals set nutrition_source='manual' where id=$1",[meal]),{code:'42501'}));
  });
  await t.test('failed/uncertain requests, oversized strings and invalid numeric ranges cannot save meals',async()=>{
   await assert.rejects(log(randomUUID(),second),{code:'42501'});const uncertain=(await db.query("select id from private.food_photo_requests where user_id=$1 and result_kind='uncertain'",[bob])).rows[0].id;await assert.rejects(log(randomUUID(),uncertain,bob),{code:'42501'});
   for(const patch of [{low:400,high:300},{kcal:-1},{protein:2001},{kcal:null},{low:'NaN'},{portion:'x'.repeat(1001)},{name:' '+ 'x'.repeat(160)}])await assert.rejects(log(randomUUID(),first,alice,patch),{code:'22023'});
   await as(null,()=>assert.rejects(db.query('select public.log_photo_meal($1,$2,\'Test\',1,1,1,1,0,2,\'test\',true)',[randomUUID(),first]),{code:'42501'}),'anon');
  });
  await t.test('manual meal defaults and direct-column restrictions remain compatible',async()=>{
   const id=randomUUID();await as(alice,()=>db.query("select public.log_meal($1,'Manual synthetic',200,10,20,5)",[id]));const row=(await db.query('select * from public.meals where id=$1',[id])).rows[0];assert.equal(row.nutrition_source,'manual');assert.equal(row.photo_request_id,null);
   await as(alice,()=>assert.rejects(db.query("insert into public.meals(id,name,kcal,protein_g,carbs_g,fat_g,nutrition_source) values($1,'Forged',1,1,1,1,'photo_estimate')",[randomUUID()]),{code:'42501'}));
   await assert.rejects(log(id,first),{code:'40001'});
  });
  await t.test('stale processing requests become failed without consuming another reservation',async()=>{
   const id=(await db.query("select id from private.food_photo_requests where user_id=$1 limit 1",[daily])).rows[0].id;await db.query("update private.food_photo_requests set created_at=now()-interval '5 minutes' where user_id=$1 and id=$2",[daily,id]);
   assert.deepEqual(await reserve(id,daily),{created:false,status:'failed'});await assert.rejects(complete(id,daily),{code:'40001'});
  });
 }finally{await db.close();}
});

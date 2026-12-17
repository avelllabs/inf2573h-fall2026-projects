import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
test('chat media quotas protect both actions, privacy, account isolation and retry identity',async t=>{
 const db=new PGlite(),alice=randomUUID(),bob=randomUUID(),hash='a'.repeat(64);
 async function as(role,fn){await db.exec(`set role ${role}`);try{return await fn();}finally{await db.exec('reset role');}}
 const reserve=(id=randomUUID(),user=alice,action='transcribe',fingerprint=hash,role='service_role')=>as(role,async()=>(await db.query('select public.reserve_chat_media_request($1,$2,$3,$4) result',[id,user,action,fingerprint])).rows[0].result);
 const complete=(id,user=alice,status='completed',role='service_role')=>as(role,()=>db.query('select public.complete_chat_media_request($1,$2,$3)',[id,user,status]));
 const clear=()=>db.exec('delete from private.chat_media_requests');
 const seed=(user,count,action='transcribe',status='completed',age='2 minutes')=>db.query("insert into private.chat_media_requests(user_id,id,action,request_hash,status,created_at) select $1,gen_random_uuid(),$3,$4,$5,now()-$6::interval from generate_series(1,$2::int)",[user,count,action,hash,status,age]);
 try{
  await db.exec("create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to anon,authenticated,service_role;grant execute on function auth.uid() to anon,authenticated,service_role;");await db.query('insert into auth.users values($1),($2)',[alice,bob]);
  const dir=new URL('../../backend/supabase/migrations/',import.meta.url);for(const file of fs.readdirSync(dir).filter(x=>x.endsWith('.sql')).sort())await db.exec(fs.readFileSync(new URL(file,dir),'utf8'));
  await t.test('only service role can reserve/complete or access metadata; no media fields exist',async()=>{
   for(const role of ['anon','authenticated']){await assert.rejects(reserve(undefined,alice,'image',hash,role),{code:'42501'});await assert.rejects(complete(randomUUID(),alice,'failed',role),{code:'42501'});await as(role,()=>assert.rejects(db.query('select * from private.chat_media_requests'),{code:'42501'}));}
   assert.equal((await db.query("select relrowsecurity from pg_class where oid='private.chat_media_requests'::regclass")).rows[0].relrowsecurity,true);
   const fields=(await db.query("select column_name from information_schema.columns where table_schema='private' and table_name='chat_media_requests' order by ordinal_position")).rows.map(r=>r.column_name);assert.deepEqual(fields,['user_id','id','action','request_hash','status','created_at','updated_at']);
   const functions=(await db.query("select n.nspname,p.prosecdef,p.proconfig from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.proname in ('reserve_chat_media_request','complete_chat_media_request')")).rows;assert.equal(functions.length,4);for(const fn of functions){assert.equal(fn.prosecdef,fn.nspname==='private');assert.deepEqual(fn.proconfig,['search_path=""']);}
  });
  await t.test('invalid action/hash/user is rejected before insertion',async()=>{
   for(const args of [[null,alice,'transcribe',hash],[randomUUID(),null,'image',hash],[randomUUID(),randomUUID(),'image',hash],[randomUUID(),alice,'delete_plan',hash],[randomUUID(),alice,'image','not-a-hash']])await assert.rejects(reserve(...args),{code:'22023'});assert.equal((await db.query('select count(*)::int n from private.chat_media_requests')).rows[0].n,0);
  });
  await t.test('same account+ID+payload reserves once, while action/hash changes conflict',async()=>{
   const id=randomUUID();assert.deepEqual(await reserve(id),{created:true,status:'processing'});assert.deepEqual(await reserve(id),{created:false,status:'processing'});await assert.rejects(reserve(id,alice,'image'),{code:'22023'});await assert.rejects(reserve(id,alice,'transcribe','b'.repeat(64)),{code:'22023'});
   assert.equal((await reserve(id,bob,'image')).created,true);await complete(id);await complete(id);assert.deepEqual(await reserve(id),{created:false,status:'completed'});await assert.rejects(complete(id,alice,'failed'),{code:'40001'});await assert.rejects(complete(randomUUID()),{code:'22023'});await assert.rejects(complete(id,alice,'processing'),{code:'22023'});
  });
  await t.test('six per minute combines actions and counts failed attempts',async()=>{
   await clear();for(let i=0;i<6;i++){const id=randomUUID();await reserve(id,alice,i%2?'image':'transcribe');await complete(id,alice,'failed');}await assert.rejects(reserve(),{code:'P0001'});await assert.rejects(reserve(randomUUID(),alice,'image'),{code:'P0001'});assert.equal((await reserve(randomUUID(),bob,'image')).created,true);
  });
  await t.test('Snap meal and Chat photo questions share one 10-per-24-hours photo cap; audio stays available',async()=>{
   await clear();await db.exec('delete from private.food_photo_requests');await seed(alice,6,'image','failed');
   await db.query("insert into private.food_photo_requests(user_id,id,request_hash,status,created_at) select $1,gen_random_uuid(),$2,'failed',now()-interval '2 minutes' from generate_series(1,4)",[alice,hash]);
   await assert.rejects(reserve(randomUUID(),alice,'image'),{code:'P0001',message:'CHAT_MEDIA_RATE_LIMIT'});
   await assert.rejects(as('service_role',()=>db.query('select public.reserve_food_photo_request($1,$2,$3)',[randomUUID(),alice,hash])),{code:'P0001',message:'PHOTO_RATE_LIMIT'});
   assert.equal((await reserve()).created,true);assert.equal((await reserve(randomUUID(),bob,'image')).created,true);
   await db.exec('delete from private.food_photo_requests');
  });
  await t.test('daily cap is 60 combined; image cap is 10 without blocking available audio',async()=>{
   await clear();await seed(alice,60,'transcribe','failed');await assert.rejects(reserve(),{code:'P0001'});await assert.rejects(reserve(randomUUID(),alice,'image'),{code:'P0001'});
   await clear();await seed(alice,9,'image','failed');assert.equal((await reserve(randomUUID(),alice,'image')).created,true);await assert.rejects(reserve(randomUUID(),alice,'image'),{code:'P0001'});assert.equal((await reserve()).created,true);
   await clear();await seed(alice,60,'image','completed','25 hours');assert.equal((await reserve(randomUUID(),alice,'image')).created,true);
  });
  await t.test('stalled requests become failed and cannot be revived by delayed completion',async()=>{
   await clear();const id=randomUUID();await reserve(id);await db.query("update private.chat_media_requests set created_at=now()-interval '91 seconds' where id=$1",[id]);assert.deepEqual(await reserve(id),{created:false,status:'failed'});await assert.rejects(complete(id),{code:'40001'});await complete(id,alice,'failed');
   const body=(await db.query("select pg_get_functiondef('private.reserve_chat_media_request(uuid,uuid,text,text)'::regprocedure) definition")).rows[0].definition;assert.match(body,/pg_advisory_xact_lock/);assert.match(body,/chat-media:/);
  });
  await t.test('global photo cap combines both endpoints across accounts and keeps retries and audio available',async()=>{
   await clear();await db.exec('delete from private.food_photo_requests');
   await db.query("insert into private.food_photo_requests(user_id,id,request_hash,status,created_at) select $1,gen_random_uuid(),$2,'failed',clock_timestamp() from generate_series(1,120)",[alice,hash]);
   await db.query("insert into private.chat_media_requests(user_id,id,action,request_hash,status,created_at) select $1,gen_random_uuid(),'image',$2,'failed',clock_timestamp() from generate_series(1,79)",[alice,hash]);
   const last=randomUUID();assert.equal((await reserve(last,bob,'image')).created,true);
   await assert.rejects(reserve(randomUUID(),bob,'image'),{code:'P0001',message:'CHAT_MEDIA_RATE_LIMIT_GLOBAL'});
   await assert.rejects(as('service_role',()=>db.query('select public.reserve_food_photo_request($1,$2,$3)',[randomUUID(),bob,hash])),{code:'P0001',message:'PHOTO_RATE_LIMIT_GLOBAL'});
   assert.deepEqual(await reserve(last,bob,'image'),{created:false,status:'processing'});
   assert.equal((await reserve(randomUUID(),bob,'transcribe')).created,true);
   for(const signature of ['private.reserve_chat_media_request(uuid,uuid,text,text)','private.reserve_food_photo_request(uuid,uuid,text)']){
    const definition=(await db.query('select pg_get_functiondef($1::regprocedure) definition',[signature])).rows[0].definition;
    assert.match(definition,/form-ai-media-global/);assert(definition.indexOf('form-ai-media-global')<definition.indexOf('ai-photo:'));
   }
   await clear();await db.exec('delete from private.food_photo_requests');
  });
  await t.test('global audio cap counts failures, is independent from photos and resets at the UTC day boundary',async()=>{
   await clear();
   await db.query("insert into private.chat_media_requests(user_id,id,action,request_hash,status,created_at) select $1,gen_random_uuid(),'transcribe',$2,'failed',clock_timestamp() from generate_series(1,499)",[alice,hash]);
   const last=randomUUID();assert.equal((await reserve(last,bob)).created,true);
   await assert.rejects(reserve(randomUUID(),bob),{code:'P0001',message:'CHAT_MEDIA_RATE_LIMIT_GLOBAL'});
   assert.deepEqual(await reserve(last,bob),{created:false,status:'processing'});assert.equal((await reserve(randomUUID(),bob,'image')).created,true);
   await db.query("update private.chat_media_requests set created_at=(date_trunc('day',clock_timestamp() at time zone 'UTC') at time zone 'UTC')-interval '1 second' where user_id=$1",[alice]);
   assert.equal((await reserve(randomUUID(),bob)).created,true);await clear();
  });
  await t.test('account deletion removes only that account operational metadata',async()=>{
   await clear();await reserve(randomUUID(),alice);await reserve(randomUUID(),bob);await db.query('delete from auth.users where id=$1',[alice]);assert.deepEqual((await db.query('select user_id from private.chat_media_requests')).rows.map(r=>r.user_id),[bob]);
  });
 }finally{await db.close();}
});

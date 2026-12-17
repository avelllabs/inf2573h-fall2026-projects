import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';

const source=name=>fs.readFileSync(new URL(`../../backend/supabase/functions/${name}`,import.meta.url),'utf8');
const compile=text=>ts.transpileModule(text,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const exports={};vm.runInNewContext(compile(source('push-nudges/messages.ts')),{exports,TextDecoder,Uint8Array});
const owner='00000000-0000-4000-8000-000000000001',requestId='00000000-0000-4000-8000-000000000002',registrationId='00000000-0000-4000-8000-000000000003';
const token='ExponentPushToken[synthetic-test-device]';
function worker({anonymous=false,authError=false,claimError=null,replay=null,ticket={status:'ok',id:'synthetic-ticket'},providerThrows=false}={}){
 let handler;const calls=[],messages=[];
 const admin={rpc:async(name,args)=>{calls.push({name,args});if(name==='reserve_push_test')return{data:replay??{request_id:requestId,send:true,user_id:owner,registration_id:registrationId,token},error:claimError};return{data:null,error:null};}};
 vm.runInNewContext(compile(source('push-test/index.ts')),{exports:{},Response,Request,AbortSignal,TextDecoder,Uint8Array,Date,
  Deno:{env:{get:name=>({SUPABASE_URL:'https://synthetic.test',SUPABASE_ANON_KEY:'public',SUPABASE_SERVICE_ROLE_KEY:'private'})[name]},serve:fn=>{handler=fn;}},
  require:name=>name==='../push-nudges/messages.ts'?exports:{createClient:(_,key)=>key==='private'?admin:{auth:{getUser:async()=>({data:{user:authError?null:{id:owner,is_anonymous:anonymous}},error:authError})}}},
  fetch:async(url,options)=>{messages.push({url,options});if(providerThrows)throw Error('secret-provider-body');return Response.json({data:[ticket]});},
 });
 return{calls,messages,run:async(body={request_id:requestId,registration_id:registrationId},headers={Authorization:'Bearer synthetic-token','Content-Type':'application/json'})=>{const response=await handler(new Request('https://synthetic.test/push-test',{method:'POST',headers,body:JSON.stringify(body)}));return{status:response.status,body:await response.json()};}};
}

test('self-test authenticates a nonanonymous caller and refuses recipient or token input before sending',async()=>{
 for(const settings of [{anonymous:true},{authError:true}]){const w=worker(settings);assert.equal((await w.run()).status,401);assert.equal(w.calls.length,0);assert.equal(w.messages.length,0);}
 const w=worker();for(const body of [{request_id:requestId,registration_id:registrationId,to:token},{request_id:requestId,registration_id:'bad'},'x'.repeat(2000)])assert.equal((await w.run(body)).status,400);
 assert.equal((await w.run({},{})).status,401);assert.equal(w.messages.length,0);
});
test('self-test sends one generic short-lived message to the claimed device and reports acceptance only',async()=>{
 const w=worker(),result=await w.run();assert.equal(result.status,200);assert.equal(result.body.status,'accepted');assert.equal(result.body.delivery_verified,false);
 const payload=JSON.parse(w.messages[0].options.body);assert.equal(payload.length,1);assert.equal(payload[0].to,token);assert.equal(payload[0].ttl,60);assert.equal(payload[0].data.account,owner);assert.equal(payload[0].data.request_id,requestId);assert.equal(w.messages[0].options.redirect,'error');
 assert(!JSON.stringify(result.body).includes(token));assert(!/kcal|weight|injury|meal/i.test(payload[0].title+payload[0].body));
 assert.equal(w.calls[0].args.p_user_id,owner);assert.equal(w.calls[1].args.p_status,'accepted');
});
test('replay, rate limits and unknown sends never silently trigger a second provider request',async()=>{
 const replay=worker({replay:{request_id:requestId,send:false,status:'reserved'}});assert.equal((await replay.run()).body.status,'unknown');assert.equal(replay.messages.length,0);
 const limited=worker({claimError:{message:'PUSH_TEST_RATE_LIMIT'}});assert.equal((await limited.run()).status,429);assert.equal(limited.messages.length,0);
 const stale=worker({claimError:{message:'PUSH_DEVICE_NOT_REGISTERED'}});assert.equal((await stale.run()).status,409);assert.equal(stale.messages.length,0);
 const failed=worker({providerThrows:true});assert.equal((await failed.run()).status,503);assert.equal(failed.messages.length,1);assert.equal(failed.calls.at(-1).args.p_status,'unknown');
});
test('invalid-token cleanup uses the exact claimed owner and generation and never exposes provider text',async()=>{
 const w=worker({ticket:{status:'error',details:{error:'DeviceNotRegistered'},message:'sensitive provider detail'}});const result=await w.run();
 assert.equal(result.body.status,'failed');assert.equal(result.body.error_code,'DeviceNotRegistered');assert(!JSON.stringify(result).includes('sensitive'));
 assert.deepEqual(JSON.parse(JSON.stringify(w.calls.at(-1))),{name:'forget_push_registrations',args:{p_devices:[{token,user_id:owner,registration_id:registrationId}]}});
});

test('verified registration and self-test SQL enforce owner identity, consent, replay, quotas and account cascades',async()=>{
 const db=new PGlite(),alice=randomUUID(),bob=randomUUID(),aToken='ExponentPushToken[syntheticAlice]',bToken='ExponentPushToken[syntheticBob]';
 async function role(name,user,fn){await db.exec(`set role ${name}`);await db.query("select set_config('request.jwt.claim.sub',$1,false)",[user??'']);await db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({sub:user,is_anonymous:false})]);try{return await fn();}finally{await db.exec('reset role');}}
 const register=(who,t)=>role('authenticated',who,async()=>(await db.query("select public.register_push_device_confirmed($1,'ios','America/Toronto',true,true) as receipt",[t])).rows[0].receipt);
 const reserve=(who,id,reg)=>role('service_role',null,async()=>(await db.query('select public.reserve_push_test($1,$2,$3) as result',[who,id,reg])).rows[0].result);
 try{
  await db.exec("create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;grant usage on schema auth to authenticated,anon,service_role;grant execute on function auth.uid() to authenticated,anon,service_role;");
  const folder=new URL('../../backend/supabase/migrations/',import.meta.url);for(const file of fs.readdirSync(folder).filter(f=>f.endsWith('.sql')).sort())await db.exec(fs.readFileSync(new URL(file,folder),'utf8'));
  await db.query('insert into auth.users values($1),($2)',[alice,bob]);
  const receipt=await register(alice,aToken),other=await register(bob,bToken);assert.equal(receipt.user_id,alice);assert.equal(receipt.weekly_recap,true);assert(receipt.confirmed_at);assert(!JSON.stringify(receipt).includes(aToken));
  const stored=(await db.query('select registration_id from private.push_devices where user_id=$1',[alice])).rows[0];assert.equal(receipt.registration_id,stored.registration_id);
  await assert.rejects(role('authenticated',alice,()=>db.query('select * from private.push_test_requests')),/permission denied/);
  await assert.rejects(role('authenticated',alice,()=>db.query('select public.reserve_push_test($1,$2,$3)',[alice,randomUUID(),receipt.registration_id])),/permission denied/);
  await assert.rejects(role('anon',null,()=>db.query("select public.register_push_device_confirmed($1,'ios','UTC',true,true)",[aToken])),/permission denied/);
  await assert.rejects(reserve(alice,randomUUID(),other.registration_id),/PUSH_DEVICE_NOT_REGISTERED/);
  const id=randomUUID(),claimed=await reserve(alice,id,receipt.registration_id);assert.equal(claimed.token,aToken);assert.equal(claimed.send,true);
  assert.equal((await reserve(alice,id,receipt.registration_id)).send,false);
  await assert.rejects(reserve(alice,id,other.registration_id),/PUSH_TEST_CONFLICT/);
  await assert.rejects(reserve(alice,randomUUID(),receipt.registration_id),/PUSH_TEST_RATE_LIMIT/);
  await role('service_role',null,()=>db.query("select public.complete_push_test($1,$2,$3,'accepted',null)",[alice,id,receipt.registration_id]));
  assert.equal((await reserve(alice,id,receipt.registration_id)).status,'accepted');
  await db.query("update private.push_test_requests set created_at=clock_timestamp()-interval '2 hours' where user_id=$1",[alice]);
  for(let i=0;i<4;i++)await db.query("insert into private.push_test_requests(user_id,request_id,registration_id,created_at) values($1,$2,$3,clock_timestamp()-interval '3 hours')",[alice,randomUUID(),receipt.registration_id]);
  await assert.rejects(reserve(alice,randomUUID(),receipt.registration_id),/PUSH_TEST_RATE_LIMIT/);
  const refreshed=await register(alice,aToken);assert.notEqual(refreshed.registration_id,receipt.registration_id);await assert.rejects(reserve(alice,randomUUID(),receipt.registration_id),/PUSH_DEVICE_NOT_REGISTERED/);
  await db.query('delete from auth.users where id=$1',[alice]);assert.equal((await db.query('select count(*)::int as n from private.push_test_requests where user_id=$1',[alice])).rows[0].n,0);assert.equal((await db.query('select count(*)::int as n from private.push_devices where user_id=$1',[alice])).rows[0].n,0);
  assert.equal((await db.query('select count(*)::int as n from private.push_devices where user_id=$1',[bob])).rows[0].n,1);
 }finally{await db.close();}
});

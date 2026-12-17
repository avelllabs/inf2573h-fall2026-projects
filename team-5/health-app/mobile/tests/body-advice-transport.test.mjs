import assert from 'node:assert/strict';
import {test} from 'node:test';
import fs from 'node:fs';
import ts from 'typescript';
const module=source=>'data:text/javascript;base64,'+Buffer.from(ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ES2022}}).outputText).toString('base64');
const read=path=>fs.readFileSync(new URL(path,import.meta.url),'utf8');
const modules=new Map();
async function load(relative,replacements={}){
 let file=new URL(relative,new URL('../../',import.meta.url));if(!file.pathname.endsWith('.ts'))file=new URL(file.href+'.ts');
 let source=fs.readFileSync(file,'utf8');for(const [from,to] of Object.entries(replacements))source=source.replace(from,to);
 let output=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
 for(const match of [...output.matchAll(/from ['"](\.[^'"]+)['"]/g)]){let target=new URL(match[1],file);if(!target.pathname.endsWith('.ts'))target=new URL(target.href+'.ts');if(!modules.has(target.href))modules.set(target.href,await load(target.href));output=output.replace(match[0],`from '${modules.get(target.href)}'`);}
 return 'data:text/javascript;base64,'+Buffer.from(output).toString('base64');
}
const body=module(read('../../shared/body.ts'));
const advice=module(read('../../shared/body-advice.ts').replace("from './body.ts'",`from '${body}'`));
const provider=await load('backend/supabase/functions/body-advice/provider.ts');
const {extractBodyAdvice,bodyExtractionSchema}=await import(provider);
const id='71111111-1111-4111-8111-111111111111';
const input={request_id:id,message:'Weight 70 kg',local_date:'2026-10-12',locale:'en'};
const extracted={status:'draft',measurements:[{field:'weightKg',value:70,unit:'kg',evidence:'Weight 70 kg'}],ageYears:null,ageEvidence:null,localDate:null,dateEvidence:null,question:null};
const response=value=>new Response(JSON.stringify({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(value)}]}]}),{status:200});
test('provider requests an unsaved strict draft with only the supplied message and local date',async()=>{
 let options;
 const result=await extractBodyAdvice('synthetic-only',input,async(url,opts)=>{assert.equal(url,'https://api.openai.com/v1/responses');options=opts;return response(extracted);});
 const sent=JSON.parse(options.body);assert.equal(sent.store,false);assert.equal(sent.text.format.strict,true);assert.deepEqual(JSON.parse(sent.input),{message:input.message,local_date:input.local_date,locale:input.locale});assert.equal(result.measurements.weightKg,70);assert.equal(options.redirect,'error');assert.ok(options.signal instanceof AbortSignal);
 const inspect=schema=>{if(schema.type==='object'){assert.equal(schema.additionalProperties,false);assert.deepEqual([...schema.required].sort(),Object.keys(schema.properties).sort());Object.values(schema.properties).forEach(inspect);}if(schema.items)inspect(schema.items);};inspect(bodyExtractionSchema);
});
test('provider refusal, incomplete output, tools, multiple answers and forged measurements fail without retry',async()=>{
 for(const data of [{status:'incomplete',output:[]},{status:'completed',output:[{type:'function_call'}]},{status:'completed',output:[{type:'message',content:[{type:'refusal'}]}]},{status:'completed',output:[{type:'message',content:[{type:'output_text',text:'{}'},{type:'output_text',text:'{}'}]}]}]){
  let calls=0;await assert.rejects(()=>extractBodyAdvice('synthetic-only',input,async()=>{calls++;return new Response(JSON.stringify(data));}));assert.equal(calls,1);
 }
 await assert.rejects(()=>extractBodyAdvice('synthetic-only',input,async()=>response({...extracted,measurements:[{...extracted.measurements[0],value:80}]})),/evidence/);
 await assert.rejects(()=>extractBodyAdvice('synthetic-only',input,async()=>new Response('provider internals',{status:500})),/AI_UNAVAILABLE/);
 await assert.rejects(()=>extractBodyAdvice('synthetic-only',input,async()=>new Response(' '.repeat(100001))));
});
test('provider response deadline cancels a stalled body stream',async()=>{
 let cancelled=false;const stream=new ReadableStream({cancel(){cancelled=true;}}),hold=setTimeout(()=>{},500);
 try{await assert.rejects(()=>extractBodyAdvice('synthetic-only',input,async()=>new Response(stream),25));}finally{clearTimeout(hold);}assert.equal(cancelled,true);
});
let serial=0;
async function clientModule(client){
 const key=`__bodyAdviceClient${++serial}`;globalThis[key]=client;
 const source=read('../src/lib/body-advice.ts').replace("import * as Crypto from 'expo-crypto';",`const Crypto={randomUUID:()=> '${id}'};`).replace("import { FunctionsHttpError } from '@supabase/supabase-js';",'class FunctionsHttpError extends Error {}').replace("from '../../../shared/body-advice'",`from '${advice}'`).replace("from '../../../shared/body'",`from '${body}'`).replace("import { supabase } from './supabase';",`const supabase=globalThis['${key}'];`);
 try{return await import(module(source));}finally{delete globalThis[key];}
}
const result={status:'draft',localDate:'2026-10-12',measurements:{weightKg:70,heightCm:null,waistCm:null,hipCm:null,chestCm:null,upperArmCm:null,thighCm:null},ageYears:null,note:'',question:null};
const draft={id,localDate:result.localDate,...result.measurements,ageYears:null,note:'',source:'chat'};
test('review tokens keep measurements out of URLs, clone drafts, expire and enforce account ownership',async()=>{
 const api=await clientModule(null),original={...draft};const token=api.putBodyReview('user-a',original);original.weightKg=99;
 assert.equal(api.getBodyReview('user-b',token),null);assert.equal(api.getBodyReview('user-a','wrong'),null);assert.equal(api.getBodyReview('user-a',token).weightKg,70);
 const readback=api.getBodyReview('user-a',token);readback.weightKg=88;assert.equal(api.getBodyReview('user-a',token).weightKg,70);
 api.clearBodyReview('user-b',token);assert.ok(api.getBodyReview('user-a',token));api.clearBodyReview('user-a',token);assert.equal(api.getBodyReview('user-a',token),null);
 const next=api.putBodyReview('user-a',draft),now=Date.now;Date.now=()=>now()+31*60*1000;try{assert.equal(api.getBodyReview('user-a',next),null);}finally{Date.now=now;}
 assert.throws(()=>api.putBodyReview('user-a',{...draft,weightKg:null}));
});
test('body advice carries the captured bearer token and returns only a matching verified draft',async()=>{
 const calls=[];const client={auth:{getSession:async()=>({data:{session:{user:{id:'user-a'},access_token:'synthetic-token'}},error:null})},functions:{invoke:async(name,options)=>{calls.push({name,options});return {data:{request_id:id,result},error:null};}}};
 const api=await clientModule(client);assert.deepEqual(await api.requestBodyAdvice(input),result);assert.equal(calls[0].name,'body-advice');assert.equal(calls[0].options.headers.Authorization,'Bearer synthetic-token');assert.deepEqual(calls[0].options.body,input);
});
test('sign-out, account changes and malformed or wrong-request responses never become a review draft',async()=>{
 for(const mode of ['unsigned','switched','wrong-id','malformed','network']){
  let sessions=0,calls=0;
  const client={auth:{getSession:async()=>({data:{session:mode==='unsigned'?null:{user:{id:mode==='switched'&&++sessions>1?'user-b':'user-a'},access_token:'synthetic-token'}},error:null})},functions:{invoke:async()=>{calls++;return {data:{request_id:mode==='wrong-id'?'other':id,result:mode==='malformed'?{...result,measurements:{...result.measurements,weightKg:9999}}:result},error:mode==='network'?new Error('network'):null};}}};
  const api=await clientModule(client);await assert.rejects(()=>api.requestBodyAdvice(input));assert.equal(calls,mode==='unsigned'?0:1);
 }
});
test('body edge authenticates, reserves quotas, rejects replay and writes only request metadata',async()=>{
 const prior={Deno:globalThis.Deno,fetch:globalThis.fetch,client:globalThis.__bodyEdgeClient};let handler,user={id,is_anonymous:false},reserveError=null,created=true,providerCalls=0,completeError=null;const rpcCalls=[];
 globalThis.Deno={env:{get:name=>({SUPABASE_URL:'https://synthetic.test',SUPABASE_ANON_KEY:'public',SUPABASE_SERVICE_ROLE_KEY:'private',OPENAI_API_KEY:'synthetic'})[name]},serve:fn=>{handler=fn;}};
 globalThis.__bodyEdgeClient=(_url,key)=>key==='public'?{auth:{getUser:async()=>({data:{user},error:null})}}:{rpc:async(name,args)=>{rpcCalls.push({name,args});return name==='reserve_body_advice_request'?{data:{created},error:reserveError}:{data:null,error:completeError};}};
 globalThis.fetch=async url=>{if(new URL(url).pathname==='/rest/v1/rpc/record_ai_usage_batch')return new Response(null,{status:204});assert.equal(String(url),'https://api.openai.com/v1/responses');providerCalls++;return response(extracted);};
 try{
  await import(await load('backend/supabase/functions/body-advice/index.ts',{"import { createClient } from 'npm:@supabase/supabase-js@2.117.3';":'const createClient=globalThis.__bodyEdgeClient;'}));
  const invoke=(body=input,authorization='Bearer synthetic')=>handler(new Request('https://synthetic.test',{method:'POST',headers:{'Content-Type':'application/json',Authorization:authorization},body:JSON.stringify(body)}));
  assert.equal((await invoke(input,'')).status,401);user={...user,is_anonymous:true};assert.equal((await invoke()).status,401);assert.equal(providerCalls,0);assert.equal(rpcCalls.length,0);user={...user,is_anonymous:false};
  assert.equal((await invoke({...input,message:'x'.repeat(4001)})).status,400);assert.equal(providerCalls,0);
  const success=await invoke();assert.equal(success.status,200);assert.equal((await success.json()).request_id,id);assert.equal(providerCalls,1);assert.match(rpcCalls[0].args.p_hash,/^[a-f0-9]{64}$/);assert.deepEqual(Object.keys(rpcCalls[0].args).sort(),['p_hash','p_id','p_user_id']);
  created=false;assert.equal((await invoke()).status,409);assert.equal(providerCalls,1);
  created=true;reserveError={message:'BODY_RATE_LIMIT'};assert.equal((await invoke()).status,429);assert.equal(providerCalls,1);
  reserveError=null;completeError={message:'SECRET'};const failure=await invoke();assert.equal(failure.status,503);assert.ok(!(await failure.text()).includes('SECRET'));assert.equal(rpcCalls.at(-1).args.p_status,'failed');
  assert.ok(rpcCalls.every(call=>['reserve_body_advice_request','complete_body_advice_request'].includes(call.name)));
 }finally{globalThis.Deno=prior.Deno;globalThis.fetch=prior.fetch;globalThis.__bodyEdgeClient=prior.client;}
});

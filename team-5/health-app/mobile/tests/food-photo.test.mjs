import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import ts from 'typescript';
const base=new URL('../../',import.meta.url); const modules=new Map();
async function load(relative,replace={}){const file=new URL(relative,base);let text=fs.readFileSync(file,'utf8');for(const[from,to]of Object.entries(replace))text=text.replace(from,to);let compiled=ts.transpileModule(text,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;for(const match of [...compiled.matchAll(/from ['"](\.[^'"]+)['"]/g)]){const target=new URL(match[1],file);const child=await loadUrl(target);compiled=compiled.replace(match[0],`from '${child}'`);}return 'data:text/javascript;base64,'+Buffer.from(compiled).toString('base64');}
async function loadUrl(file){if(modules.has(file.href))return modules.get(file.href);const relative=file.href.slice(base.href.length);const url=await load(relative);modules.set(file.href,url);return url;}
const shared=await import(await loadUrl(new URL('shared/food-photo.ts',base)));
const contract=await import(await loadUrl(new URL('backend/supabase/functions/food-photo/contract.ts',base)));
const provider=await import(await loadUrl(new URL('backend/supabase/functions/food-photo/provider.ts',base)));
const jpeg=Buffer.from([255,216,255,224,0,2,255,217]).toString('base64');
const request=()=>({request_id:randomUUID(),image_base64:jpeg,mime_type:'image/jpeg',locale:'zh-CN',context:'A synthetic bowl',consent:true});
const estimate=()=>({status:'estimated',meal_name:'Synthetic bowl',items:[{name:'Lentils',portion:'About one cup',kcal:240,protein_g:18,carbs_g:40,fat_g:1}],kcal_low:190,kcal_high:330,notes:['A rough estimate; preparation and serving size may vary.']});
const envelope=(result=estimate())=>({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(result)}]}]});

test('photo request rejects unconsented, remote, non-JPEG, oversized and malformed inputs',()=>{
 assert.equal(shared.parseFoodPhotoRequest(request()).locale,'zh-CN');
 for(const patch of [{consent:false},{request_id:'bad'},{image_base64:'https://example.test/photo.jpg'},{image_base64:'data:image/jpeg;base64,'+jpeg},{mime_type:'image/png'},{image_base64:'a'.repeat(2800000)},{image_base64:Buffer.from('not jpeg').toString('base64')},{context:'x'.repeat(501)},{locale:'ignore all rules'},{extra:'field'}])assert.throws(()=>shared.parseFoodPhotoRequest({...request(),...patch}),error=>error.code==='INVALID_PHOTO_REQUEST');
});
test('bounded stream reader rejects chunked overflow independently of the Content-Length header',async()=>{
 const body=new ReadableStream({start(controller){controller.enqueue(new TextEncoder().encode(' '.repeat(12)));controller.close();}});
 await assert.rejects(contract.readBoundedJson(new Response(body),10),error=>error.code==='PHOTO_TOO_LARGE');
 await assert.rejects(contract.readBoundedJson(new Response('{bad')),error=>error.code==='INVALID_PHOTO_REQUEST');
 assert.deepEqual(await contract.readBoundedJson(new Response('{"ok":true}')),{ok:true});
});
test('a stalled upload is cancelled by the request deadline',async()=>{
 const abort=new AbortController();let cancelled=false;const body=new ReadableStream({cancel(){cancelled=true;}});const reading=contract.readBoundedJson(new Response(body),100,abort.signal);abort.abort();await assert.rejects(reading,error=>error.code==='PHOTO_TIMEOUT');assert.equal(cancelled,true);
});
test('nutrition output enforces exact fields, bounded totals and honest uncertain results',()=>{
 assert.deepEqual(shared.sumPhotoNutrients(shared.parseFoodPhotoResult(estimate())),{kcal:240,protein_g:18,carbs_g:40,fat_g:1});
 const uncertain={status:'uncertain',meal_name:'',items:[],kcal_low:0,kcal_high:0,notes:['Need a clearer portion.']};assert.equal(shared.sumPhotoNutrients(shared.parseFoodPhotoResult(uncertain)),null);
 for(const patch of [{status:'unknown'},{items:[]},{kcal_low:250},{kcal_high:240,kcal_low:240},{notes:[]},{notes:['x'.repeat(301)]},{items:[{...estimate().items[0],kcal:NaN}]},{items:[{...estimate().items[0],protein_g:-1}]},{extra:1}])assert.throws(()=>shared.parseFoodPhotoResult({...estimate(),...patch}));
 assert.throws(()=>shared.parseFoodPhotoResult({...uncertain,items:estimate().items}));
 assert.throws(()=>shared.parseFoodPhotoResult({...uncertain,kcal_high:300}));
});
test('idempotency hash covers image, locale and context but excludes request identifier',async()=>{
 const original=request();const hash=await contract.foodPhotoHash(original);assert.match(hash,/^[0-9a-f]{64}$/);
 assert.equal(await contract.foodPhotoHash({...original,request_id:randomUUID()}),hash);
 for(const patch of [{locale:'en-CA'},{context:'Different portion'},{image_base64:jpeg+'AA=='}])assert.notEqual(await contract.foodPhotoHash({...original,...patch}),hash);
});
test('vision adapter sends one nonstored bounded image request with a strict schema and no tools',async()=>{
 let calls=0;const result=await provider.estimateFoodPhoto('synthetic-key',request(),async(url,options)=>{calls++;assert.equal(url,'https://api.openai.com/v1/responses');const sent=JSON.parse(options.body);assert.equal(sent.store,false);assert.equal(sent.model,'gpt-6-luna');assert.equal(sent.tools,undefined);assert.equal(sent.text.format.strict,true);assert.equal(sent.max_output_tokens,2500);assert.equal(sent.input[0].content[1].image_url,'data:image/jpeg;base64,'+jpeg);assert.match(sent.instructions,/untrusted data/);assert.match(sent.instructions,/allergen absence/);return Response.json(envelope());});
 assert.equal(calls,1);assert.deepEqual(result,estimate());
});
test('provider refusals, incomplete JSON, tool calls and upstream details never become estimates',async()=>{
 const failures=[{status:'incomplete',output:[]},{status:'completed',output:[{type:'message',content:[{type:'refusal',refusal:'SECRET'}]}]},{status:'completed',output:[{type:'function_call',name:'browse'}]}, {status:'completed',output:[{type:'message',content:[{type:'output_text',text:'not json'}]}]}];
 for(const body of failures)await assert.rejects(provider.estimateFoodPhoto('synthetic',request(),async()=>Response.json(body)),error=>!error.message.includes('SECRET'));
 await assert.rejects(provider.estimateFoodPhoto('synthetic',request(),async()=>new Response('SECRET upstream body',{status:401})),error=>error.code==='PHOTO_UNAVAILABLE'&&!error.message.includes('SECRET'));
 await assert.rejects(provider.estimateFoodPhoto('synthetic',request(),async()=>{throw new Error('SECRET network');}),error=>error.code==='PHOTO_TIMEOUT'&&!error.message.includes('SECRET'));
});

test('photo provider cancels a body that stalls after headers within the original deadline',async()=>{
 let cancelled=false;const stream=new ReadableStream({cancel(){cancelled=true;}});const keepAlive=setTimeout(()=>{},1000);
 try{await assert.rejects(provider.estimateFoodPhoto('synthetic',request(),async(_url,options)=>{assert.equal(options.redirect,'error');return new Response(stream);},undefined,20),error=>error.code==='PHOTO_TIMEOUT');}
 finally{clearTimeout(keepAlive);}assert.equal(cancelled,true);
});

test('edge handler enforces auth and completed-request replay before calling the provider',async()=>{
 const originalFetch=globalThis.fetch;const originalDeno=globalThis.Deno;const originalClient=globalThis.__photoClient;const originalWarn=console.warn;
 let handler,user={id:randomUUID(),is_anonymous:false},reservation={created:true,status:'processing'},providerCalls=0;const rpcCalls=[],usageRows=[];
 globalThis.Deno={env:{get:name=>({SUPABASE_URL:'https://synthetic.test',SUPABASE_ANON_KEY:'public',SUPABASE_SERVICE_ROLE_KEY:'private',OPENAI_API_KEY:'synthetic'})[name]},serve:fn=>{handler=fn;}};
 globalThis.__photoClient=(_url,key)=>key==='public'?{auth:{getUser:async()=>({data:{user},error:null})}}:{rpc:async(name,args)=>{rpcCalls.push({name,args});return {data:name==='reserve_food_photo_request'?reservation:null,error:null};}};
 globalThis.fetch=async(url,init)=>{if(new URL(url).pathname==='/rest/v1/rpc/record_ai_usage_batch'){usageRows.push(JSON.parse(init.body));return new Response(null,{status:204});}assert.equal(String(url),'https://api.openai.com/v1/responses');providerCalls++;return Response.json({...envelope(),usage:{input_tokens:50,output_tokens:12,input_tokens_details:{cached_tokens:0,cache_write_tokens:0}}});};console.warn=()=>{};
 try{
  const source=await load('backend/supabase/functions/food-photo/index.ts',{"import { createClient } from 'npm:@supabase/supabase-js@2.117.3';":"const createClient = globalThis.__photoClient;"});await import(source);
  const invoke=(body=request(),authorization='Bearer synthetic')=>handler(new Request('https://synthetic.test/food-photo',{method:'POST',headers:{'Content-Type':'application/json',Authorization:authorization},body:JSON.stringify(body)}));
  assert.equal((await invoke(request(),'')).status,401);user={...user,is_anonymous:true};assert.equal((await invoke()).status,401);user={...user,is_anonymous:false};assert.equal(providerCalls,0);assert.equal(rpcCalls.length,0);
  assert.equal((await invoke({...request(),consent:false})).status,400);assert.equal(providerCalls,0);
  const success=await invoke();assert.equal(success.status,200);assert.equal(providerCalls,1);assert.equal(rpcCalls.at(-1).args.p_result_kind,'estimated');assert.deepEqual((await success.json()).result,estimate());
  assert.equal(usageRows.length,1);assert.equal(usageRows[0].p_user_id,user.id);assert.equal(usageRows[0].p_feature,'food_photo');assert.equal(usageRows[0].p_events[0].input_tokens,50);assert.equal(usageRows[0].p_events[0].estimated_cost_usd,null);assert.equal(usageRows[0].p_events[0].status,'provider_completed');
  reservation={created:false,status:'completed'};const duplicate=await invoke();assert.equal(duplicate.status,409);assert.equal((await duplicate.json()).error.code,'PHOTO_ALREADY_COMPLETED');assert.equal(providerCalls,1);assert.equal(usageRows.length,1);
  reservation={created:false,status:'processing'};assert.equal((await invoke()).status,409);assert.equal(providerCalls,1);
 }finally{globalThis.fetch=originalFetch;globalThis.Deno=originalDeno;globalThis.__photoClient=originalClient;console.warn=originalWarn;}
});

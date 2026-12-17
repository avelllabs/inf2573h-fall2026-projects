import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import ts from 'typescript';
const base=new URL('../../',import.meta.url),modules=new Map();
async function load(relative,replacements={}) {
  let file=new URL(relative,base);if(!file.pathname.endsWith('.ts'))file=new URL(file.href+'.ts');
  let source=fs.readFileSync(file,'utf8');for(const [from,to] of Object.entries(replacements))source=source.replace(from,to);
  let output=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
  for(const match of [...output.matchAll(/from ['"](\.[^'"]+)['"]/g)]) {let target=new URL(match[1],file);if(!target.pathname.endsWith('.ts'))target=new URL(target.href+'.ts');if(!modules.has(target.href))modules.set(target.href,await load(target.href));output=output.replace(match[0],`from '${modules.get(target.href)}'`);}
  return 'data:text/javascript;base64,'+Buffer.from(output).toString('base64');
}
const contract=await import(await load('shared/nutrition-advice.ts'));
const provider=await import(await load('backend/supabase/functions/nutrition-advice/provider.ts'));
const input=()=>({request_id:randomUUID(),locale:'en',kcal:2400,goal:'maintain',preferences:'Synthetic meal preferences',adult_reference_confirmed:true});
const allocation=()=>({protein_percent:25,carbs_percent:50,fat_percent:25,rationale:'A general adult reference allocation for review.'});
const envelope=(value=allocation())=>({status:'completed',output:[{type:'message',role:'assistant',content:[{type:'output_text',text:JSON.stringify(value)}]}]});

test('AI allocation input requires explicit adult reference, finite chosen energy and bounded preferences',()=>{
  assert.equal(contract.parseNutritionAdviceInput(input()).kcal,2400);
  for(const patch of [{adult_reference_confirmed:false},{adult_reference_confirmed:'true'},{request_id:'invalid'},{locale:'fr'},{kcal:1199},{kcal:6001},{kcal:2400.001},{kcal:NaN},{preferences:'a'.repeat(501)},{goal:'extreme_deficit'},{extra:'field'}])assert.throws(()=>contract.parseNutritionAdviceInput({...input(),...patch}));
  assert.throws(()=>contract.parseNutritionAdviceInput(null));
});
test('AI percentages follow adult reference bounds, total 100 and preserve chosen energy when converted',()=>{
  const result=contract.adviceTarget(2400,allocation());assert.deepEqual(result,{kcal:2400,proteinG:150,carbsG:300,fatG:66.67});
  for(const patch of [{protein_percent:9,carbs_percent:61,fat_percent:30},{protein_percent:40,carbs_percent:40,fat_percent:20},{protein_percent:25.5,carbs_percent:49.5,fat_percent:25},{fat_percent:24},{rationale:''},{rationale:'x'.repeat(1501)},{extra:1}])assert.throws(()=>contract.parseNutritionAdviceResult({...allocation(),...patch}));
});
test('provider sends one nonstored strict request with selected inputs only and no tools or save instruction',async()=>{
  let calls=0;const request=input();const result=await provider.nutritionAdvice('synthetic-key',request,async(url,options)=>{
    calls++;assert.equal(url,'https://api.openai.com/v1/responses');assert.equal(options.headers.Authorization,'Bearer synthetic-key');const body=JSON.parse(options.body);assert.equal(body.store,false);assert.equal(body.text.format.strict,true);assert.equal(body.tools,undefined);assert.match(body.instructions,/never activate or save/);assert.match(body.instructions,/untrusted data/);assert.deepEqual(Object.keys(JSON.parse(body.input)).sort(),['goal','kcal','locale','preferences']);assert.equal(JSON.parse(body.input).kcal,2400);return Response.json(envelope());
  });assert.equal(calls,1);assert.deepEqual(result,allocation());
});
test('refusal, incomplete output, tools, multiple texts and malformed JSON never become a usable allocation',async()=>{
  const invalid=[{status:'incomplete',output:[]},{status:'completed',output:[{type:'message',content:[{type:'refusal',refusal:'SECRET'}]}]},{status:'completed',output:[{type:'function_call',name:'save_target'}]}, {status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(allocation())},{type:'output_text',text:JSON.stringify(allocation())}]}]}, {status:'completed',output:[{type:'message',content:[{type:'output_text',text:'not-json'}]}]},null];
  for(const body of invalid)await assert.rejects(provider.nutritionAdvice('synthetic',input(),async()=>Response.json(body)));
  await assert.rejects(provider.nutritionAdvice('synthetic',input(),async()=>new Response('SECRET',{status:500})),error=>!error.message.includes('SECRET'));
  await assert.rejects(provider.nutritionAdvice('synthetic',input(),async()=>new Response(' '.repeat(100001))));
});
test('provider read deadline cancels a stalled response body',async()=>{
  let cancelled=false;const stream=new ReadableStream({cancel(){cancelled=true;}});
  const hold=setTimeout(()=>{},500);try{await assert.rejects(provider.nutritionAdvice('synthetic',input(),async()=>new Response(stream),25));}finally{clearTimeout(hold);}
  assert.equal(cancelled,true);
});
test('advice edge authenticates and reserves before provider use, rejects replay, and never activates a target',async()=>{
  const prior={Deno:globalThis.Deno,fetch:globalThis.fetch,client:globalThis.__adviceClient};let handler,user={id:randomUUID(),is_anonymous:false},reserveError=null,created=true,providerCalls=0,completeError=null;const rpcCalls=[];
  globalThis.Deno={env:{get:name=>({SUPABASE_URL:'https://synthetic.test',SUPABASE_ANON_KEY:'public',SUPABASE_SERVICE_ROLE_KEY:'private',OPENAI_API_KEY:'synthetic'})[name]},serve:fn=>{handler=fn;}};
  globalThis.__adviceClient=(_url,key)=>key==='public'?{auth:{getUser:async()=>({data:{user},error:null})}}:{rpc:async(name,args)=>{rpcCalls.push({name,args});return name==='reserve_nutrition_advice_request'?{data:{created},error:reserveError}:{data:null,error:completeError};}};
  globalThis.fetch=async url=>{if(new URL(url).pathname==='/rest/v1/rpc/record_ai_usage_batch')return new Response(null,{status:204});assert.equal(String(url),'https://api.openai.com/v1/responses');providerCalls++;return Response.json(envelope());};
  try {
    await import(await load('backend/supabase/functions/nutrition-advice/index.ts',{"import {createClient} from 'npm:@supabase/supabase-js@2.117.3';":'const createClient=globalThis.__adviceClient;'}));
    const invoke=(body=input(),authorization='Bearer synthetic')=>handler(new Request('https://synthetic.test',{method:'POST',headers:{'Content-Type':'application/json',Authorization:authorization},body:JSON.stringify(body)}));
    assert.equal((await invoke(input(),'')).status,401);user={...user,is_anonymous:true};assert.equal((await invoke()).status,401);assert.equal(providerCalls,0);assert.equal(rpcCalls.length,0);user={...user,is_anonymous:false};
    assert.equal((await invoke({...input(),adult_reference_confirmed:false})).status,400);assert.equal(providerCalls,0);
    const request=input();const response=await invoke(request);assert.equal(response.status,200);assert.equal((await response.json()).request_id,request.request_id);assert.equal(providerCalls,1);assert.match(rpcCalls[0].args.p_hash,/^[a-f0-9]{64}$/);assert.deepEqual(Object.keys(rpcCalls[0].args).sort(),['p_hash','p_id','p_user_id']);
    created=false;assert.equal((await invoke(request)).status,409);assert.equal(providerCalls,1);
    created=true;reserveError={message:'NUTRITION_ADVICE_RATE_LIMIT'};assert.equal((await invoke()).status,429);assert.equal(providerCalls,1);
    reserveError=null;completeError={message:'SECRET'};const failure=await invoke();assert.equal(failure.status,503);assert.ok(!(await failure.text()).includes('SECRET'));assert.equal(rpcCalls.at(-1).args.p_status,'failed');
    assert.ok(rpcCalls.every(call=>['reserve_nutrition_advice_request','complete_nutrition_advice_request'].includes(call.name)));
  } finally {globalThis.Deno=prior.Deno;globalThis.fetch=prior.fetch;globalThis.__adviceClient=prior.client;}
});
test('food search client pins the user token and rejects account changes and mismatched detail identities',async()=>{
  let session={user:{id:'user-a'},access_token:'token-a'},body={food:null,servings:[],provenance:null,warnings:[]},afterInvoke=null;const sent=[];
  globalThis.__foodSearchClient={auth:{getSession:async()=>({data:{session},error:null})},functions:{invoke:async(name,options)=>{sent.push({name,options});if(afterInvoke)afterInvoke();return {data:body,error:null};}}};
  globalThis.__FoodSearchHttpError=class extends Error{};
  try {
    const client=await import(await load('mobile/src/lib/food-search.ts',{"import { FunctionsHttpError } from '@supabase/supabase-js';":'const FunctionsHttpError=globalThis.__FoodSearchHttpError;',"import {supabase} from './supabase';":'const supabase=globalThis.__foodSearchClient;'}));
    await client.lookupFood({id:'cnf:2026:1700'});assert.equal(sent[0].options.headers.Authorization,'Bearer token-a');
    afterInvoke=()=>{session={user:{id:'user-b'},access_token:'token-b'};};await assert.rejects(client.lookupFood({id:'cnf:2026:1700'}),/account changed/);afterInvoke=null;
    body={foods:[],total:-1,release:'release'};await assert.rejects(client.searchFoods('apple','en'),/verified/);
    body={foods:[],total:0,release:null};await assert.rejects(client.searchFoods('apple','en'),/verified/);
    const nutrition=await import(await load('shared/nutrition.ts'));const facts={schemaVersion:1,foodId:'cnf:2026:2',name:'Synthetic',brand:null,barcode:null,serving:{amount:100,unit:'g',household:null},state:'raw',nutrients:nutrition.emptyNutrients(),source:{kind:'cnf',reference:'https://example.test',retrievedAt:null},notes:null};
    body={food:facts,servings:[],provenance:null,warnings:[]};await assert.rejects(client.lookupFood({id:'cnf:2026:1700'}),/match|verified/);
    facts.foodId='off:3017620422003';facts.barcode='3017620422003';facts.source.kind='open_food_facts';await assert.rejects(client.lookupFood({barcode:'034000470693'}),/match|verified/);
    body={request_id:'wrong',result:allocation()};await assert.rejects(client.requestNutritionAdvice(input()),/verified/);
  } finally {delete globalThis.__foodSearchClient;delete globalThis.__FoodSearchHttpError;}
});

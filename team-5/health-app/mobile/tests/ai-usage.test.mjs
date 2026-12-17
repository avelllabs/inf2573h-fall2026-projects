import test from 'node:test';
import assert from 'node:assert/strict';
import { moduleUrl, readMobile } from './helpers/workout-modules.mjs';
const {createAiUsage,withAiUsage,usageProjection,parseUsagePrices}=await import(moduleUrl(readMobile('../backend/supabase/functions/_shared/ai-usage.ts')));
const context={userId:'11111111-1111-4111-8111-111111111111',requestId:'22222222-2222-4222-8222-222222222222',feature:'coach',serverUrl:'https://synthetic.supabase.co',serviceKey:'synthetic-server-key'};
const good={status:'completed',model:'synthetic-model',usage:{input_tokens:100,output_tokens:20,input_tokens_details:{cached_tokens:40,cache_write_tokens:0}},output:[{text:'PRIVATE_HEALTH_REPLY'}]};
const options={method:'POST',body:JSON.stringify({model:'synthetic-model',input:'PRIVATE_HEALTH_PROMPT'}),headers:{Authorization:'Bearer PRIVATE_PROVIDER_KEY'}};
const endpoint='https://api.openai.com/v1/responses';
const prices=JSON.stringify({currency:'USD',version:'fixture-v1',models:{'synthetic-model':{input_per_million:2,cached_input_per_million:0.5,output_per_million:4}}});
const sink=()=>{const rows=[];return{rows,send:async(url,init)=>{assert.equal(new URL(url).pathname,'/rest/v1/rpc/record_ai_usage_batch');assert.equal(init.redirect,'error');rows.push(JSON.parse(init.body));return new Response(null,{status:204});}};};
test('metadata allowlist excludes prompt, reply, media, headers, provider IDs and all extra usage properties',async()=>{
 const saved=sink(),r=createAiUsage(context,async()=>new Response(JSON.stringify(good)),saved.send);
 const response=await r.fetch(endpoint,options);r.fetch.observeUsage(response,{...good,model:'PRIVATE_HEALTH_MODEL',id:'resp_private',usage:{...good.usage,secret:'PRIVATE_TOKEN'}});await r.flush();await r.flush();
 assert.equal(saved.rows.length,1);const payload=saved.rows[0],row=payload.p_events[0];
 assert.equal(row.input_tokens,100);assert.equal(row.output_tokens,20);assert.equal(row.cached_input_tokens,40);assert.equal(row.status,'provider_completed');
 assert.equal(row.estimated_cost_usd,null);assert.equal(row.cost_status,'price_missing');
 assert.equal(Object.keys(row).length,14);assert.doesNotMatch(JSON.stringify(payload),/PRIVATE_|resp_private|Authorization|input_tokens_details|output_text/);
});
test('each real HTTP attempt is distinct, including HTTP and network failures, never invented zero usage',async()=>{
 const saved=sink();let i=0;const r=createAiUsage(context,async()=>{if(++i===1)return new Response('PRIVATE_ERROR',{status:429});throw new Error('PRIVATE_NETWORK_ERROR');},saved.send);
 await r.fetch(endpoint,options);await assert.rejects(r.fetch(endpoint,options),/PRIVATE_NETWORK_ERROR/);await r.flush();
 const rows=saved.rows[0].p_events;assert.equal(rows.length,2);assert.notEqual(rows[0].attempt_id,rows[1].attempt_id);
 assert.equal(rows[0].status,'http_error');assert.equal(rows[0].http_status,429);assert.equal(rows[1].status,'network_error');
 assert(rows.every(v=>v.input_tokens===null&&v.estimated_cost_usd===null));assert.doesNotMatch(JSON.stringify(rows),/PRIVATE_/);
});
test('withdrawn consent prevents a fetch and creates no fake attempt',async()=>{
 const saved=sink();let sends=0;const denied=new Error('COACH_CONTEXT_CHANGED');
 const r=createAiUsage({...context,beforeSend:async()=>{throw denied;}},async()=>{sends++;return new Response();},saved.send);
 await assert.rejects(r.fetch(endpoint,options),error=>error===denied);await r.flush();assert.equal(sends,0);assert.equal(saved.rows.length,0);
});
test('known input includes cache hits only once; estimates require complete usage and exact versioned prices',async()=>{
 const saved=sink(),r=createAiUsage({...context,priceCatalog:prices},async()=>new Response(),saved.send);const response=await r.fetch(endpoint,options);r.fetch.observeUsage(response,good);await r.flush();
 const row=saved.rows[0].p_events[0];assert.equal(row.estimated_cost_usd,0.00022);assert.equal(row.price_version,'fixture-v1');assert.equal(row.cost_status,'estimated');
 assert.equal(parseUsagePrices('{"currency":"USD","models":{},"version":"v1","prompt":"bad"}'),null);
 assert.equal(parseUsagePrices(prices.replace('2,','-2,')),null);
});
test('missing cache detail, malformed counts, audio and cache-write billing are never free requests',async()=>{
 assert.equal(usageProjection({usage:{input_tokens:10,output_tokens:3}}).usage_status,'partial');
 assert.equal(usageProjection({usage:{input_tokens:1,output_tokens:3,input_tokens_details:{cached_tokens:2,cache_write_tokens:0}}}).input_tokens,null);
 for(const [feature,body] of [['coach',{...good,usage:{input_tokens:100,output_tokens:20}}],['chat_transcribe',{...good,text:'private audio text'}],['coach',{...good,usage:{...good.usage,input_tokens_details:{cached_tokens:40,cache_write_tokens:30}}}]]){
  const saved=sink(),r=createAiUsage({...context,feature,priceCatalog:prices},async()=>new Response(),saved.send);const response=await r.fetch(endpoint,options);r.fetch.observeUsage(response,body);await r.flush();assert.equal(saved.rows[0].p_events[0].estimated_cost_usd,null);
 }
});
test('original response is not cloned, read or tee buffered by accounting',async()=>{
 const saved=sink();let pulls=0;const source=new Response(new ReadableStream({pull(){pulls++;}}));const r=createAiUsage(context,async()=>source,saved.send);
 const response=await r.fetch(endpoint,options);assert.equal(response,source);assert.equal(response.bodyUsed,false);await r.flush();assert(pulls<=1);await response.body.cancel();assert.equal(saved.rows[0].p_events[0].status,'response_unreadable');
});
test('accounting failure never changes result or original error and uses an independent bounded write signal',async()=>{
 const old=console.warn;console.warn=()=>{};
 try{const persist=async(_url,init)=>{assert(init.signal);throw Error('sink unavailable');};
  assert.equal(await withAiUsage(context,async()=>new Response(),async fetcher=>{await fetcher(endpoint,options);return 'kept';},persist),'kept');
  const original=new Error('original failure');await assert.rejects(withAiUsage(context,async()=>new Response(),async fetcher=>{await fetcher(endpoint,options);throw original;},persist),error=>error===original);
 }finally{console.warn=old;}
});
test('metadata accepts only bounded model identifiers and cancellation is preserved',async()=>{
 const saved=sink(),controller=new AbortController();controller.abort();const reason=new DOMException('secret','AbortError');
 const r=createAiUsage(context,async()=>{throw reason;},saved.send);await assert.rejects(r.fetch(endpoint,{...options,signal:controller.signal,body:JSON.stringify({model:'private health text with spaces'})}),e=>e===reason);await r.flush();assert.equal(saved.rows[0].p_events[0].model,null);assert.equal(saved.rows[0].p_events[0].status,'aborted');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import ts from 'typescript';
const base=new URL('../../',import.meta.url),modules=new Map();
async function load(relative,replace={}){const file=new URL(relative,base);let text=fs.readFileSync(file,'utf8');for(const[from,to]of Object.entries(replace))text=text.replace(from,to);let compiled=ts.transpileModule(text,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;for(const match of [...compiled.matchAll(/from ['"](\.[^'"]+)['"]/g)]){const child=await loadUrl(new URL(match[1],file));compiled=compiled.replace(match[0],`from '${child}'`);}return 'data:text/javascript;base64,'+Buffer.from(compiled).toString('base64');}
async function loadUrl(file){if(modules.has(file.href))return modules.get(file.href);const url=await load(file.href.slice(base.href.length));modules.set(file.href,url);return url;}
const shared=await import(await loadUrl(new URL('shared/chat-media.ts',base)));
const contract=await import(await loadUrl(new URL('backend/supabase/functions/chat-media/contract.ts',base)));
const provider=await import(await loadUrl(new URL('backend/supabase/functions/chat-media/provider.ts',base)));
const jpeg=Buffer.from([255,216,255,224,0,2,255,217]).toString('base64');
const mp4=Buffer.from([0,0,0,20,...Buffer.from('ftypM4A '),0,0,0,0,...Buffer.from('isom')]).toString('base64');
const webm=Buffer.from([0x1a,0x45,0xdf,0xa3,0x87,0x42,0x82,0x84,...Buffer.from('webm')]).toString('base64');
const image=()=>({request_id:randomUUID(),action:'image',imageBase64:jpeg,mimeType:'image/jpeg',question:'What can be read on this label?',locale:'en'});
const audio=()=>({request_id:randomUUID(),action:'transcribe',audioBase64:mp4,mimeType:'audio/mp4',locale:'zh-CN'});
const envelope=(text='Synthetic reply')=>({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({text})}]}]});

test('media input validates exact fields, canonical bounded bytes and container signatures',()=>{
 assert.equal(shared.parseChatMediaRequest(audio()).action,'transcribe');assert.equal(shared.parseChatMediaRequest({...audio(),audioBase64:webm,mimeType:'audio/webm'}).mimeType,'audio/webm');assert.equal(shared.parseChatMediaRequest({...image(),question:'  question  '}).question,'question');
 for(const patch of [{audioBase64:'https://example.test/audio'},{audioBase64:'data:audio/mp4;base64,'+mp4},{audioBase64:jpeg},{audioBase64:mp4.slice(0,-2)+'B='},{mimeType:'audio/mp3'},{mimeType:'audio/webm;codecs=opus'},{audioBase64:'A'.repeat(Math.ceil(shared.MAX_CHAT_AUDIO_BYTES/3)*4+4)},{audioBase64:Buffer.from([0,0,0,99,...Buffer.from('ftypM4A '),0,0,0,0]).toString('base64')},{duration:1},{imageBase64:jpeg},{locale:'fr'},{request_id:'bad'}])assert.throws(()=>shared.parseChatMediaRequest({...audio(),...patch}),error=>error.code==='INVALID_CHAT_MEDIA_REQUEST');
 for(const patch of [{imageBase64:mp4},{imageBase64:jpeg.slice(0,-4)},{imageBase64:'A'.repeat(Math.ceil(shared.MAX_CHAT_IMAGE_BYTES/3)*4+4)},{question:''},{question:' '.repeat(5)},{question:'x'.repeat(2001)},{mimeType:'image/png'},{action:'fetch_url'},{extra:true}])assert.throws(()=>shared.parseChatMediaRequest({...image(),...patch}));
});
test('receipts are bounded, ID bound and do not accept hidden action fields',()=>{
 const id=randomUUID();assert.deepEqual(shared.parseChatMediaReceipt({request_id:id,text:' hello '},id),{request_id:id,text:'hello'});
 for(const value of [{request_id:id,text:''},{request_id:id,text:'x'.repeat(12001)},{request_id:id,text:'ok',plan:{}},{request_id:randomUUID(),text:'ok'},null])assert.throws(()=>shared.parseChatMediaReceipt(value,id));
});
test('stream bounds apply without Content-Length and abort cancels a stalled upload',async()=>{
 await assert.rejects(contract.readChatMediaJson(new Response(' '.repeat(12)),10),e=>e.code==='CHAT_MEDIA_TOO_LARGE');
 await assert.rejects(contract.readChatMediaJson(new Response('{}',{headers:{'Content-Length':'100'}}),10),e=>e.status===413);
 await assert.rejects(contract.readChatMediaJson(new Response(new Uint8Array([0xff,0xff]))),e=>e.code==='INVALID_CHAT_MEDIA_REQUEST');
 const abort=new AbortController();let cancelled=false;const stream=new ReadableStream({cancel(){cancelled=true;}});const promise=contract.readChatMediaJson(new Response(stream),100,abort.signal);abort.abort();await assert.rejects(promise,e=>e.code==='CHAT_MEDIA_TIMEOUT');assert.equal(cancelled,true);
 assert.deepEqual(await contract.readChatMediaJson(Response.json({ok:true})),{ok:true});
});
test('request identity includes action, media, question and locale but excludes random request ID',async()=>{
 const input=image(),hash=await contract.chatMediaHash(input);assert.match(hash,/^[0-9a-f]{64}$/);assert.equal(await contract.chatMediaHash({...input,request_id:randomUUID()}),hash);
 for(const patch of [{question:'Other question'},{locale:'zh-CN'},{imageBase64:jpeg+'A'}])assert.notEqual(await contract.chatMediaHash({...input,...patch}),hash);
 assert.notEqual(await contract.chatMediaHash(audio()),hash);
});
test('transcription sends original binary in documented multipart endpoint without transcript prompts or unsupported fields',async()=>{
 const result=await provider.processChatMedia('synthetic-key',audio(),async(url,options)=>{
  assert.equal(url,'https://api.openai.com/v1/audio/transcriptions');assert.equal(options.headers.Authorization,'Bearer synthetic-key');assert.equal(options.headers['Content-Type'],undefined);assert.equal(options.redirect,'error');assert.equal(options.body.get('model'),'gpt-transcribe');assert.deepEqual([...options.body.keys()].sort(),['file','model']);const file=options.body.get('file');assert.equal(file.type,'audio/mp4');assert.equal(file.name,'recording.m4a');assert.equal(Buffer.from(await file.arrayBuffer()).toString('base64'),mp4);return Response.json({text:'  今天散步了  ',languages:[{code:'zh'}]});
 });assert.equal(result,'今天散步了');
 await assert.rejects(provider.processChatMedia('synthetic',audio(),async()=>Response.json({text:'   '})),e=>e.code==='CHAT_MEDIA_NO_SPEECH');
});
test('image reply uses no tools, no storage, strict text-only schema and a bounded image',async()=>{
 const reply=await provider.processChatMedia('synthetic',image(),async(url,options)=>{
  assert.equal(url,'https://api.openai.com/v1/responses');const sent=JSON.parse(options.body);assert.equal(sent.model,'gpt-6-luna');assert.equal(sent.store,false);assert.equal(sent.tools,undefined);assert.equal(sent.text.format.strict,true);assert.deepEqual(sent.text.format.schema.required,['text']);assert.equal(sent.input[0].content[1].image_url,'data:image/jpeg;base64,'+jpeg);assert.match(sent.instructions,/untrusted data/);assert.match(sent.instructions,/allergen absence/);assert.match(sent.instructions,/cannot save/);assert.match(sent.instructions,/English only/);assert.match(sent.instructions,/homework, code, documents/);assert.doesNotMatch(sent.instructions,/requested locale/);return Response.json(envelope());
 });assert.equal(reply,'Synthetic reply');
});
test('provider failures, malformed or oversized responses and injected tool calls fail closed without upstream details',async()=>{
 for(const body of [{status:'incomplete',output:[]},{status:'completed',output:[{type:'function_call',name:'save_plan'}]},{status:'completed',output:[{type:'message',content:[{type:'refusal',refusal:'SECRET'}]}]},envelope('x'.repeat(6001)),{status:'completed',output:[{type:'message',content:[{type:'output_text',text:'{"text":"ok","save":true}'}]}]}])await assert.rejects(provider.processChatMedia('synthetic',image(),async()=>Response.json(body)),e=>!e.message.includes('SECRET'));
 for(const response of [()=>new Response('SECRET upstream',{status:500}),()=>new Response('not-json'),()=>new Response('x'.repeat(100001))])await assert.rejects(provider.processChatMedia('synthetic',image(),async()=>response()),e=>e.status>=500&&!e.message.includes('SECRET'));
 await assert.rejects(provider.processChatMedia('synthetic',audio(),async()=>new Response('SECRET',{status:429})),e=>e.code==='CHAT_MEDIA_PROVIDER_LIMIT');
 await assert.rejects(provider.processChatMedia('synthetic',audio(),async()=>{throw new Error('SECRET network');}),e=>e.code==='CHAT_MEDIA_UNAVAILABLE'&&!e.message.includes('SECRET'));
});
test('edge authenticates before quota/provider, pins actual user and action, and never persists media or results',async()=>{
 const original={fetch:globalThis.fetch,Deno:globalThis.Deno,client:globalThis.__chatMediaClient,warn:console.warn};let handler,user={id:randomUUID(),is_anonymous:false},reservation={created:true,status:'processing'},reserveError=null,completionError=null,providerCalls=0;const rpcCalls=[],authTokens=[];
 globalThis.Deno={env:{get:name=>({SUPABASE_URL:'https://synthetic.test',SUPABASE_ANON_KEY:'public',SUPABASE_SERVICE_ROLE_KEY:'private',OPENAI_API_KEY:'synthetic'})[name]},serve:fn=>{handler=fn;}};
 globalThis.__chatMediaClient=(_url,key)=>key==='public'?{auth:{getUser:async(token)=>{authTokens.push(token);return {data:{user},error:null};}}}:{rpc:async(name,args)=>{rpcCalls.push({name,args});return {data:name==='reserve_chat_media_request'?reservation:null,error:name==='reserve_chat_media_request'?reserveError:completionError};}};
 globalThis.fetch=async(url)=>{if(new URL(url).pathname==='/rest/v1/rpc/record_ai_usage_batch')return new Response(null,{status:204});assert.equal(new URL(url).origin,'https://api.openai.com');providerCalls++;return Response.json(String(url).includes('/audio/')?{text:'Review before sending'}:envelope());};console.warn=()=>{};
 try {
  await import(await load('backend/supabase/functions/chat-media/index.ts',{"import { createClient } from 'npm:@supabase/supabase-js@2.117.3';":"const createClient = globalThis.__chatMediaClient;"}));
  const invoke=(body=image(),token='Bearer verified-token',type='application/json')=>handler(new Request('https://synthetic.test/chat-media',{method:'POST',headers:{'Content-Type':type,Authorization:token},body:JSON.stringify(body)}));
  assert.equal((await handler(new Request('https://synthetic.test/chat-media',{method:'OPTIONS'}))).status,200);assert.equal((await handler(new Request('https://synthetic.test/chat-media'))).status,405);
  assert.equal((await invoke(image(),'')).status,401);user={...user,is_anonymous:true};assert.equal((await invoke()).status,401);user={...user,is_anonymous:false};assert.equal(providerCalls,0);assert.equal(rpcCalls.length,0);
  assert.equal((await invoke({...image(),user_id:randomUUID()})).status,400);assert.equal((await invoke(image(),'Bearer token','application/json-wrong')).status,415);assert.equal(rpcCalls.length,0);
  const input=audio(),success=await invoke(input);assert.equal(success.status,200);assert.deepEqual(await success.json(),{request_id:input.request_id,text:'Review before sending'});assert.equal(providerCalls,1);assert.equal(authTokens.at(-1),'verified-token');assert.deepEqual(Object.keys(rpcCalls[0].args).sort(),['p_action','p_hash','p_id','p_user_id']);assert.equal(rpcCalls[0].args.p_user_id,user.id);assert.equal(rpcCalls[0].args.p_action,'transcribe');assert.equal(rpcCalls.at(-1).args.p_status,'completed');assert.equal(success.headers.get('Cache-Control'),'no-store');
  for(const status of ['processing','completed','failed']){reservation={created:false,status};assert.equal((await invoke()).status,409);}assert.equal(providerCalls,1);
  reservation={created:true,status:'processing'};reserveError={message:'CHAT_MEDIA_RATE_LIMIT SECRET'};const limited=await invoke();assert.equal(limited.status,429);assert(!JSON.stringify(await limited.json()).includes('SECRET'));assert.equal(providerCalls,1);
  reserveError=null;completionError={message:'SECRET database'};const failed=await invoke();assert.equal(failed.status,503);assert.equal(rpcCalls.at(-1).args.p_status,'failed');assert(!JSON.stringify(await failed.json()).includes('SECRET'));
 } finally {globalThis.fetch=original.fetch;globalThis.Deno=original.Deno;globalThis.__chatMediaClient=original.client;console.warn=original.warn;}
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const base = new URL('../../', import.meta.url);
async function moduleUrl(relative, replacements = {}) {
  let file = new URL(relative, base); if (!/\.ts$/.test(file.pathname)) file = new URL(file.href + '.ts');
  let source = fs.readFileSync(file, 'utf8'); for (const [before, after] of Object.entries(replacements)) source = source.replace(before, after);
  let output = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
  for (const match of [...output.matchAll(/from ['"](\.[^'"]+)['"]/g)]) output = output.replace(match[0], `from '${await moduleUrl(new URL(match[1], file).href)}'`);
  return 'data:text/javascript;base64,' + Buffer.from(output).toString('base64');
}
const settings = await import(await moduleUrl('mobile/src/lib/chat-text-size.ts'));
const requestId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const audio = Buffer.from([0,0,0,16,102,116,121,112,77,52,65,32,0,0,0,0]).toString('base64');
const request = () => ({request_id:requestId,action:'transcribe',audioBase64:audio,mimeType:'audio/mp4',locale:'en'});
let account = 'account-a', sessionError = null, anonymous = false, calls = 0, sessions = 0, invokeResult = async () => ({ data: { request_id: requestId, text: 'Synthetic transcript' }, error: null });
class HttpError extends Error { constructor(body) { super('http'); this.context = {json:async()=>body}; } }
globalThis.__chatMediaHttpError = HttpError;
globalThis.__chatMediaClient = { auth: {getSession:async()=>{sessions++;return {data:{session:account?{user:{id:account,is_anonymous:anonymous},access_token:'synthetic-token'}:null},error:sessionError};}},functions:{invoke:async(name,options)=>{calls++;assert.equal(name,'chat-media');assert.equal(options.headers.Authorization,'Bearer synthetic-token');assert.equal(options.timeout,75000);return invokeResult(options);}} };
const client = await import(await moduleUrl('mobile/src/lib/chat-media.ts', {"import { FunctionsHttpError } from '@supabase/supabase-js';":'const FunctionsHttpError = globalThis.__chatMediaHttpError;',"import { supabase } from './supabase';":'const supabase = globalThis.__chatMediaClient;'}));
function reset(){account='account-a';sessionError=null;anonymous=false;calls=0;sessions=0;invokeResult=async()=>({data:{request_id:requestId,text:'Synthetic transcript'},error:null});}

test('chat text size ignores malformed/unknown values and preserves device accessibility scaling',()=>{
  assert.equal(settings.parseChatTextSize('large'),'large');
  for(const value of ['enormous',99,null,{},undefined])assert.equal(settings.parseChatTextSize(value),'default');
  assert.deepEqual(settings.chatTextPoints,{small:14,default:16,large:18,extraLarge:20});
});
test('text preferences isolate accounts and do not publish an unsuccessful save',async()=>{
  const values=new Map();let failed=false;const store=settings.createChatTextStore({getItem:async key=>values.get(key)??null,setItem:async(key,value)=>{if(failed)throw new Error('storage failure');values.set(key,value);}});
  await store.load('a');await store.load('b');await store.save('a','large');assert.equal(store.snapshot('a').size,'large');assert.equal(store.snapshot('b').size,'default');
  failed=true;await assert.rejects(store.save('a','small'));assert.equal(store.snapshot('a').size,'large');assert.equal(store.snapshot('a').error,'save');
  failed=false;await store.save('a','extraLarge');assert.equal(store.snapshot('a').size,'extraLarge');assert.equal(store.snapshot('a').error,null);
  const restored=settings.createChatTextStore({getItem:async key=>values.get(key)??null,setItem:async()=>{}});await restored.load('a');assert.equal(restored.snapshot('a').size,'extraLarge');
});
test('late settings load cannot replace a newer save and queued saves remain ordered',async()=>{
  let resolveRead;const writes=[];const store=settings.createChatTextStore({getItem:()=>new Promise(resolve=>{resolveRead=resolve;}),setItem:async(_key,value)=>{writes.push(JSON.parse(value).size);}});
  const loading=store.load('a');const first=store.save('a','large'),second=store.save('a','small');await Promise.all([first,second]);resolveRead(JSON.stringify({version:1,size:'extraLarge'}));await loading;
  assert.deepEqual(writes,['large','small']);assert.equal(store.snapshot('a').size,'small');assert.equal(store.snapshot('a').ready,true);
});
test('media sends one pinned-account request and returns a matched receipt',async()=>{
  reset();const signal=new AbortController().signal;invokeResult=async options=>{assert.equal(options.signal,signal);assert.deepEqual(options.body,request());return {data:{request_id:requestId,text:'  Synthetic transcript  '},error:null};};
  assert.deepEqual(await client.sendChatMedia(request(),signal),{request_id:requestId,text:'Synthetic transcript'});assert.equal(calls,1);assert.equal(sessions,2);
});
test('cancelled, anonymous, signed-out and switched-account media cannot surface a reply',async()=>{
  reset();const abort=new AbortController();abort.abort();await assert.rejects(client.sendChatMedia(request(),abort.signal),error=>error.code==='CANCELLED');assert.equal(calls,0);
  reset();account=null;await assert.rejects(client.sendChatMedia(request(),new AbortController().signal),error=>error.code==='SIGN_IN_REQUIRED');assert.equal(calls,0);
  reset();anonymous=true;await assert.rejects(client.sendChatMedia(request(),new AbortController().signal),error=>error.code==='SIGN_IN_REQUIRED');assert.equal(calls,0);
  reset();invokeResult=async()=>{account='account-b';return {data:{request_id:requestId,text:'Old account reply'},error:null};};await assert.rejects(client.sendChatMedia(request(),new AbortController().signal),error=>error.code==='ACCOUNT_CHANGED');assert.equal(calls,1);
  reset();const pending=new AbortController();invokeResult=async()=>{pending.abort();return {data:{request_id:requestId,text:'Cancelled reply'},error:null};};await assert.rejects(client.sendChatMedia(request(),pending.signal),error=>error.code==='CANCELLED');
});
test('malformed replies and uncertain uploads fail without automatic provider retries',async()=>{
  reset();invokeResult=async()=>({data:{request_id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',text:'Wrong request'},error:null});await assert.rejects(client.sendChatMedia(request(),new AbortController().signal),error=>error.code==='INVALID_MEDIA_RESULT');assert.equal(calls,1);
  reset();invokeResult=async()=>({data:null,error:new HttpError({error:{code:'CHAT_MEDIA_RATE_LIMIT',message:'SECRET'}})});await assert.rejects(client.sendChatMedia(request(),new AbortController().signal),error=>error.code==='CHAT_MEDIA_RATE_LIMIT'&&!error.message.includes('SECRET'));assert.equal(calls,1);
  reset();invokeResult=async()=>({data:null,error:new Error('SECRET provider detail')});await assert.rejects(client.sendChatMedia(request(),new AbortController().signal),error=>error.code==='CONNECTION_UNKNOWN'&&!error.message.includes('SECRET'));assert.equal(calls,1);
});
test('web codec suffixes normalize without pretending unsupported formats are MP4',()=>{
  assert.equal(client.normalizeRecordingMime('audio/webm;codecs=opus'),'audio/webm');assert.equal(client.normalizeRecordingMime('audio/mp4;codecs=mp4a.40.2'),'audio/mp4');assert.equal(client.normalizeRecordingMime('audio/x-m4a'),'audio/mp4');
  for(const mime of ['video/mp4','audio/wav','application/octet-stream',''])assert.throws(()=>client.normalizeRecordingMime(mime));
});
test('device speech strips visual markup/code and stays bounded while full chat is retained separately',()=>{
  assert.equal(client.speechText('# Plan\n- **Walk** for 10 minutes.\n```js\nsecret()\n```\n[Details](https://example.test)'),'Plan Walk for 10 minutes. Details');
  assert.equal(client.speechText('x'.repeat(5000)).length,3000);assert.equal(client.speechText('x'.repeat(5000),500).length,500);
});

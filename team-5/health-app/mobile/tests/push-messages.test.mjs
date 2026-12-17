import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const module = { exports: {} };
const source = fs.readFileSync(new URL('../../backend/supabase/functions/push-nudges/messages.ts', import.meta.url), 'utf8');
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { module, exports: module.exports, TextDecoder, Uint8Array });
const m = module.exports;
const plain = value => JSON.parse(JSON.stringify(value));
const candidate = (kind, tokens = ['ExponentPushToken[TESTaaaaaaaa]']) => ({ user_id: '00000000-0000-4000-8000-000000000001', kind, local_date: '2026-10-25', tokens });

test('push copy is fixed English, stable for a person and day, and free of health details', () => {
  for (const kind of ['weekly_recap', 'comeback']) {
    const first = m.messagesFor(candidate(kind)), again = m.messagesFor(candidate(kind));
    assert.deepEqual(plain(first), plain(again));
    for (const message of first) {
      assert.match(message.title + message.body, /^[\x20-\x7E]+$/);
      assert.doesNotMatch(message.title + message.body, /kcal|calorie|weight|kg|lb|BMI|sleep|protein|workout:|squat/i);
      assert.equal(message.channelId, 'reminders');
      assert.deepEqual(plain(message.data), { kind, url: '/today', account: candidate(kind).user_id });
      assert.equal(message.ttl, 7200);
      assert.equal(message.collapseId, `forme-${candidate(kind).user_id}`);
      assert.equal(message.tag, message.collapseId);
    }
  }
  assert.equal(m.messagesFor(candidate('comeback', ['a', 'b', 'c'])).length, 3);
});

test('candidates are validated, batches stay within Expo limits, and gone tokens are found', () => {
  assert.equal(m.isCandidate(candidate('comeback')), true);
  assert.equal(m.isCandidate({ ...candidate('comeback'), kind: 'promo' }), false);
  assert.equal(m.isCandidate({ ...candidate('comeback'), tokens: [1] }), false);
  assert.equal(m.isCandidate(null), false);
  for(const patch of [{user_id:'not-a-user'},{local_date:'2026-02-30'},{tokens:['not-a-token']},{tokens:Array(11).fill('ExponentPushToken[TESTaaaaaaaa]')}])assert.equal(m.isCandidate({...candidate('comeback'),...patch}),false);
  assert.throws(()=>m.chunks([1],0));
  assert.deepEqual(plain(m.chunks(Array.from({ length: 250 }, (_, i) => i)).map(c => c.length)), [100, 100, 50]);
  const messages = m.messagesFor(candidate('weekly_recap', ['t1', 't2', 't3']));
  const tickets = [{ status: 'ok' }, { status: 'error', details: { error: 'DeviceNotRegistered' } }, { status: 'error', details: { error: 'MessageRateExceeded' } }];
  assert.deepEqual(plain(m.unregisteredTokens(messages, tickets)), ['t2']);
});

test('Expo responses require one valid ticket per message; body reads stay bounded and cancel on timeout', async () => {
  assert.equal(m.parseTickets({data:[{status:'ok',id:'synthetic-ticket'}]},1).length,1);
  for(const value of [{data:[]},{data:[{status:'ok'}]},{data:[{status:'unknown'}]},null])assert.throws(()=>m.parseTickets(value,1));
  let cancelled=false;
  const controller=new AbortController();const stream=new ReadableStream({cancel(){cancelled=true;}});
  const reading=m.readExpoJson(new Response(stream),controller.signal);controller.abort();await assert.rejects(reading);assert.equal(cancelled,true);
  await assert.rejects(m.readExpoJson(new Response(' '.repeat(100001)),new AbortController().signal));
});

test('push handler uses freshly claimed tokens, reports only Expo acceptance and safely handles failed dependencies', async () => {
  let handler, calls=[], sent=[], failRpc=false;
  const old=candidate('weekly_recap'), fresh={...old,tokens:['ExponentPushToken[TESTbbbbbbbb]'],registrations:{'ExponentPushToken[TESTbbbbbbbb]':'00000000-0000-4000-8000-000000000002'}};
  const admin={rpc:async(name,args)=>{
    calls.push({name,args});if(failRpc)throw new Error('PRIVATE detail');
    return {error:null,data:name==='check_push_cron_secret'?true:name==='pending_push_receipts'?[]:name==='record_push_tickets'?args.p_tickets.length:name==='push_nudge_candidates'?[old]:name==='claim_push_delivery'?fresh:null};
  }};
  const target={exports:{}};const file=fs.readFileSync(new URL('../../backend/supabase/functions/push-nudges/index.ts',import.meta.url),'utf8');
  vm.runInNewContext(ts.transpileModule(file,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{
    module:target,exports:target.exports,Response,AbortSignal,Date,URL,
    Deno:{env:{get:name=>({SUPABASE_URL:'https://synthetic.test',SUPABASE_SERVICE_ROLE_KEY:'synthetic'})[name]},serve:fn=>{handler=fn;}},
    require:name=>name==='./messages.ts'?m:{createClient:()=>admin},
    fetch:async(_url,options)=>{sent=JSON.parse(options.body);assert.equal(options.redirect,'error');return Response.json({data:sent.map(()=>({status:'ok',id:'synthetic-ticket'}))});},
  });
  const request=secret=>new Request('https://synthetic.test/push',{method:'POST',headers:secret?{'x-cron-secret':secret}:{}});
  assert.equal((await handler(request())).status,401);assert.equal(calls.length,0);
  const response=await handler(request('a'.repeat(64)));const body=await response.json();
  assert.equal(response.status,200);assert.equal(sent[0].to,fresh.tokens[0]);assert.equal(body.accepted_by_expo,1);assert.equal(body.delivery_verified,false);assert.equal(body.sent,undefined);
  assert.equal(body.tickets_recorded,1);
  assert.deepEqual(plain(calls.find(call=>call.name==='record_push_tickets').args.p_tickets[0]),{ticket_id:'synthetic-ticket',token:fresh.tokens[0],user_id:fresh.user_id,local_date:fresh.local_date,registration_id:fresh.registrations[fresh.tokens[0]]});
  failRpc=true;const failure=await handler(request('a'.repeat(64)));assert.equal(failure.status,503);assert(!JSON.stringify(await failure.json()).includes('PRIVATE'));
});

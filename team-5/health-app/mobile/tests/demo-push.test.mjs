import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createHash, webcrypto } from 'node:crypto';
import ts from 'typescript';
import { PGlite } from '@electric-sql/pglite';

const source = name => fs.readFileSync(new URL(`../../backend/supabase/functions/${name}`, import.meta.url), 'utf8');
const compile = text => ts.transpileModule(text, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
function module(name) { const exports = {}; vm.runInNewContext(compile(source(name)), { exports, TextDecoder, Uint8Array }); return exports; }
const contract = module('demo-push/contract.ts'), messages = module('push-nudges/messages.ts');
const control = '00000000-0000-4000-8000-000000000001', id = '00000000-0000-4000-8000-000000000002';
const owner = '00000000-0000-4000-8000-000000000003', registration = '00000000-0000-4000-8000-000000000004';
const token = 'ExponentPushToken[syntheticDemoDevice]', secret = 'A'.repeat(43);
const request = { control_id: control, request_id: id, action: 'send' };
function worker({ claim = {}, error = null, result = { data: [{ status: 'ok', id: 'ticket-demo' }] }, providerThrows = false, completionError = false } = {}) {
  let handler; const calls = [], sends = [];
  const admin = { rpc: async (name, args) => {
    calls.push({ name, args });
    if (name === 'demo_push_request') return { error, data: { ...request, send: true, poll: false, status: 'sending', error_code: null,
      user_id: owner, registration_id: registration, token, expires_at: new Date(Date.now() + 3600000).toISOString(), ...claim } };
    return { error: completionError ? { message: 'sensitive details' } : null, data: { control_id: control, request_id: id, status: args.p_status, error_code: args.p_error_code } };
  } };
  vm.runInNewContext(compile(source('demo-push/index.ts')), { exports: {}, Response, Request, AbortSignal, Date, Uint8Array, TextEncoder, crypto: webcrypto,
    require: name => name === './contract.ts' ? contract : name === '../push-nudges/messages.ts' ? messages : { createClient: () => admin },
    Deno: { env: { get: name => ({ SUPABASE_URL: 'https://synthetic.test', SUPABASE_SERVICE_ROLE_KEY: 'server-only' })[name] }, serve: fn => { handler = fn; } },
    fetch: async (url, options) => { sends.push({ url, options }); if (providerThrows) throw Error('secret provider body'); return Response.json(result); },
  });
  return { calls, sends, run: async (body = request, auth = `Bearer ${secret}`) => {
    const response = await handler(new Request('https://synthetic.test/demo-push', { method: 'POST', headers: { Authorization: auth, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }));
    return { status: response.status, body: await response.json() };
  } };
}

test('demo capability and strict 1KB request reject arbitrary recipients, copy, tokens and malformed authorization', async () => {
  const w = worker();
  for (const auth of ['', 'Bearer user-jwt', `Bearer ${secret}extra`]) assert.equal((await w.run(request, auth)).status, 401);
  for (const extra of [{ user_id: owner }, { token }, { title: 'custom' }, { action: 'anything' }]) assert.equal((await w.run({ ...request, ...extra })).status, 400);
  assert.equal((await w.run('x'.repeat(1025))).status, 400);
  assert.equal(w.calls.length, 0); assert.equal(w.sends.length, 0);
  const forbidden = worker({ error: { message: 'DEMO_UNAUTHORIZED' } }); assert.equal((await forbidden.run()).status, 401); assert.equal(forbidden.sends.length, 0);
});
test('demo sends only fixed private copy to the exact claimed device and persists the ticket independently', async () => {
  const w = worker(), response = await w.run();
  assert.deepEqual(response.body, { control_id: control, request_id: id, status: 'accepted' });
  assert.equal(w.calls[0].args.p_secret_hash, createHash('sha256').update(secret).digest('hex'));
  assert.equal(w.calls[1].args.p_ticket_id, 'ticket-demo');
  const payload = JSON.parse(w.sends[0].options.body);
  assert.equal(payload.length, 1); assert.equal(payload[0].to, token); assert.equal(payload[0].ttl, 60);
  assert.equal(payload[0].title, 'Ready when you are');
  assert.equal(payload[0].body, "Rest is part of progress. Feel up to five minutes of gentle movement today? Let's take it one small step at a time.");
  assert.equal(payload[0].data.account, owner); assert.equal(w.sends[0].options.redirect, 'error');
  assert(!JSON.stringify(response).includes(token)); assert(!JSON.stringify(response).includes('ticket-demo'));
});
test('replayed and unknown sends never call Expo again; safe errors preserve uncertainty', async () => {
  for (const status of ['sending', 'accepted', 'unknown', 'provider_delivered']) {
    const w = worker({ claim: { send: false, status } }); assert.equal((await w.run()).body.status, status); assert.equal(w.sends.length, 0);
  }
  for (const [code, status] of [['DEMO_RATE_LIMIT', 429], ['DEMO_UNAVAILABLE', 409], ['DEMO_REQUEST_NOT_FOUND', 404]]) {
    const w = worker({ error: { message: code } }); assert.equal((await w.run()).status, status); assert.equal(w.sends.length, 0);
  }
  for (const options of [{ providerThrows: true }, { completionError: true }, { result: { data: [] } }]) {
    const w = worker(options), result = await w.run(); assert.equal(result.status, 503); assert.equal(w.sends.length, 1);
    assert.equal(w.calls.at(-1).args.p_status, 'unknown'); assert(!JSON.stringify(result).includes('secret'));
  }
});
test('status polls only one persisted Expo receipt and distinguishes missing, handoff and failure', async () => {
  for (const [data, expected, code] of [[{}, 'pending', null], [{ 'ticket-demo': { status: 'ok' } }, 'provider_delivered', null],
    [{ 'ticket-demo': { status: 'error', details: { error: 'DeviceNotRegistered' }, message: 'sensitive' } }, 'failed', 'DeviceNotRegistered']]) {
    const w = worker({ claim: { send: false, poll: true, status: 'accepted', ticket_id: 'ticket-demo' }, result: { data } });
    const result = await w.run({ ...request, action: 'status' });
    assert.equal(result.body.status, expected); assert.equal(result.body.error_code ?? null, code);
    assert.equal(w.sends[0].url, 'https://exp.host/--/api/v2/push/getReceipts');
    assert.deepEqual(JSON.parse(w.sends[0].options.body), { ids: ['ticket-demo'] });
    assert.equal(w.calls.at(-1).args.p_stage, 'receipt'); assert(!JSON.stringify(result).includes('sensitive'));
  }
  const unrelated = worker({ claim: { send: false, poll: true, status: 'accepted', ticket_id: 'ticket-demo' }, result: { data: { 'wrong-ticket': { status: 'ok' } } } });
  assert.equal((await unrelated.run({ ...request, action: 'status' })).status, 503);
  assert.equal(unrelated.calls.length, 1);
});
test('malformed, expired and mismatched claims cannot authorize a provider send or false success', async () => {
  for (const claim of [{ control_id: owner }, { request_id: owner }, { token: 'bad' }, { user_id: 'bad' }, { expires_at: '2000-01-01' }, { send: true, poll: true }]) {
    const w = worker({ claim }); assert.equal((await w.run()).status, 503); assert.equal(w.sends.length, 0);
  }
});
test('stream deadline cancels unfinished demo request bodies', async () => {
  const abort = new AbortController(); let cancelled = false;
  const req = new Request('https://synthetic.test', { method: 'POST', headers: { 'Content-Type': 'application/json' }, duplex: 'half',
    body: new ReadableStream({ cancel() { cancelled = true; } }) });
  const pending = contract.readRequest(req, abort.signal); abort.abort(); await assert.rejects(pending); assert(cancelled);
});

test('demo SQL enforces capability scope, role boundaries, consent, replay, quotas, receipt transitions and owner cascades', async () => {
  const db = new PGlite();
  try {
    await db.exec("create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key,is_anonymous boolean default false);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated,anon,service_role;grant execute on function auth.uid() to authenticated,anon,service_role;");
    const folder = new URL('../../backend/supabase/migrations/', import.meta.url);
    for (const file of fs.readdirSync(folder).filter(f => f.endsWith('.sql')).sort()) await db.exec(fs.readFileSync(new URL(file, folder), 'utf8'));
    let result;
    try { result = await db.exec(fs.readFileSync(new URL('./fixtures/demo-push-smoke.sql', import.meta.url), 'utf8')); }
    catch (error) { error.message += `\n${error.where ?? ''}`; throw error; }
    assert.equal(result.flatMap(r => r.rows ?? []).at(-1).demo_push_smoke, 'PASS: capability, roles, replay, quotas, generations, receipts, cascades; rollback');
    assert.equal((await db.query('select count(*)::int as n from private.demo_push_controls')).rows[0].n, 0);
  } finally { await db.close(); }
});

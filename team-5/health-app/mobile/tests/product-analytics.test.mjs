import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import vm from 'node:vm';

function load(path, dependencies = {}) {
  const module = { exports: {} }, source = fs.readFileSync(new URL(path, import.meta.url), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInNewContext(code, { module, exports: module.exports, require: name => { assert(name in dependencies, name); return dependencies[name]; }, AbortSignal, Date, TextEncoder, TextDecoder, Uint8Array, fetch, console });
  return module.exports;
}
const contract = load('../../shared/product-analytics.ts');
const transport = load('../../backend/supabase/functions/product-analytics/transport.ts', { '../../../../shared/product-analytics.ts': contract });
const config = { token: 'synthetic-project-token', host: 'https://us.i.posthog.com', environment: 'test', release: 'synthetic-1' };
const row = { event_id: '10000000-0000-4000-8000-000000000001', subject_id: '20000000-0000-4000-8000-000000000002', event_name: 'form_workout_feedback_saved', created_at: '2026-11-25T12:00:00Z' };
test('request stream enforces byte cap without trusting Content-Length and honors abort', async () => {
  assert.equal(JSON.stringify(await transport.readAnalyticsBody(new Request('https://example.test', { method: 'POST', body: '{}' }), AbortSignal.timeout(2000))), '{}');
  await assert.rejects(transport.readAnalyticsBody(new Request('https://example.test', { method: 'POST', body: ' '.repeat(513) }), AbortSignal.timeout(2000)), /INVALID_ANALYTICS/);
  const controller = new AbortController();
  const stream = new ReadableStream({ start() {} });
  const pending = transport.readAnalyticsBody(new Request('https://example.test', { method: 'POST', body: stream, duplex: 'half' }), controller.signal);
  controller.abort(); await assert.rejects(pending, /abort/i);
});
test('request accepts only an empty flush or one generic client action; rejects private extras', () => {
  assert(contract.validAnalyticsRequest({}));
  assert(contract.validAnalyticsRequest({ event: 'form_workout_load_adjustment_confirmed', eventId: row.event_id }));
  for (const value of [null, [], { event: row.event_name, eventId: row.event_id }, { event: 'form_workout_saved', eventId: row.event_id }, { event: 'form_workout_load_adjustment_confirmed', eventId: row.event_id, weightKg: 5 }, { properties: { pain: true } }, { event: 'form_workout_load_adjustment_confirmed', eventId: 'session-health-id' }]) assert.equal(contract.validAnalyticsRequest(value), false);
});
test('server wire is exactly an allowlist with opaque identity, no default health/IP/person properties', async () => {
  const calls = [];
  assert(await transport.captureAnalytics(row, config, async (url, init) => { calls.push({ url, init }); return new Response('{}', { status: 200 }); }));
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://us.i.posthog.com/i/v0/e/');
  assert.deepEqual(JSON.parse(calls[0].init.body), { api_key: config.token, event: row.event_name, uuid: row.event_id, distinct_id: row.subject_id, timestamp: '2026-11-25T12:00:00.000Z', properties: { $process_person_profile: false, $geoip_disable: true, $ip: null, environment: 'test', release: 'synthetic-1', schema_version: 1 } });
  assert.deepEqual(JSON.parse(JSON.stringify(calls[0].init.headers)), { 'Content-Type': 'application/json' });
  assert.equal(calls[0].init.redirect, 'error');
  for (const property of ['user_id', 'session_id', 'weightKg', 'feedback', 'exerciseId', 'bodyMassKg', 'prompt', 'email']) {
    assert.equal(await transport.captureAnalytics({ ...row, [property]: 'synthetic-private-value' }, config, async () => { throw Error('Must not send invalid row'); }), false);
  }
});
test('transport retries keep the same opaque event UUID and failures do not throw', async () => {
  const bodies = [];
  const send = async (_, init) => { bodies.push(init.body); return new Response('{}', { status: bodies.length === 1 ? 503 : 200 }); };
  assert.equal(await transport.captureAnalytics(row, config, send), false);
  assert.equal(await transport.captureAnalytics(row, config, send), true);
  assert.equal(bodies[0], bodies[1]);
  assert.equal(await transport.captureAnalytics(row, config, async () => { throw Error('Offline'); }), false);
});
test('missing, invalid or unknown-destination config disables export without boot errors', () => {
  const env = { POSTHOG_PROJECT_TOKEN: 'synthetic', POSTHOG_HOST: config.host, POSTHOG_ENVIRONMENT: 'test', POSTHOG_RELEASE: 'unit-test' };
  assert(transport.analyticsConfiguration(key => env[key]));
  for (const key of Object.keys(env)) assert.equal(transport.analyticsConfiguration(name => name === key ? '' : env[name]), null);
  assert.equal(transport.analyticsConfiguration(name => name === 'POSTHOG_HOST' ? 'http://127.0.0.1' : env[name]), null);
  assert.equal(transport.analyticsConfiguration(name => name === 'POSTHOG_RELEASE' ? 'private health text' : env[name]), null);
});

function mobile({ enabled = false, failure = false, version = 2 } = {}) {
  let current = row.subject_id, retired = false, beforeReply = null;
  const calls = [], headers = [];
  const db = { auth: { getSession: async () => ({ data: { session: current ? { user: { id: current, is_anonymous: false }, access_token: 'synthetic-' + current } : null } }) },
    rpc(name, args) { return { async setHeader(k, token) { headers.push(token); calls.push({ name, args }); if (failure) return { error: {} }; if (beforeReply) beforeReply(); return { data: { enabled: name === 'set_product_analytics_consent_v2' ? args.p_enabled : enabled, version } }; } }; },
    functions: { invoke: async (name, args) => { calls.push({ name, args }); if (failure) throw Error('Offline'); return { data: { accepted: true } }; } } };
  const api = load('../src/lib/product-analytics.ts', { 'expo-crypto': { randomUUID: () => row.event_id }, './supabase': { supabase: db, isAccountSessionRetired: () => retired }, '../../../shared/product-analytics': contract });
  return { api, calls, headers, switch: id => { current = id; }, retire: () => { retired = true; }, beforeReply: fn => { beforeReply = fn; } };
}
test('off or unknown consent never invokes the analytics function', async () => {
  for (const options of [{ enabled: false }, { enabled: true, failure: true }, { enabled: true, version: 1 }]) {
    const app = mobile(options);
    await app.api.recordAnalyticsEvent('form_workout_load_adjustment_confirmed', row.subject_id);
    await app.api.flushAnalytics(row.subject_id);
    assert(!app.calls.some(c => c.name === 'product-analytics'));
  }
});
test('opted-in actions send only fixed name and independent event ID under pinned original account', async () => {
  const app = mobile({ enabled: true });
  await app.api.recordAnalyticsEvent('form_workout_load_adjustment_confirmed', row.subject_id);
  const call = app.calls.find(c => c.name === 'product-analytics');
  assert.deepEqual(JSON.parse(JSON.stringify(call.args.body)), { event: 'form_workout_load_adjustment_confirmed', eventId: row.event_id });
  assert.equal(call.args.headers.Authorization, 'Bearer synthetic-' + row.subject_id);
  assert(!JSON.stringify(call.args.body).includes(row.subject_id));
});
test('account change and retirement suppress in-flight collection', async () => {
  const app = mobile({ enabled: true });
  app.beforeReply(() => app.switch('30000000-0000-4000-8000-000000000003'));
  await app.api.recordAnalyticsEvent('form_workout_load_adjustment_confirmed', row.subject_id);
  assert(!app.calls.some(c => c.name === 'product-analytics'));
  app.retire(); await app.api.flushAnalytics();
  assert(!app.calls.some(c => c.name === 'product-analytics'));
});
test('consent save is explicit and a mismatch/failure is surfaced, not shown as saved', async () => {
  const app = mobile(); await app.api.setAnalyticsConsent(true, row.subject_id);
  assert(app.calls.some(c => c.name === 'set_product_analytics_consent_v2' && c.args.p_enabled === true));
  const failed = mobile({ failure: true }); await assert.rejects(failed.api.setAnalyticsConsent(true, row.subject_id), /could not be saved/);
});

function edge({ configured = true, anonymous = false, authorized = true } = {}) {
  let handler; const rpcCalls = [], network = [];
  const env = { SUPABASE_URL: 'https://synthetic.supabase.co', SUPABASE_ANON_KEY: 'synthetic-public', SUPABASE_SERVICE_ROLE_KEY: 'synthetic-server', POSTHOG_ENVIRONMENT: 'production',
    ...(configured ? { POSTHOG_PROJECT_TOKEN: config.token, POSTHOG_HOST: config.host, POSTHOG_RELEASE: config.release } : {}) };
  const createClient = (_, key, options) => ({ auth: { getUser: async token => ({ data: { user: token === 'synthetic-owner' ? { id: row.subject_id, is_anonymous: anonymous } : null } }) },
    rpc: async (name, args) => {
      rpcCalls.push({ name, args, key, options });
      return { data: authorized };
    } });
  const code = ts.transpileModule(fs.readFileSync(new URL('../../backend/supabase/functions/product-analytics/index.ts', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const deps = { 'npm:@supabase/supabase-js@2.117.3': { createClient }, '../../../../shared/product-analytics.ts': contract, './transport.ts': transport };
  vm.runInNewContext(code, { exports: {}, require: name => { assert(name in deps, name); return deps[name]; }, Deno: { env: { get: name => env[name] }, serve: fn => { handler = fn; } }, AbortSignal, Response, TextEncoder, console,
    fetch: async (url, init) => { network.push({ url, init }); return new Response('{}', { status: 200 }); } });
  return { rpcCalls, network, request: (body = {}, token = 'synthetic-owner') => handler(new Request('https://synthetic.supabase.co/functions/v1/product-analytics', { method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: JSON.stringify(body) })) };
}
test('edge rejects invalid/anonymous callers and any extra health data before enqueue or capture', async () => {
  const app = edge();
  assert.equal((await app.request({}, 'invalid')).status, 401);
  assert.equal((await app.request({ weightKg: 5 })).status, 400);
  assert.equal(app.rpcCalls.length, 0); assert.equal(app.network.length, 0);
  const anonymous = edge({ anonymous: true }); assert.equal((await anonymous.request()).status, 401); assert.equal(anonymous.network.length, 0);
});
test('edge records only authenticated private metadata and never exports even with legacy PostHog credentials', async () => {
  const app = edge(); assert.equal((await app.request()).status, 200);
  assert.equal(app.network.length, 0);assert.equal(app.rpcCalls.length, 0);
  const event={ event:'form_app_opened', eventId:row.event_id };
  assert.deepEqual(await (await app.request(event)).json(),{accepted:true});
  assert.deepEqual(app.rpcCalls.map(c=>c.name),['record_product_analytics_v2']);
  const recorded=app.rpcCalls[0];assert.equal(recorded.key,'synthetic-public');
  assert.deepEqual(JSON.parse(JSON.stringify(recorded.args)),{p_event_id:row.event_id,p_event_name:'form_app_opened'});
  assert.equal(recorded.options.global.headers.Authorization,'Bearer synthetic-owner');assert.equal(app.network.length,0);
  const revoked=edge({authorized:false});assert.deepEqual(await (await revoked.request(event)).json(),{accepted:false});assert.equal(revoked.network.length,0);
  const disabled=edge({configured:false});assert.deepEqual(await (await disabled.request(event)).json(),{accepted:true});assert.equal(disabled.network.length,0);
});

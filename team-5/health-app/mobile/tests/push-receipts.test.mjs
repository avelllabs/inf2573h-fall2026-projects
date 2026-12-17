import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';

const source = name => fs.readFileSync(new URL(`../../backend/supabase/functions/push-nudges/${name}.ts`, import.meta.url), 'utf8');
const compile = text => ts.transpileModule(text, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const messagesModule = { exports: {} };
vm.runInNewContext(compile(source('messages')), { module: messagesModule, exports: messagesModule.exports, TextDecoder, Uint8Array });
const m = messagesModule.exports;
const plain = value => JSON.parse(JSON.stringify(value));
const owner = '00000000-0000-4000-8000-000000000001';
const token = 'ExponentPushToken[TESTreceiptA]';
const generation = '00000000-0000-4000-8000-000000000002';
const row = { user_id: owner, local_date: '2026-10-25', kind: 'weekly_recap', tokens: [token], registrations: { [token]: generation } };

function worker({ answers = {}, fetcher = async () => { throw new Error('Unexpected provider call'); } } = {}) {
  let handler;
  const calls = [], fetches = [];
  const defaults = { check_push_cron_secret: true, pending_push_receipts: [], push_nudge_candidates: [],
    push_receipt_status: { pending: 0, due: 0, expired: 0, provider_accepted_24h: 0, provider_errors_24h: {} },
    claim_push_delivery: null, complete_push_receipts: args => args.p_results.length,
    record_push_tickets: args => args.p_tickets.length, forget_push_registrations: 0 };
  const admin = { rpc: async (name, args) => {
    calls.push({ name, args: plain(args ?? {}) });
    const answer = name in answers ? answers[name] : defaults[name];
    if (answer === undefined) throw new Error('Unexpected RPC');
    return { data: typeof answer === 'function' ? await answer(args) : answer, error: null };
  } };
  const module = { exports: {} };
  vm.runInNewContext(compile(source('index')), { module, exports: module.exports, Response, AbortSignal, Date, URL,
    Deno: { env: { get: name => ({ SUPABASE_URL: 'https://synthetic.test', SUPABASE_SERVICE_ROLE_KEY: 'synthetic' })[name] }, serve: value => { handler = value; } },
    require: name => name === './messages.ts' ? m : { createClient: () => admin },
    fetch: async (url, options) => { fetches.push({ url, options }); return fetcher(url, options); },
  });
  return { calls, fetches, run: async (query = '') => { const response = await handler(new Request(`https://synthetic.test/push${query}`, { method: 'POST', headers: { 'x-cron-secret': 'a'.repeat(64) } })); return { status: response.status, body: await response.json() }; } };
}

test('receipt parser preserves missing IDs, rejects mismatches and reduces provider details to an allowlisted code', () => {
  const results = m.parseReceipts({ data: { first: { status: 'ok' }, second: { status: 'error', message: 'PRIVATE token', details: { error: 'InvalidCredentials', private: 'PRIVATE key' } }, third: { status: 'error', details: { error: 'secret-provider-text' } } } }, ['first', 'second', 'third', 'missing']);
  assert.deepEqual(plain(results), [{ ticket_id: 'first', status: 'ok', error_code: null }, { ticket_id: 'second', status: 'error', error_code: 'InvalidCredentials' }, { ticket_id: 'third', status: 'error', error_code: 'ProviderError' }, { ticket_id: 'missing', status: 'pending', error_code: null }]);
  assert(!JSON.stringify(results).includes('PRIVATE'));
  for (const [data, ids] of [[{ data: { unexpected: { status: 'ok' } } }, ['first']], [{ data: [] }, []], [{ data: { first: { status: 'ok', details: [] } } }, ['first']], [{ data: { first: { status: 'other' } } }, ['first']], [{ data: {} }, ['first', 'first']]]) assert.throws(() => m.parseReceipts(data, ids));
  assert.throws(() => m.parseTickets({ data: [{ status: 'ok', id: 'same' }, { status: 'ok', id: 'same' }] }, 2));
  assert.equal(m.isClaim(row), true);
  assert.equal(m.isClaim({ ...row, registrations: { [token]: 'not-a-generation' } }), false);
  assert.equal(m.isClaim({ ...row, registrations: {} }), false);
});

test('authenticated dry-run performs only reads even with eligible recipients and pending receipts', async () => {
  const w = worker({ answers: { push_nudge_candidates: [row], pending_push_receipts: [{ ticket_id: 'old-ticket' }] } });
  const result = await w.run('?dry_run=true');
  assert.equal(result.status, 200); assert.equal(result.body.dry_run, true); assert.equal(result.body.eligible_devices, 1);
  assert.equal(w.fetches.length, 0);
  assert.deepEqual(w.calls.map(c => c.name), ['check_push_cron_secret', 'push_nudge_candidates', 'push_receipt_status']);
  assert(!JSON.stringify(result.body).includes(owner)); assert(!JSON.stringify(result.body).includes(token));
  for (const query of ['?dry_run=yes', '?dry_run=true&dry_run=false', '?send_to=someone']) assert.equal((await w.run(query)).status, 400);
});

test('polling saves validated receipts without sending and never claims device delivery', async () => {
  const w = worker({ answers: { pending_push_receipts: [{ ticket_id: 'old-ticket' }, { ticket_id: 'still-pending' }] }, fetcher: async (url, options) => {
    assert(url.endsWith('/getReceipts')); assert.equal(options.redirect, 'error'); assert(options.signal);
    assert.deepEqual(JSON.parse(options.body), { ids: ['old-ticket', 'still-pending'] });
    return Response.json({ data: { 'old-ticket': { status: 'error', details: { error: 'DeviceNotRegistered' }, message: token } } });
  } });
  const result = await w.run();
  assert.equal(result.status, 200); assert.equal(result.body.receipts_checked, 2); assert.equal(result.body.provider_failed, 1); assert.equal(result.body.receipts_pending, 1); assert.equal(result.body.delivery_verified, false);
  assert.deepEqual(result.body.provider_errors, { DeviceNotRegistered: 1 });
  assert(!JSON.stringify(result.body).includes(token)); assert.equal(w.fetches.length, 1);
  assert.deepEqual(w.calls.find(c => c.name === 'complete_push_receipts').args.p_results.map(r => r.status), ['error', 'pending']);
});

test('send outcomes remain consumed on storage/transport failure and immediate cleanup binds owner and registration', async () => {
  let claimed = false;
  const w = worker({ answers: { push_nudge_candidates: [row], claim_push_delivery: () => { if (claimed) return null; claimed = true; return row; }, record_push_tickets: () => { throw new Error('PRIVATE storage'); } }, fetcher: async () => Response.json({ data: [{ status: 'ok', id: 'ticket-one' }] }) });
  const first = await w.run(); assert.equal(first.status, 503); assert.equal(first.body.accepted_by_expo, 1); assert.equal(first.body.tickets_recorded, 0); assert.deepEqual(first.body.operational_errors, ['TICKET_STORAGE_FAILED']);
  const second = await w.run(); assert.equal(second.body.people, 0); assert.equal(w.fetches.length, 1); assert(!JSON.stringify(first.body).includes('PRIVATE'));
  const gone = worker({ answers: { push_nudge_candidates: [row], claim_push_delivery: row, forget_push_registrations: 1 }, fetcher: async () => Response.json({ data: [{ status: 'error', details: { error: 'DeviceNotRegistered' }, message: token }] }) });
  const goneResult = await gone.run(); assert.equal(goneResult.body.tokens_removed, 1);
  assert.deepEqual(gone.calls.find(c => c.name === 'forget_push_registrations').args.p_devices, [{ token, user_id: owner, registration_id: generation }]);
  assert(!gone.calls.some(c => c.name === 'forget_push_tokens'));
  const failed = worker({ answers: { push_nudge_candidates: [row], claim_push_delivery: row }, fetcher: async () => { throw new Error('PRIVATE unknown send'); } });
  const failure = await failed.run(); assert.equal(failure.status, 503); assert.equal(failure.body.failed, 1); assert.equal(failed.fetches.length, 1); assert(!JSON.stringify(failure.body).includes('PRIVATE'));
});

test('receipt transport/shape failures cannot acknowledge results or delete devices', async () => {
  for (const fetcher of [async () => Response.json({ data: { other: { status: 'ok' } } }), async () => new Response('PRIVATE gateway', { status: 500 }), async () => new Response(' '.repeat(100001))]) {
    const w = worker({ answers: { pending_push_receipts: [{ ticket_id: 'expected' }] }, fetcher });
    const result = await w.run(); assert.equal(result.status, 503); assert.deepEqual(result.body.operational_errors, ['RECEIPT_CHECK_FAILED']);
    assert(!w.calls.some(c => ['complete_push_receipts', 'forget_push_registrations'].includes(c.name))); assert(!JSON.stringify(result.body).includes('PRIVATE'));
  }
});

test('receipt SQL enforces service-only access, exact retries, generation-safe cleanup, expiry and bounded retention', async () => {
  const db = new PGlite(); const alice = randomUUID(), bob = randomUUID();
  const query = async (sql, args = []) => (await db.query(sql, args)).rows;
  const server = async fn => { await db.exec('set role service_role'); try { return await fn(); } finally { await db.exec('reset role'); } };
  const register = async (user, device = token) => {
    await db.exec('set role authenticated'); await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user]);
    try { await query("select public.register_push_device($1,'ios','America/Toronto',true,true)", [device]); } finally { await db.exec('reset role'); }
    return (await query('select registration_id from private.push_devices where token=$1', [device]))[0].registration_id;
  };
  const save = records => server(() => query('select public.record_push_tickets($1::jsonb) as n', [JSON.stringify(records)]));
  const complete = records => server(() => query('select public.complete_push_receipts($1::jsonb) as n', [JSON.stringify(records)]));
  const pending = () => server(() => query('select * from public.pending_push_receipts()'));
  const payload = (ticket_id, registration_id, device = token, user = alice) => ({ ticket_id, registration_id, token: device, user_id: user, local_date: '2026-10-25' });
  const result = (ticket_id, status = 'error', error_code = 'DeviceNotRegistered') => ({ ticket_id, status, error_code });
  try {
    await db.exec("create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$; grant usage on schema auth to authenticated,anon,service_role; grant execute on function auth.uid() to authenticated,anon,service_role;");
    const migrations = new URL('../../backend/supabase/migrations/', import.meta.url);
    for (const file of fs.readdirSync(migrations).filter(f => f.endsWith('.sql')).sort()) await db.exec(fs.readFileSync(new URL(file, migrations), 'utf8'));
    for (const user of [alice, bob]) { await query('insert into auth.users values($1)', [user]); await query("insert into private.push_deliveries(user_id,local_date,kind) values($1,'2026-10-25','weekly_recap')", [user]); }
    for (const role of ['anon', 'authenticated', 'service_role']) {
      await db.exec('set role ' + role);
      await assert.rejects(query('select * from private.push_receipts'), /permission denied/);
      if (role !== 'service_role') for (const call of ["record_push_tickets('[]')", "forget_push_registrations('[]')", 'pending_push_receipts()', "complete_push_receipts('[]')", 'push_receipt_status()']) await assert.rejects(query('select public.' + call), /permission denied/);
      await db.exec('reset role');
    }
    const firstGeneration = await register(alice);
    const first = payload('renewed', firstGeneration);
    assert.equal((await save([first]))[0].n, 1); assert.equal((await save([first]))[0].n, 1);
    await assert.rejects(save([{ ...first, user_id: bob }]), /PUSH_TICKET_CONFLICT/);
    await assert.rejects(save([null]), /PUSH_INVALID_TICKETS/);
    await assert.rejects(save(Array(101).fill(first)), /PUSH_INVALID_TICKETS/);
    await assert.rejects(save([{ ...first, ticket_id: 'missing-attempt', local_date: '2026-10-26' }]), /foreign key/);
    assert.deepEqual(await pending(), [], 'do not poll before15minutes');
    await query("update private.push_receipts set created_at=now()-interval '16 minutes'");
    assert.deepEqual(await pending(), [{ ticket_id: 'renewed' }]);
    await complete([result('renewed', 'pending', null)]); assert.deepEqual(await pending(), [], 'missing receipt is throttled');
    const secondGeneration = await register(alice); assert.notEqual(secondGeneration, firstGeneration);
    await complete([result('renewed')]);
    assert.equal((await query('select count(*)::int n from private.push_devices'))[0].n, 1, 'old error cannot delete same-account re-registration');
    assert.equal((await query("select token,registration_id,status from private.push_receipts where ticket_id='renewed'"))[0].token, null);
    assert.equal((await save([first]))[0].n, 1, 'exact replay remains valid after sensitive fields erased');
    await assert.rejects(save([{ ...first, registration_id: secondGeneration }]), /PUSH_TICKET_CONFLICT/);
    assert.equal((await complete([result('renewed')]))[0].n, 0, 'terminal receipt cannot repeat deletion');

    await save([payload('reassigned', secondGeneration)]); const bobGeneration = await register(bob);
    await complete([result('reassigned')]);
    assert.equal((await query('select user_id from private.push_devices'))[0].user_id, bob, 'old owner cannot delete reassigned token');
    assert.equal((await server(() => query('select public.forget_push_registrations($1::jsonb) n', [JSON.stringify([{ token, user_id: alice, registration_id: secondGeneration }])])))[0].n, 0);
    await save([payload('current', bobGeneration, token, bob)]); await complete([result('current')]);
    assert.equal((await query('select count(*)::int n from private.push_devices'))[0].n, 0, 'exact current generation removed');

    const current = await register(alice);
    await save([payload('credentials', current), payload('accepted', current), payload('expired', current)]);
    await complete([result('credentials', 'error', 'InvalidCredentials'), result('accepted', 'ok', null)]);
    assert.equal((await query('select count(*)::int n from private.push_devices'))[0].n, 1, 'credential error never unregisters device');
    await query("update private.push_receipts set created_at=now()-interval '24 hours' where ticket_id='expired'");
    await complete([result('expired')]);
    assert.equal((await query("select status from private.push_receipts where ticket_id='expired'"))[0].status, 'expired');
    assert.equal((await query('select count(*)::int n from private.push_devices'))[0].n, 1, 'expired result cannot delete device');
    await assert.rejects(complete([result('accepted', 'error', 'PRIVATE arbitrary error')]), /PUSH_INVALID_RECEIPTS/);
    const status = (await server(() => query('select public.push_receipt_status() status')))[0].status;
    assert.equal(status.provider_errors_24h.InvalidCredentials, 1); assert.equal(status.provider_accepted_24h, 1); assert.equal(status.expired, 1);
    assert(!JSON.stringify(status).includes(token)); assert(!JSON.stringify(status).includes(alice));

    const bulk = Array.from({ length: 100 }, (_, i) => payload(`bulk-${i}`, current)); await save(bulk); await save([payload('bulk-extra', current)]);
    await query("update private.push_receipts set created_at=now()-interval '16 minutes' where status='pending'");
    assert.equal((await pending()).length, 100, 'bounded polling');
    await query("update private.push_receipts set created_at=now()-interval '25 hours' where status='pending'");
    assert.equal((await pending()).length, 0); assert.equal((await query("select count(*)::int n from private.push_receipts where token is not null"))[0].n, 0);
    await query("update private.push_receipts set created_at=now()-interval '8 days'"); await pending();
    assert.equal((await query('select count(*)::int n from private.push_receipts'))[0].n, 0, 'terminal retention bounded to7days');
    await save([payload('cascade', current)]); await query('delete from auth.users where id=$1', [alice]);
    assert.equal((await query('select count(*)::int n from private.push_receipts'))[0].n, 0);
  } finally { await db.close(); }
});

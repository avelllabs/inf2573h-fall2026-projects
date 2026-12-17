import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { syntheticHealthConsent } from './helpers/health-consent.mjs';

const source = file => fs.readFileSync(new URL(`../../backend/supabase/functions/delete-account/${file}.ts`, import.meta.url), 'utf8');
const compile = text => ts.transpileModule(text, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const contractModule = { exports: {} };
vm.runInNewContext(compile(source('contract')), { module: contractModule, exports: contractModule.exports, TextDecoder, Date });
const contract = contractModule.exports;
const owner = '00000000-0000-4000-8000-000000000001';
const session = '00000000-0000-4000-8000-000000000002';
const other = '00000000-0000-4000-8000-000000000003';
const claims = () => ({ sub: owner, session_id: session, role: 'authenticated', is_anonymous: false, iss: 'https://synthetic.test/auth/v1', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 });
const present = { user_exists: true, session_active: true, is_anonymous: false, owns_storage: false };
const absent = { user_exists: false, session_active: false, is_anonymous: false, owns_storage: false };

function endpoint({ claimResult, currentUser, states = [present, absent], deleteError = null, deleteThrows = false, rpcError = null } = {}) {
  let handler;
  const calls = [], logs = [];
  const client = { auth: {
    getClaims: async token => { calls.push(['claims', token]); return claimResult ?? { data: { claims: claims() }, error: null }; },
    getUser: async token => { calls.push(['user', token]); return currentUser ?? { data: { user: { id: owner, is_anonymous: false } }, error: null }; },
  } };
  const admin = {
    auth: { admin: { deleteUser: async (...args) => { calls.push(['delete', ...args]); if (deleteThrows) throw new Error('PRIVATE lost response'); return { data: null, error: deleteError }; } } },
    rpc: async (name, args) => { calls.push(['rpc', name, JSON.parse(JSON.stringify(args))]); return { data: states.shift(), error: rpcError }; },
  };
  const module = { exports: {} };
  vm.runInNewContext(compile(source('index')), {
    module, exports: module.exports, Response, AbortSignal, Date,
    console: { warn: (...args) => logs.push(args) },
    Deno: { env: { get: name => ({ SUPABASE_URL: 'https://synthetic.test', SUPABASE_ANON_KEY: 'public-test-key', SUPABASE_SERVICE_ROLE_KEY: 'private-test-key' })[name] }, serve: value => { handler = value; } },
    require: name => name === './contract.ts' ? contract : { createClient: (_url, key) => key === 'private-test-key' ? admin : client },
    fetch: async () => { throw new Error('No network in synthetic tests'); },
  });
  return { calls, logs, run: async ({ method = 'POST', body = { confirmation: 'DELETE' }, headers = {}, rawBody } = {}) => {
    const response = await handler(new Request('https://synthetic.test/delete-account', {
      method, headers: { authorization: 'Bearer verified-test-token', 'content-type': 'application/json', ...headers },
      ...(method === 'POST' ? { body: rawBody ?? JSON.stringify(body) } : {}),
    }));
    return { status: response.status, cache: response.headers.get('Cache-Control'), body: response.status === 200 && method === 'OPTIONS' ? await response.text() : await response.json() };
  } };
}

test('deletion requires explicit exact confirmation and never accepts a client target identity', async () => {
  for (const body of [{}, { confirmation: 'delete' }, { confirmation: 'DELETE', user_id: other }, { confirmation: 'DELETE', email: 'fictional@example.test' }, { confirmation: 'DELETE', shouldSoftDelete: true }, null, ['DELETE']]) {
    const e = endpoint(); const response = await e.run({ body });
    assert.equal(response.status, 400); assert.equal(e.calls.length, 0);
  }
  const large = endpoint(); assert.equal((await large.run({ rawBody: ' '.repeat(1025) })).status, 400); assert.equal(large.calls.length, 0);
  assert.equal((await endpoint().run({ rawBody: '{broken' })).status, 400);
  assert.equal((await endpoint().run({ headers: { 'content-type': 'text/plain' } })).status, 415);
  assert.equal((await endpoint().run({ method: 'GET' })).status, 405);
  const preflight = endpoint(); assert.equal((await preflight.run({ method: 'OPTIONS' })).status, 200); assert.equal(preflight.calls.length, 0);
});

test('confirmation ingestion enforces actual streamed bytes and aborts a stalled body', async () => {
  let cancelled = false;
  const oversized = new Request('https://synthetic.test', { method: 'POST', duplex: 'half', headers: { 'content-type': 'application/json', 'content-length': '25' },
    body: new ReadableStream({ start(controller) { controller.enqueue(new TextEncoder().encode(' '.repeat(1025))); }, cancel() { cancelled = true; } }),
  });
  await assert.rejects(contract.requireDeleteConfirmation(oversized, new AbortController().signal), error => error.code === 'INVALID_DELETE_REQUEST');
  assert.equal(cancelled, true, 'a misleading Content-Length cannot bypass the actual byte cap');
  const control = new AbortController(); let stopped = false;
  const stalled = new Request('https://synthetic.test', { method: 'POST', duplex: 'half', headers: { 'content-type': 'application/json' },
    body: new ReadableStream({ cancel() { stopped = true; } }),
  });
  const pending = contract.requireDeleteConfirmation(stalled, control.signal);
  control.abort();
  await assert.rejects(pending, error => error.name === 'AbortError'); assert.equal(stopped, true);
});

test('no identity lookup or deletion occurs without a verified nonanonymous project access token', async () => {
  const missing = endpoint(); assert.equal((await missing.run({ headers: { authorization: '' } })).status, 401); assert.equal(missing.calls.length, 0);
  const invalid = endpoint({ claimResult: { data: null, error: { message: 'PRIVATE bad signature' } } });
  assert.equal((await invalid.run()).status, 401); assert.deepEqual(invalid.calls.map(c => c[0]), ['claims']);
  for (const patch of [{ sub: other, is_anonymous: true }, { role: 'service_role' }, { iss: 'https://another.test/auth/v1' }, { session_id: null }, { sub: 'someone' }, { exp: 1 }, { exp: Infinity }, { aud: 'other' }, { nbf: Math.floor(Date.now() / 1000) + 600 }]) {
    const e = endpoint({ claimResult: { data: { claims: { ...claims(), ...patch } }, error: null } });
    assert.equal((await e.run()).status, 401); assert(!e.calls.some(c => c[0] === 'rpc' || c[0] === 'delete'));
  }
});

test('hard delete is bound to the verified owner and live session, then requires authoritative absence', async () => {
  const e = endpoint(); const result = await e.run();
  assert.equal(result.status, 200); assert.equal(result.cache, 'no-store'); assert.deepEqual(result.body, { deleted: true, user_id: owner });
  assert.deepEqual(e.calls.map(c => c[0]), ['claims', 'rpc', 'user', 'delete', 'rpc']);
  assert.deepEqual(e.calls.find(c => c[0] === 'delete'), ['delete', owner, false]);
  for (const call of e.calls.filter(c => c[0] === 'rpc')) assert.deepEqual(call.slice(1), ['account_deletion_state', { p_user_id: owner, p_session_id: session }]);
  for (const state of [{ ...present, session_active: false }, { ...present, is_anonymous: true }]) {
    const rejected = endpoint({ states: [state] }); assert.equal((await rejected.run()).status, 401); assert(!rejected.calls.some(c => c[0] === 'delete'));
  }
  for (const user of [{ id: other, is_anonymous: false }, { id: owner, is_anonymous: true }, null]) {
    const rejected = endpoint({ currentUser: { data: { user }, error: null } }); assert.equal((await rejected.run()).status, 401); assert(!rejected.calls.some(c => c[0] === 'delete'));
  }
});

test('owned storage blocks deletion without removing metadata or reporting a partial erasure', async () => {
  const e = endpoint({ states: [{ ...present, owns_storage: true }] });
  const response = await e.run(); assert.equal(response.status, 409); assert.equal(response.body.error.code, 'ACCOUNT_FILES_REMAIN');
  assert(!e.calls.some(c => c[0] === 'delete'));
});

test('errors and provider success never claim deletion while the account still exists', async () => {
  for (const options of [{ deleteError: { message: 'PRIVATE provider error' } }, { deleteThrows: true }, {}]) {
    const e = endpoint({ ...options, states: [present, present] }); const response = await e.run();
    assert.equal(response.status, 503); assert.equal(response.body.error.code, 'ACCOUNT_DELETE_UNCONFIRMED');
    assert(!JSON.stringify({ response, logs: e.logs }).includes('PRIVATE'));
  }
  const failedRead = endpoint({ rpcError: { message: 'PRIVATE unavailable' } });
  assert.equal((await failedRead.run()).status, 503); assert(!failedRead.calls.some(c => c[0] === 'delete'));
  for (const bad of [null, {}, { ...absent, user_exists: 'false' }]) {
    const e = endpoint({ states: [bad] }); assert.equal((await e.run()).status, 503); assert(!e.calls.some(c => c[0] === 'delete'));
  }
});

test('a lost delete response and exact verified-token retry acknowledge absence without deleting any new account', async () => {
  const lost = endpoint({ deleteThrows: true }); assert.equal((await lost.run()).status, 200);
  const retried = endpoint({ states: [absent] }); const response = await retried.run();
  assert.equal(response.status, 200); assert.deepEqual(response.body, { deleted: true, user_id: owner });
  assert.deepEqual(retried.calls.map(c => c[0]), ['claims', 'rpc']);
  for (const state of [{ ...absent, owns_storage: true }, { ...absent, session_active: true }]) assert.equal((await endpoint({ states: [state] }).run()).status, 503);
});

test('service-only deletion state validates sessions/storage; account cascade erases owned rows and preserves other users', async () => {
  const db = new PGlite();
  const alice = randomUUID(), bob = randomUUID(), aliceSession = randomUUID(), bobSession = randomUUID();
  const migrations = new URL('../../backend/supabase/migrations/', import.meta.url);
  const role = async (name, action) => { await db.exec(`set role ${name}`); try { return await action(); } finally { await db.exec('reset role'); } };
  const state = (user, sid) => role('service_role', async () => (await db.query('select public.account_deletion_state($1,$2) as state', [user, sid])).rows[0].state);
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth; create table auth.users(id uuid primary key, is_anonymous boolean not null default false);
      create table auth.sessions(id uuid primary key,user_id uuid not null references auth.users on delete cascade,not_after timestamptz);
      create table auth.refresh_tokens(id uuid primary key,session_id uuid not null references auth.sessions on delete cascade);
      create table auth.identities(id uuid primary key,user_id uuid not null references auth.users on delete cascade);
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      grant usage on schema auth to authenticated,anon,service_role; grant execute on function auth.uid() to authenticated,anon,service_role;
      create schema storage; create table storage.objects(id uuid primary key,owner uuid references auth.users(id),owner_id text);`);
    for (const filename of fs.readdirSync(migrations).filter(f => f.endsWith('.sql')).sort()) await db.exec(fs.readFileSync(new URL(filename, migrations), 'utf8'));
    for (const [user, sid] of [[alice, aliceSession], [bob, bobSession]]) {
      await db.query('insert into auth.users(id) values($1)', [user]);
      await db.query('insert into auth.sessions(id,user_id) values($1,$2)', [sid, user]);
      await db.query('insert into auth.refresh_tokens values($1,$2)', [randomUUID(), sid]);
      await db.query('insert into auth.identities values($1,$2)', [randomUUID(), user]);
      await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)", [user, JSON.stringify({ sub: user, is_anonymous: false })]);
      await role('authenticated', async () => {
        await db.query('select public.save_wellness_profile($1::jsonb)', [JSON.stringify({ considerations: syntheticHealthConsent })]);
        await db.query("select public.save_plan($1,'Synthetic plan','workout','Synthetic instructions',0)", [randomUUID()]);
        await db.query("select public.log_meal($1,'Synthetic meal',400,20,40,10)", [randomUUID()]);
        await db.query("select public.log_activity($1,'Synthetic movement',10)", [randomUUID()]);
        await db.query('select public.daily_check_in(3)');
        await db.query("select public.save_wellness_profile('{\"goal\":\"Synthetic general wellbeing\"}'::jsonb)");
        await db.query("select public.register_push_device($1,'ios','UTC',true,true)", [`ExponentPushToken[TEST${user.replaceAll('-', '')}]`]);
      });
      await db.query("insert into private.push_deliveries(user_id,local_date,kind) values($1,current_date,'comeback')", [user]);
      await db.query("insert into private.push_receipts(ticket_id,user_id,local_date,token,registration_id,payload_hash) select $1,user_id,current_date,token,registration_id,$2 from private.push_devices where user_id=$3", [randomUUID(), 'a'.repeat(32), user]);
    }
    assert.deepEqual(await state(alice, aliceSession), present);
    assert.equal((await state(alice, bobSession)).session_active, false, 'session must belong to this exact user');
    await db.query("update auth.sessions set not_after=now()-interval '1 second' where id=$1", [aliceSession]);
    assert.equal((await state(alice, aliceSession)).session_active, false);
    await db.query('update auth.sessions set not_after=null where id=$1', [aliceSession]);
    await db.query('update auth.users set is_anonymous=true where id=$1', [alice]);
    assert.equal((await state(alice, aliceSession)).is_anonymous, true);
    await db.query('update auth.users set is_anonymous=false where id=$1', [alice]);
    for (const schema of ['public', 'private']) for (const name of ['anon', 'authenticated']) {
      await assert.rejects(role(name, () => db.query(`select ${schema}.account_deletion_state($1,$2)`, [bob, bobSession])), /permission denied/);
    }
    await assert.rejects(state(null, aliceSession), /ACCOUNT_DELETE_INVALID_IDENTITY/);
    for (const mode of ['owner_id', 'owner']) {
      const file = randomUUID(); await db.query(`insert into storage.objects(id,${mode}) values($1,$2)`, [file, alice]);
      assert.equal((await state(alice, aliceSession)).owns_storage, true);
      await db.query('delete from storage.objects where id=$1', [file]); // Synthetic fixture only; production uses Storage API.
    }
    const nonCascading = (await db.query("select conrelid::regclass::text as name from pg_constraint where contype='f' and confrelid='auth.users'::regclass and connamespace in ('public'::regnamespace,'private'::regnamespace) and confdeltype<>'c'")).rows;
    assert.deepEqual(nonCascading, []);
    await db.query('delete from auth.users where id=$1', [alice]);
    assert.deepEqual(await state(alice, aliceSession), absent);
    assert.deepEqual(await state(bob, bobSession), present);
    for (const table of ['public.plans', 'public.plan_versions', 'public.meals', 'public.activities', 'public.check_ins', 'public.reward_ledger', 'public.wellness_profiles', 'private.coach_context_revisions', 'private.push_devices', 'private.push_deliveries', 'private.push_receipts', 'auth.sessions', 'auth.identities']) {
      assert.equal((await db.query(`select count(*)::int as n from ${table} where user_id=$1`, [alice])).rows[0].n, 0, `${table} erases deleted owner`);
      assert((await db.query(`select count(*)::int as n from ${table} where user_id=$1`, [bob])).rows[0].n > 0, `${table} preserves other owner`);
    }
    assert.equal((await db.query('select count(*)::int as n from auth.refresh_tokens where session_id=$1', [aliceSession])).rows[0].n, 0);
    // A stale signed JWT still carries the old UUID until expiry, but ownership
    // reads find no rows and FK constraints prevent resurrecting account data.
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [alice]);
    await role('authenticated', async () => {
      assert.equal((await db.query('select * from public.plans')).rows.length, 0);
      await assert.rejects(db.query("select public.log_meal($1,'Synthetic stale write',400,20,40,10)", [randomUUID()]), /foreign key/);
    });
  } finally { await db.close(); }
});

import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import fs from 'node:fs';
import ts from 'typescript';
import { createClient } from '@supabase/supabase-js';

const previousTZ = process.env.TZ;
process.env.TZ = 'America/Toronto';
after(() => { if (previousTZ === undefined) delete process.env.TZ; else process.env.TZ = previousTZ; });
const compile = source => ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const asModule = source => 'data:text/javascript;base64,' + Buffer.from(source).toString('base64');
const insightModule = asModule(compile(fs.readFileSync(new URL('../src/lib/recent-insights.ts', import.meta.url), 'utf8')));
const source = fs.readFileSync(new URL('../src/lib/recent-records.ts', import.meta.url), 'utf8');
const compiled = compile(source).replace("from './recent-insights'", `from '${insightModule}'`).replace("import { supabase } from './supabase';", 'const supabase = null;');
const { createRecentRecordsLoader: loader } = await import(asModule(compiled));
const userId = '11111111-1111-1111-1111-111111111111';
const otherUserId = '22222222-2222-2222-2222-222222222222';
const id = number => `00000000-0000-0000-0000-${String(number).padStart(12, '0')}`;
const now = () => new Date(2026, 9, 11, 18, 0, 0);
const meal = (number, time = '2026-10-10T12:00:00.000001+00:00') => ({ id: id(number), user_id: userId, name: 'Synthetic meal', kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0, logged_at: time });
const activity = (number, time) => ({ ...meal(number, time), name: 'Synthetic activity', minutes: 15 });
const micros = value => BigInt(Date.parse(value)) * 1000n + BigInt((value.match(/\.(\d+)/)?.[1] ?? '').padEnd(6, '0').slice(3, 6));
const compare = (a, b) => micros(a.logged_at) < micros(b.logged_at) ? -1 : micros(a.logged_at) > micros(b.logged_at) ? 1 : a.id.localeCompare(b.id);

// Exercise the installed Supabase/PostgREST query builder against synthetic HTTP responses.
// No request can leave this process: createClient receives this fetch implementation.
function fixture(input = {}, options = {}) {
  const tables = { meals: input.meals ?? [], activities: input.activities ?? [] };
  const requests = [];
  let authCalls = 0;
  const client = createClient('https://synthetic.invalid', 'synthetic-publishable-key', {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: async resource => {
      const url = new URL(typeof resource === 'string' ? resource : resource.url ?? String(resource));
      const table = url.pathname.split('/').at(-1);
      const params = url.searchParams;
      const number = requests.filter(request => request.table === table).length;
      const request = { table, number, params };
      requests.push(request);
      const override = options.response?.(request, tables);
      if (override) return override;
      assert.equal(params.get('select'), '*');
      assert.equal(params.get('order'), 'logged_at.asc,id.asc');
      assert.equal(params.get('limit'), '500');
      assert.equal(params.has('offset'), false);
      const owner = params.get('user_id').slice(3);
      const filters = params.getAll('logged_at');
      const start = filters.find(value => value.startsWith('gte.')).slice(4);
      const through = filters.find(value => value.startsWith('lte.')).slice(4);
      let rows = tables[table].filter(row => row.user_id === owner && micros(row.logged_at) >= micros(start) && micros(row.logged_at) <= micros(through)).sort(compare);
      if (params.has('or')) {
        const match = params.get('or').match(/^\(logged_at\.gt\."([^"]+)",and\(logged_at\.eq\."\1",id\.gt\."([^"]+)"\)\)$/);
        assert.ok(match, 'the cursor uses a properly quoted timestamp/id pair');
        const cursor = { logged_at: match[1], id: match[2] };
        rows = rows.filter(row => compare(row, cursor) > 0);
      }
      const page = rows.slice(0, Math.min(500, options.serverCap ?? 500));
      options.afterPage?.(request, tables, page);
      return new Response(JSON.stringify(page), { status: 200, headers: { 'Content-Type': 'application/json' } });
    } },
  });
  const wrapped = {
    from: client.from.bind(client),
    auth: { getSession: async () => {
      authCalls++;
      const custom = await options.session?.(authCalls);
      return custom ?? { data: { session: { user: { id: userId } } }, error: null };
    } },
  };
  return { load: loader(wrapped), requests, tables, get authCalls() { return authCalls; } };
}

test('empty tables return complete empty arrays after actual successful reads', async () => {
  const f = fixture();
  assert.deepEqual(await f.load(now()), { meals: [], activities: [] });
  assert.equal(f.requests.length, 2);
  assert.equal(f.authCalls, 2);
});

test('more than 30/500 records and equal timestamps page stably in both tables', async () => {
  const meals = Array.from({ length: 1301 }, (_, index) => meal(index + 1)).reverse();
  const activities = Array.from({ length: 501 }, (_, index) => activity(index + 1)).reverse();
  const f = fixture({ meals, activities });
  const result = await f.load(now());
  assert.deepEqual(result.meals.map(row => row.id), meals.toSorted(compare).map(row => row.id));
  assert.deepEqual(result.activities.map(row => row.id), activities.toSorted(compare).map(row => row.id));
  assert.equal(f.requests.filter(row => row.table === 'meals').length, 4);
  assert.equal(f.requests.filter(row => row.table === 'activities').length, 3);
  const second = f.requests.find(row => row.table === 'meals' && row.number === 1);
  assert.ok(second.params.get('or').includes('.000001+00:00'), 'microseconds survive the next cursor');
});

test('a lower server row cap does not silently terminate a nonempty short page', async () => {
  const f = fixture({ meals: Array.from({ length: 520 }, (_, index) => meal(index + 1)) }, { serverCap: 137 });
  assert.equal((await f.load(now())).meals.length, 520);
  assert.equal(f.requests.filter(row => row.table === 'meals').length, 5);
});

test('includes local start and exact now, excludes old/future/other-owner rows', async () => {
  const f = fixture({ meals: [
    meal(1, '2026-10-05T04:00:00.000Z'), meal(2, now().toISOString()),
    meal(3, '2026-10-05T03:59:59.999999Z'), meal(4, '2026-10-11T22:00:00.000001Z'),
    { ...meal(5), user_id: otherUserId },
  ] });
  assert.deepEqual((await f.load(now())).meals.map(row => row.id), [id(1), id(2)]);
  for (const { params } of f.requests) {
    assert.deepEqual(params.getAll('logged_at'), ['gte.2026-10-05T04:00:00.000Z', 'lte.2026-10-11T22:00:00.000Z']);
    assert.equal(params.get('user_id'), `eq.${userId}`);
  }
});

test('window uses seven local dates over DST transitions and a year boundary', async () => {
  for (const [reference, start] of [
    [new Date(2026, 2, 8, 18), '2026-03-02T05:00:00.000Z'],
    [new Date(2026, 10, 1, 18), '2026-10-26T04:00:00.000Z'],
    [new Date(2027, 0, 3, 18), '2026-12-28T05:00:00.000Z'],
  ]) {
    const f = fixture();
    await f.load(reference);
    assert.deepEqual(f.requests[0].params.getAll('logged_at'), [`gte.${start}`, `lte.${reference.toISOString()}`]);
  }
});

test('the caller mutating its Date during session hydration cannot move the boundary', async () => {
  const reference = now();
  const original = reference.toISOString();
  const f = fixture({}, { session: () => { reference.setDate(reference.getDate() + 1); } });
  await f.load(reference);
  for (const { params } of f.requests) assert.ok(params.getAll('logged_at').includes('lte.' + original));
});

test('deleting a previously read row does not skip an unread row as offset paging would', async () => {
  const f = fixture({ meals: Array.from({ length: 1001 }, (_, index) => meal(index + 1)) }, {
    afterPage: (request, tables) => { if (request.table === 'meals' && request.number === 0) tables.meals = tables.meals.filter(row => row.id !== id(1)); },
  });
  const result = await f.load(now());
  assert.equal(result.meals.length, 1001);
  assert.equal(result.meals.at(-1).id, id(1001));
});

test('exactly 10000 is complete only after probing the next page; 10001 throws', async () => {
  const f = fixture({ meals: Array.from({ length: 10000 }, (_, index) => meal(index + 1)) });
  assert.equal((await f.load(now())).meals.length, 10000);
  assert.equal(f.requests.filter(row => row.table === 'meals').length, 21);
  const over = fixture({ activities: Array.from({ length: 10001 }, (_, index) => activity(index + 1)) });
  await assert.rejects(over.load(now()), /too many recent records/);
});

test('a later-page error rejects the full result instead of returning the first page', async () => {
  const f = fixture({ meals: Array.from({ length: 501 }, (_, index) => meal(index + 1)) }, {
    response: ({ table, number }) => table === 'meals' && number === 1 ? new Response(JSON.stringify({ message: 'Synthetic read failure', code: '42501' }), { status: 403, headers: { 'Content-Type': 'application/json' } }) : undefined,
  });
  await assert.rejects(f.load(now()), /Synthetic read failure/);
});

test('null data or a repeated paging row is not accepted as complete data', async () => {
  const emptyFailure = fixture({}, { response: () => new Response('null', { status: 200, headers: { 'Content-Type': 'application/json' } }) });
  await assert.rejects(emptyFailure.load(now()), /could not be read/);
  const repeated = fixture({}, { response: () => new Response(JSON.stringify([meal(1)]), { status: 200, headers: { 'Content-Type': 'application/json' } }) });
  await assert.rejects(repeated.load(now()), /changed while loading/);
});

test('invalid paging keys are rejected before becoming raw query filters', async () => {
  for (const row of [{ ...meal(1), id: 'uuid),id.gt.0' }, { ...meal(1), logged_at: '2026-10-10T12:00:00Z),id.gt.0' }]) {
    const f = fixture({}, { response: () => new Response(JSON.stringify([row]), { status: 200, headers: { 'Content-Type': 'application/json' } }) });
    await assert.rejects(f.load(now()), /invalid paging key/);
    assert.ok(f.requests.every(request => !request.params.has('or')));
  }
});

test('missing configuration, invalid now and missing/failed sessions never read records', async () => {
  await assert.rejects(loader(null)(now()), /not configured/);
  const invalid = fixture();
  await assert.rejects(invalid.load(new Date('invalid')), /valid reference time/);
  assert.equal(invalid.authCalls, 0);
  const missing = fixture({}, { session: () => ({ data: { session: null }, error: null }) });
  await assert.rejects(missing.load(now()), /Sign in/);
  assert.equal(missing.requests.length, 0);
  const failed = fixture({}, { session: () => ({ data: { session: null }, error: { message: 'Synthetic auth failure' } }) });
  await assert.rejects(failed.load(now()), /Synthetic auth failure/);
  assert.equal(failed.requests.length, 0);
});

test('account changes reject finished reads and every page retains the original owner filter', async () => {
  const f = fixture({ meals: [meal(1)] }, { session: calls => ({ data: { session: { user: { id: calls === 1 ? userId : otherUserId } } }, error: null }) });
  await assert.rejects(f.load(now()), /account changed/);
  assert.ok(f.requests.every(request => request.params.get('user_id') === 'eq.' + userId));
});

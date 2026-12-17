import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { Buffer } from 'node:buffer';
import { PGlite } from '@electric-sql/pglite';
import { syntheticHealthConsent } from './helpers/health-consent.mjs';

test('wellness data uses private preferences and explicit versioned progress', async t => {
  const db = new PGlite();
  const alice = randomUUID(), bob = randomUUID(), planId = randomUUID(), structuredId = randomUUID();
  async function as(user, fn, role = 'authenticated') {
    await db.exec('set role ' + role);
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user ?? '']);
    try { return await fn(); } finally { await db.exec('reset role'); }
  }
  const profile = (user, patch) => as(user, async () =>
    (await db.query('select to_jsonb(public.save_wellness_profile($1::jsonb)) as row', [JSON.stringify(patch)])).rows[0].row);
  const sleep = (user, date, hours, quality = null) => as(user, async () =>
    (await db.query('select to_jsonb(public.save_sleep($1,$2,$3)) as row', [date,hours,quality])).rows[0].row);
  const progress = (user, id, version, index, status = 'done', date = '2026-10-09') => as(user, async () =>
    (await db.query('select to_jsonb(public.save_plan_progress($1,$2,$3,$4,$5)) as row', [id,version,index,status,date])).rows[0].row);
  const clear = (user, id, version, index) => as(user, () => db.query('select public.clear_plan_progress($1,$2,$3)', [id,version,index]));
  const plan = (id, version, title = 'TEST manual walk') => as(alice, () =>
    db.query('select public.save_plan($1,$2,$3,$4,$5)', [id,title,'workout','TEST comfortable walk',version]));
  const count = async table => (await db.query('select count(*)::int as n from public.' + table)).rows[0].n;
  try {
    await db.exec("create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$; grant usage on schema auth to authenticated,anon,service_role; grant execute on function auth.uid() to authenticated,anon,service_role;");
    for (const user of [alice,bob]) await db.query('insert into auth.users values($1)', [user]);
    const migrations = new URL('../../backend/supabase/migrations/', import.meta.url);
    for (const filename of fs.readdirSync(migrations).filter(f => f.endsWith('.sql')).sort()) {
      await db.exec(fs.readFileSync(new URL(filename,migrations),'utf8'));
    }
    await t.test('profile patches preserve unrelated onboarding and sleep preferences, retries keep receipt', async () => {
      const first = await profile(alice,{goal:'TEST establish a comfortable habit',allergies:'TEST synthetic none',considerations:syntheticHealthConsent,onboarding_completed_at:'2026-10-09T15:00:00Z'});
      const target = await profile(alice,{sleep_target_hours:7.5});
      assert.equal(target.goal,first.goal);
      assert.equal(target.onboarding_completed_at,first.onboarding_completed_at);
      assert.equal(target.sleep_target_hours,7.5);
      assert.deepEqual(await profile(alice,{sleep_target_hours:7.5}),target);
      const renamed = await profile(alice,{assistant_name:'TEST Coach'});
      assert.equal(renamed.sleep_target_hours,7.5);
      const cleared = await profile(alice,{allergies:null});
      assert.equal(cleared.allergies,null);
      assert.equal(cleared.goal,first.goal);
      assert.equal(await count('wellness_profiles'),1);
    });
    await t.test('profiles reject unknown fields and bounds and do not expose another user', async () => {
      await assert.rejects(profile(alice,{user_id:bob}),{code:'22023'});
      await assert.rejects(profile(alice,{goal:'x'.repeat(2001)}),{code:'23514'});
      await assert.rejects(profile(alice,{assistant_name:'x'.repeat(81)}),{code:'23514'});
      await assert.rejects(profile(alice,{sleep_target_hours:24.1}),{code:'23514'});
      await assert.rejects(profile(alice,{available_minutes:0}),{code:'23514'});
      await as(bob,async () => {
        assert.equal(await count('wellness_profiles'),0);
        assert.equal((await db.query("update public.wellness_profiles set goal='FORGED' where user_id=$1 returning *",[alice])).rows.length,0);
        await assert.rejects(db.query('insert into public.wellness_profiles(user_id,goal) values($1,$2)',[alice,'FORGED']),{code:'42501'});
      });
      await as(null, () => assert.rejects(db.query("select public.save_wellness_profile('{}')"),{code:'42501'}),'anon');
    });
    await t.test('new meal and local-clock preferences round trip and survive old-client patches', async () => {
      const before = await profile(alice,{});
      assert.equal(before.cuisine_preferences,null);
      assert.equal(before.meals_per_day,null);
      assert.equal(before.usual_bedtime,null);
      assert.equal(before.usual_wake_time,null);
      const patch = {cuisine_preferences:'Chinese\nJapanese',meals_per_day:3,usual_bedtime:'23:45',usual_wake_time:'07:15'};
      const saved = await profile(alice,patch);
      for (const [key,value] of Object.entries(patch)) assert.equal(saved[key],value);
      assert.equal(saved.goal,before.goal);
      const changed = await profile(alice,{sleep_target_hours:8});
      for (const [key,value] of Object.entries(patch)) assert.equal(changed[key],value);
      assert.deepEqual(await profile(alice,{sleep_target_hours:8}),changed);
      const cleared = await profile(alice,{usual_bedtime:null});
      assert.equal(cleared.usual_bedtime,null);
      assert.equal(cleared.usual_wake_time,'07:15');
      assert.equal(cleared.meals_per_day,3);
      for (const count of [1,6]) assert.equal((await profile(alice,{meals_per_day:count})).meals_per_day,count);
      for (const time of ['00:00','23:59']) assert.equal((await profile(alice,{usual_bedtime:time})).usual_bedtime,time);
      assert.equal(await count('sleep_records'),0);
      assert.equal(await count('meals'),0);
    });
    await t.test('new preference validation rejects malformed clocks, counts and JSON coercions', async () => {
      for (const key of ['usual_bedtime','usual_wake_time']) {
        for (const value of ['24:00','23:60','7:00','07:00:00','07:00Z','07:00\n','', ' 07:00']) {
          await assert.rejects(profile(alice,{[key]:value}),{code:'23514'});
        }
        for (const value of [715,{},[],true]) await assert.rejects(profile(alice,{[key]:value}),{code:'22023'});
      }
      for (const value of [0,7]) await assert.rejects(profile(alice,{meals_per_day:value}),{code:'23514'});
      for (const value of [2.5,'3','5+',{},true]) await assert.rejects(profile(alice,{meals_per_day:value}),{code:'22023'});
      await assert.rejects(profile(alice,{cuisine_preferences:'x'.repeat(2001)}),{code:'23514'});
      await assert.rejects(profile(alice,{cuisine_preferences:['Chinese']}),{code:'22023'});
      await as(alice,async () => {
        await assert.rejects(db.query("update public.wellness_profiles set usual_bedtime='24:00'"),{code:'23514'});
        await assert.rejects(db.query('update public.wellness_profiles set meals_per_day=0'),{code:'23514'});
        await assert.rejects(db.query('update public.wellness_profiles set user_id=$1',[bob]),{code:'42501'});
      });
      await as(bob,async () => {
        assert.equal(await count('wellness_profiles'),0);
        assert.equal((await db.query("update public.wellness_profiles set cuisine_preferences='FORGED',usual_wake_time='00:00' where user_id=$1 returning *",[alice])).rows.length,0);
      });
      const cleared = await profile(alice,{cuisine_preferences:null,meals_per_day:null,usual_bedtime:null,usual_wake_time:null});
      for (const key of ['cuisine_preferences','meals_per_day','usual_bedtime','usual_wake_time']) assert.equal(cleared[key],null);
    });
    await t.test('sleep saves one editable receipt per local date and checks bounds', async () => {
      const first = await sleep(alice,'2026-10-08',7.5,4);
      assert.deepEqual(await sleep(alice,'2026-10-08',7.5,4),first);
      const changed = await sleep(alice,'2026-10-08',8,5);
      assert.equal(changed.id,first.id);
      assert.equal(changed.hours,8);
      assert.equal(await count('sleep_records'),1);
      await assert.rejects(sleep(alice,'2026-10-09',24.1),{code:'23514'});
      await assert.rejects(sleep(alice,'2026-10-09',-1),{code:'23514'});
      await assert.rejects(sleep(alice,'2026-10-09',8,6),{code:'23514'});
      await assert.rejects(sleep(alice,'2200-01-01',8),{code:'23514'});
      await as(bob,async () => {
        assert.equal(await count('sleep_records'),0);
        assert.equal((await db.query('update public.sleep_records set hours=1 where id=$1 returning *',[first.id])).rows.length,0);
        await assert.rejects(db.query('insert into public.sleep_records(user_id,local_date,hours) values($1,$2,$3)',[alice,'2026-10-09',9]),{code:'42501'});
      });
    });
    await t.test('explicit progress records a trusted manual item without inventing activity, meal or reward logs', async () => {
      await plan(planId,0);
      const saved = await progress(alice,planId,1,0);
      assert.equal(saved.item_label,'TEST manual walk');
      assert.deepEqual(await progress(alice,planId,1,0),saved);
      assert.equal(await count('plan_progress'),1);
      assert.equal(await count('activities'),0);
      assert.equal(await count('meals'),0);
      assert.equal(await count('reward_ledger'),0);
      await assert.rejects(progress(alice,planId,1,1),{code:'22023'});
      await assert.rejects(progress(alice,planId,1,-1),{code:'22023'});
      await assert.rejects(progress(alice,planId,1,0,'unknown'),{code:'23514'});
      const partial = await progress(alice,planId,1,0,'partial','2026-10-08');
      assert.equal(partial.id,saved.id);
      assert.equal(partial.status,'partial');
      assert.equal(partial.local_date,'2026-10-08');
    });
    await t.test('progress cannot forge another user, plan ownership, label or item index', async () => {
      await assert.rejects(progress(bob,planId,1,0),{code:'42501'});
      await assert.rejects(progress(alice,randomUUID(),1,0),{code:'42501'});
      await as(bob,async () => assert.equal(await count('plan_progress'),0));
      await as(alice,async () => {
        await assert.rejects(db.query("update public.plan_progress set item_label='FORGED' where plan_id=$1",[planId]),{code:'42501'});
        await assert.rejects(db.query('update public.plan_progress set user_id=$1 where plan_id=$2',[bob,planId]),{code:'42501'});
        await assert.rejects(db.query("insert into public.plan_progress(plan_id,plan_version,item_index,status,local_date) values($1,1,42,'done','2026-10-09')",[planId]),{code:'22023'});
      });
      await assert.rejects(clear(bob,planId,1,0),{code:'42501'});
    });
    await t.test('new plan versions preserve old progress and stale edits fail while exact retries succeed', async () => {
      const before = await progress(alice,planId,1,0,'partial','2026-10-08');
      await plan(planId,1,'TEST revised walk');
      assert.deepEqual(await progress(alice,planId,1,0,'partial','2026-10-08'),before);
      await assert.rejects(progress(alice,planId,1,0,'done'),{code:'40001'});
      await assert.rejects(clear(alice,planId,1,0),{code:'40001'});
      await as(alice, () => assert.rejects(db.query("update public.plan_progress set status='done' where plan_id=$1 and plan_version=1",[planId]),{code:'40001'}));
      const current = await progress(alice,planId,2,0,'skipped');
      assert.equal(current.item_label,'TEST revised walk');
      assert.equal(await count('plan_progress'),2);
      await clear(alice,planId,2,0);
      await clear(alice,planId,2,0);
      assert.equal(await count('plan_progress'),1);
      assert.equal((await db.query('select status from public.plan_progress where plan_id=$1',[planId])).rows[0].status,'partial');
    });
    await t.test('structured items are checked against the saved snapshot and status clearing is isolated', async () => {
      await plan(structuredId,0,'TEST structured walk');
      // Synthetic service fixture; snapshot trigger runs exactly as it does for confirmed AI edits.
      await db.query("select set_config('request.jwt.claim.sub',$1,false)",[alice]);
      const structure = {schema_version:1,period:'Two days',time_commitment:'10 minutes',expectations:'Comfortable habits',
        items:[{label:'TEST Day one',day:'Day 1',details:'Comfortable walk',minutes:10},{label:'TEST Rest',day:'Day 2',details:'Take a rest if useful',minutes:0}]};
      await db.query('update public.plans set structured_payload=$1::jsonb where id=$2',[JSON.stringify(structure),structuredId]);
      const rest = await progress(alice,structuredId,2,1);
      assert.equal(rest.item_label,'TEST Rest');
      await assert.rejects(progress(alice,structuredId,2,2),{code:'22023'});
      await clear(alice,structuredId,2,1);
      assert.equal(await count('plan_progress'),1);
      assert.equal(await count('activities'),0);
    });
    await t.test('all exposed wellness tables have ownership RLS and functions are invoker-only', async () => {
      const rows = (await db.query("select relname,relrowsecurity from pg_class where oid in ('public.wellness_profiles'::regclass,'public.sleep_records'::regclass,'public.plan_progress'::regclass)")).rows;
      assert.equal(rows.length,3);
      assert.ok(rows.every(row => row.relrowsecurity));
      const functions = (await db.query("select proname,prosecdef from pg_proc where proname in ('save_wellness_profile','save_sleep','save_plan_progress','clear_plan_progress','touch_wellness_record','validate_plan_progress')")).rows;
      assert.equal(functions.length,6);
      assert.ok(functions.every(row => !row.prosecdef));
      await as(null,async () => {
        await assert.rejects(db.query('select * from public.sleep_records'),{code:'42501'});
        await assert.rejects(db.query('select * from public.plan_progress'),{code:'42501'});
      },'anon');
    });
  } finally { await db.close(); }
});

test('Journal API loads the full local calendar month across pages and DST boundaries', async () => {
  const ts = await import('typescript');
  const previousTimezone = process.env.TZ;
  process.env.TZ = 'America/Toronto';
  const pages = [];
  let failSecondPage = false;
  const meals = [
    {id:'before',logged_at:'2026-11-01T03:59:59.999Z'},
    ...Array.from({length:503},(_,index) => ({id:String(index).padStart(4,'0'),logged_at:'2026-11-15T17:00:00Z'})),
    {id:'start',logged_at:'2026-11-01T04:00:00.000Z'},
    {id:'last',logged_at:'2026-12-01T04:59:59.999Z'},
    {id:'after',logged_at:'2026-12-01T05:00:00.000Z'},
  ];
  const tables = {
    meals, activities:[], check_ins:[{day:'2026-11-01',energy:3}],
    sleep_records:[{id:'sleep',local_date:'2026-11-30',hours:8}],
    plan_progress:[{id:'progress',local_date:'2026-11-15',status:'partial'}],
  };
  const mock = {from(table) {
    const filters = [], orders = [];
    const query = {
      select() { return query; },
      order(column,{ascending=true}={}) { orders.push({column,ascending}); return query; },
      gte(column,value) { filters.push([column,'gte',value]); return query; },
      lt(column,value) { filters.push([column,'lt',value]); return query; },
      range(from,to) {
        pages.push({table,from,to,filters});
        if (failSecondPage && table==='meals' && from===500) return Promise.resolve({data:null,error:{message:'Synthetic second page failure'}});
        const rows = [...tables[table]].filter(row => filters.every(([column,op,value]) => op==='gte' ? row[column]>=value : row[column]<value));
        rows.sort((a,b) => { for (const {column,ascending} of orders) { const comparison = String(a[column]).localeCompare(String(b[column])); if (comparison) return ascending ? comparison : -comparison; } return 0; });
        return Promise.resolve({data:rows.slice(from,to+1),error:null});
      },
    };
    return query;
  }};
  globalThis.__wellnessTestClient = mock;
  try {
    const source = fs.readFileSync(new URL('../src/lib/wellness.ts',import.meta.url),'utf8')
      .replace("import { supabase } from './supabase';","const supabase = globalThis.__wellnessTestClient;");
    const js = ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
    const api = await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
    const month = await api.loadJournalMonth(2026,11);
    assert.equal(month.meals.length,505);
    assert.ok(month.meals.some(row => row.id==='start'));
    assert.ok(month.meals.some(row => row.id==='last'));
    assert.ok(!month.meals.some(row => ['before','after'].includes(row.id)));
    assert.deepEqual(pages.filter(row => row.table==='meals').map(row => [row.from,row.to]),[[0,499],[500,999]]);
    const bounds = pages.find(row => row.table==='meals').filters;
    assert.deepEqual(bounds,[['logged_at','gte','2026-11-01T04:00:00.000Z'],['logged_at','lt','2026-12-01T05:00:00.000Z']]);
    assert.equal(month.sleep[0].local_date,'2026-11-30');
    assert.equal(month.checkIns[0].day,'2026-11-01');
    assert.equal(month.progress[0].status,'partial');
    await assert.rejects(api.loadJournalMonth(2026,13),/valid calendar month/);
    failSecondPage=true;
    await assert.rejects(api.loadJournalMonth(2026,11),/Synthetic second page failure/);
  } finally {
    delete globalThis.__wellnessTestClient;
    if (previousTimezone===undefined) delete process.env.TZ;
    else process.env.TZ=previousTimezone;
  }
});

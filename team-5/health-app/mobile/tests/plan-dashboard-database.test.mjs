import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

test('daily plan schedules, meal edits and removal preserve ownership and history', async t => {
  const db = new PGlite();
  const alice = randomUUID(), bob = randomUUID();
  const structure = () => ({schema_version:1,period:'Two chosen days',time_commitment:'Two meals',expectations:'A flexible synthetic menu',items:[
    {label:'Synthetic lentil bowl',day:'Day 1 · Lunch',details:'1. Rinse the lentils.\n2. Cook until tender.\n3. Serve with vegetables.',minutes:25},
    {label:'Synthetic restaurant meal',day:'Day 2 · Dinner',details:'Eating out; choose a meal at the restaurant.',minutes:null},
  ]});
  async function as(user, fn, role = 'authenticated') {
    await db.exec('set role ' + role);
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user ?? '']);
    try { return await fn(); } finally { await db.exec('reset role'); }
  }
  const saveMeal = (id, version=0, payload=structure(), user=alice, title='Synthetic meal plan', instructions='Flexible meals.') => as(user, () =>
    db.query('select public.save_meal_plan($1,$2,$3,$4,$5::jsonb)',[id,title,instructions,version,JSON.stringify(payload)]));
  const schedule = (id, version, dates, user=alice) => as(user, () =>
    db.query('select public.save_plan_schedule($1,$2,$3::jsonb)',[id,version,JSON.stringify(dates)]));
  const remove = (id, version, user=alice) => as(user, () => db.query('select public.remove_plan($1,$2)',[id,version]));
  const snapshot = async id => (await db.query('select * from public.plans where id=$1',[id])).rows[0];
  const schedules = async id => (await db.query('select plan_id,plan_version,item_index,user_id,local_date::text as local_date from public.plan_item_schedule where plan_id=$1 order by plan_version,item_index',[id])).rows;
  const versions = async id => (await db.query('select * from public.plan_versions where plan_id=$1 order by version',[id])).rows;
  const count = async table => (await db.query('select count(*)::int n from public.'+table)).rows[0].n;
  const change = (id, before=null) => ({plan_id:id,expected_version:before?.version??0,title:'Synthetic adjusted meals',kind:'meal',instructions:'Updated meal choices.',structured_payload:structure(),before});
  async function seedDraft(changes) {
    const id=randomUUID(), turn=randomUUID();
    await as(null,async()=>{
      await db.query("insert into public.coach_turns(id,user_id,user_message,status,assistant_message) values($1,$2,'Synthetic request','completed','Synthetic review')",[turn,alice]);
      await db.query("insert into public.coach_proposals(id,user_id,turn_id,summary,rationale,scope,changes) values($1,$2,$3,'Synthetic menu','User requested','Two days',$4::jsonb)",[id,alice,turn,JSON.stringify(changes)]);
      await db.query('update public.coach_turns set proposal_id=$1 where id=$2',[id,turn]);
    },'service_role');
    return id;
  }
  const accept = id => as(alice,async()=>(await db.query('select public.accept_coach_proposal($1) result',[id])).rows[0].result);
  try {
    await db.exec("create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$; grant usage on schema auth to authenticated,anon,service_role; grant execute on function auth.uid() to authenticated,anon,service_role;");
    await db.query('insert into auth.users values($1),($2)',[alice,bob]);
    const migrations = new URL('../../backend/supabase/migrations/',import.meta.url);
    for(const file of fs.readdirSync(migrations).filter(file=>file.endsWith('.sql')).sort()) await db.exec(fs.readFileSync(new URL(file,migrations),'utf8'));

    await t.test('new public endpoints are invoker-only and anonymous or unsigned callers cannot execute writes',async()=>{
      const functions=(await db.query("select n.nspname,p.proname,p.prosecdef,p.proconfig from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private') and p.proname in ('save_meal_plan','save_plan_schedule','remove_plan')")).rows;
      assert.equal(functions.length,6);
      for(const fn of functions){assert.equal(fn.prosecdef,fn.nspname==='private');assert.deepEqual(fn.proconfig,['search_path=""']);}
      const privateAccess=(await db.query("select p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='private' and has_function_privilege('authenticated',p.oid,'EXECUTE') order by p.proname")).rows;
      assert.deepEqual(privateAccess.map(row=>row.proname),['accept_edited_coach_proposal','add_shopping_items','delete_body_record','delete_coach_session','delete_food_entry','delete_shopping_item','delete_workout_routine','enqueue_product_analytics','export_account_data','finish_workout_session','finish_workout_session_with_progress','get_product_analytics_consent','get_product_analytics_consent_v2','log_food_entry','log_photo_meal','record_product_analytics_v2','record_workout_feedback','register_push_device_confirmed','remove_plan','save_body_record','save_custom_food','save_meal_plan','save_nutrition_target','save_plan_schedule','save_workout_routine','set_product_analytics_consent','set_product_analytics_consent_v2','set_shopping_item_checked']);
      assert.equal((await db.query("select relrowsecurity from pg_class where oid='public.plan_item_schedule'::regclass")).rows[0].relrowsecurity,true);
      for(const role of ['anon','authenticated']) await as(null,async()=>{
        await assert.rejects(db.query('select public.save_meal_plan($1,$2,$3,0,$4::jsonb)',[randomUUID(),'Test','Test',JSON.stringify(structure())]),{code:'42501'});
        await assert.rejects(db.query('select public.remove_plan($1,1)',[randomUUID()]),{code:'42501'});
        await assert.rejects(db.query("select public.save_plan_schedule($1,1,'[]')",[randomUUID()]),{code:'42501'});
      },role);
      await as(null,()=>assert.rejects(db.query('select * from public.plan_item_schedule'),{code:'42501'}),'anon');
    });
    await t.test('structured meal saves are versioned and idempotent, with recipe steps retained and no actual logs created',async()=>{
      const id=randomUUID(), original=structure();
      const totals={activities:await count('activities'),meals:await count('meals'),rewards:await count('reward_ledger')};
      await saveMeal(id);await saveMeal(id);
      assert.equal((await snapshot(id)).version,1);
      const edited=structure();edited.items[0].details='1. Prepare vegetables.\n2. Steam until tender.';
      await saveMeal(id,1,edited);await saveMeal(id,1,edited);
      assert.equal((await snapshot(id)).version,2);
      assert.deepEqual((await versions(id)).map(row=>row.structured_payload),[original,edited]);
      await assert.rejects(saveMeal(id,1,original),{code:'40001'});
      assert.deepEqual({activities:await count('activities'),meals:await count('meals'),rewards:await count('reward_ledger')},totals);
    });
    await t.test('meal endpoints reject malformed payloads, oversized raw input and exercise prescriptions',async()=>{
      const total=await count('plans');
      for(const bad of [null,[],{}, {...structure(),schema_version:2}, {...structure(),items:[]}, {...structure(),items:Array(31).fill(structure().items[0])}]) await assert.rejects(saveMeal(randomUUID(),0,bad),{code:'22023'});
      const exercised=structure();exercised.items[0].exercise={exercise_id:'bodyweight_squat',catalog_version:'2026-10-09.1',sets:3,reps:8,rest_seconds:60,load_kg:null,side:'both'};
      await assert.rejects(saveMeal(randomUUID(),0,exercised),{code:'22023'});
      for(const title of ['', ' ', 'x'.repeat(121), 'x'+' '.repeat(120)]) await assert.rejects(saveMeal(randomUUID(),0,structure(),alice,title),{code:'22023'});
      for(const instructions of ['', ' ', 'x'.repeat(10001), 'x'+' '.repeat(10000)]) await assert.rejects(saveMeal(randomUUID(),0,structure(),alice,'Test',instructions),{code:'22023'});
      await assert.rejects(saveMeal(randomUUID(),-1),{code:'22023'});
      await assert.rejects(saveMeal(null),{code:'22023'});
      assert.equal(await count('plans'),total);
      const workout=randomUUID();
      await as(alice,()=>db.query('select public.save_plan($1,$2,$3,$4,0)',[workout,'Synthetic walk','workout','Comfortable walk']));
      await assert.rejects(saveMeal(workout,1),{code:'40001'});
      assert.equal((await snapshot(workout)).kind,'workout');
    });
    await t.test('plan and schedule ownership holds through public and private endpoints, and direct schedule mutations are revoked',async()=>{
      const id=randomUUID();await saveMeal(id);await schedule(id,1,['2026-10-11','2026-10-12']);
      await as(bob,async()=>{
        assert.equal((await db.query('select * from public.plans where id=$1',[id])).rows.length,0);
        assert.equal((await versions(id)).length,0);
        assert.equal((await schedules(id)).length,0);
        await assert.rejects(db.query('select private.remove_plan($1,1)',[id]),{code:'40001'});
      });
      await assert.rejects(saveMeal(id,1,structure(),bob),{code:'40001'});
      await assert.rejects(saveMeal(id,0,structure(),bob),{code:'40001'});
      await assert.rejects(schedule(id,1,['2026-10-11','2026-10-12'],bob),{code:'40001'});
      await assert.rejects(remove(id,1,bob),{code:'40001'});
      await as(alice,async()=>{
        await assert.rejects(db.query('insert into public.plan_item_schedule values($1,1,0,$2,$3)',[id,alice,'2026-10-13']),{code:'42501'});
        await assert.rejects(db.query('update public.plan_item_schedule set local_date=$1 where plan_id=$2',['2026-10-13',id]),{code:'42501'});
        await assert.rejects(db.query('delete from public.plan_item_schedule where plan_id=$1',[id]),{code:'42501'});
        await assert.rejects(db.query('update public.plans set deleted_at=now() where id=$1',[id]),{code:'42501'});
      });
      assert.equal((await snapshot(id)).version,2);
      assert.deepEqual((await snapshot(id)).structured_payload.items.map(item=>item.day),['2026-10-11','2026-10-12']);
      assert.equal((await schedules(id)).length,0,'new revisions store dates in their immutable payload');
    });
    await t.test('schedule validates every calendar date and failed replacements roll back the complete prior schedule',async()=>{
      const id=randomUUID();await saveMeal(id);await schedule(id,1,['2026-10-11','2026-10-12']);
      const before=await snapshot(id);
      for(const dates of [null,{},[],['2026-10-11'],['2026-10-11','2026-10-12','2026-10-13'],['2026-10-13',null],['2026-10-13',123],['2026-10-13','2026-02-30'],['2026-10-13','2026-13-01'],['2026-10-13','2026-1-01'],['2026-10-13','1899-12-31'],['2026-10-13','2101-01-01'],['2026-10-13','2026-10-12\n']]){
        await assert.rejects(schedule(id,2,dates),{code:'22023'});
        assert.deepEqual(await snapshot(id),before);
      }
      await schedule(id,2,['2024-02-29','2024-02-29']);
      await schedule(id,2,['2024-02-29','2024-02-29']);
      await schedule(id,3,['2024-02-29','2024-02-29']);
      assert.deepEqual((await snapshot(id)).structured_payload.items.map(item=>item.day),['2024-02-29','2024-02-29']);
      assert.equal((await snapshot(id)).version,3,'exact retry and no-op do not create extra revisions');
      assert.equal((await versions(id)).length,3);
    });
    await t.test('edits require a current version and preserve schedules tied to prior immutable items',async()=>{
      const id=randomUUID();await saveMeal(id);await schedule(id,1,['2026-10-11','2026-10-12']);
      await saveMeal(id,2,{...structure(),items:[structure().items[0]]});
      await assert.rejects(schedule(id,1,['2026-10-13','2026-10-14']),{code:'40001'});
      await assert.rejects(schedule(id,3,['2026-10-13','2026-10-14']),{code:'22023'});
      await schedule(id,3,['2026-10-13']);
      assert.deepEqual((await versions(id)).map(row=>row.structured_payload.items.map(item=>item.day)),[
        ['Day 1 · Lunch','Day 2 · Dinner'],['2026-10-11','2026-10-12'],['Day 1 · Lunch'],['2026-10-13']]);
    });
    await t.test('removal hides active plans while preserving owned progress, schedules, immutable snapshots and real logs',async()=>{
      const id=randomUUID();await saveMeal(id);await schedule(id,1,['2026-10-11','2026-10-12']);
      await as(alice,()=>db.query("select public.save_plan_progress($1,2,0,'done','2026-10-11')",[id]));
      const beforeProgress=(await db.query('select * from public.plan_progress where plan_id=$1',[id])).rows;
      const beforeSchedule=await schedules(id),beforeVersions=await versions(id);
      const realCounts={activities:await count('activities'),meals:await count('meals'),rewards:await count('reward_ledger')};
      await remove(id,2);const removed=await snapshot(id);await remove(id,2);
      assert.ok(removed.deleted_at);assert.equal(removed.version,3);assert.deepEqual(await snapshot(id),removed);
      await as(alice,async()=>{
        assert.equal((await db.query('select * from public.plans where id=$1',[id])).rows.length,0);
        assert.deepEqual((await db.query('select * from public.plan_progress where plan_id=$1',[id])).rows,beforeProgress);
        assert.deepEqual(await schedules(id),beforeSchedule);
        assert.deepEqual((await versions(id))[0],beforeVersions[0]);
        assert.equal((await versions(id)).length,3);
        await assert.rejects(db.query("select public.save_plan_progress($1,1,1,'done','2026-10-12')",[id]),{code:'42501'});
        await assert.rejects(db.query('select public.clear_plan_progress($1,1,0)',[id]),{code:'42501'});
      });
      await assert.rejects(schedule(id,3,['2026-10-11','2026-10-12']),{code:'40001'});
      await assert.rejects(remove(id,3),{code:'40001'});
      assert.deepEqual({activities:await count('activities'),meals:await count('meals'),rewards:await count('reward_ledger')},realCounts);
    });
    await t.test('stale removal never removes a newer edit and incorrect retry versions fail',async()=>{
      const id=randomUUID();await saveMeal(id);await saveMeal(id,1,structure(),alice,'Newer menu');
      await assert.rejects(remove(id,1),{code:'40001'});assert.equal((await snapshot(id)).deleted_at,null);
      await remove(id,2);await remove(id,2);
      await assert.rejects(remove(id,1),{code:'40001'});
      await assert.rejects(remove(id,0),{code:'22023'});
      await assert.rejects(remove(null,1),{code:'22023'});
      assert.equal((await snapshot(id)).version,3);
    });
    await t.test('legacy separate dates appear in the reviewed before card and old drafts cannot erase them',async()=>{
      const id=randomUUID();await saveMeal(id);
      const raw=await snapshot(id);
      await db.query("insert into public.plan_item_schedule values($1,1,0,$2,'2026-10-29'),($1,1,1,$2,'2026-10-30')",[id,alice]);
      const dates=await schedules(id),effective=structuredClone(raw);
      effective.structured_payload.items.forEach((item,index)=>{item.day=dates[index].local_date;});
      const stale=await seedDraft([change(id,raw)]);
      await assert.rejects(accept(stale),{code:'40001'},'raw dates were never the actual reviewed calendar');
      const adjusted=change(id,effective);adjusted.structured_payload=structuredClone(effective.structured_payload);adjusted.structured_payload.items[0].minutes=15;
      const proposal=await seedDraft([adjusted]);await accept(proposal);
      assert.deepEqual((await snapshot(id)).structured_payload.items.map(item=>item.day),['2026-10-29','2026-10-30']);
      assert.deepEqual(await schedules(id),dates,'legacy historical schedule remains unchanged');
      assert.deepEqual((await versions(id))[0].structured_payload,raw.structured_payload,'no history rewrite');
    });
    await t.test('schedule changes conflict with stale manual edits and AI confirmation in either operation order',async()=>{
      for(const first of ['schedule','manual','coach']){
        const id=randomUUID();await saveMeal(id);const before=await snapshot(id);
        const proposal=await seedDraft([change(id,before)]),days=['2026-10-29','2026-10-30'];
        if(first==='schedule'){
          await schedule(id,1,days);
          await assert.rejects(saveMeal(id,1,structure(),alice,'Other edit'),{code:'40001'});
          await assert.rejects(accept(proposal),{code:'40001'});
          await assert.rejects(schedule(id,1,['2026-10-30','2026-10-31']),{code:'40001'});
          await schedule(id,1,days);assert.equal((await snapshot(id)).version,2);
        }else{
          if(first==='manual')await saveMeal(id,1,structure(),alice,'Other edit');else await accept(proposal);
          await assert.rejects(schedule(id,1,days),{code:'40001'});
          assert.equal((await snapshot(id)).version,2);
        }
      }
    });
    await t.test('rescheduling legacy rows creates a canonical revision and preserves old completion',async()=>{
      const id=randomUUID();await saveMeal(id);
      await db.query("insert into public.plan_item_schedule values($1,1,0,$2,'2026-10-29'),($1,1,1,$2,'2026-10-30')",[id,alice]);
      await as(alice,()=>db.query("select public.save_plan_progress($1,1,0,'done','2026-10-29')",[id]));
      const originalDates=await schedules(id),progress=(await db.query('select * from public.plan_progress where plan_id=$1',[id])).rows;
      await schedule(id,1,['2026-10-29','2026-10-31']);
      assert.equal((await snapshot(id)).version,2);assert.deepEqual(await schedules(id),originalDates);
      assert.deepEqual((await db.query('select * from public.plan_progress where plan_id=$1',[id])).rows,progress);
      assert.deepEqual((await snapshot(id)).structured_payload.items.map(item=>item.day),['2026-10-29','2026-10-31']);
      await as(bob,()=>assert.rejects(db.query('select private.effective_plan_structure($1,1,$2::jsonb)',[id,JSON.stringify(structure())]),{code:'42501'}));
    });
    await t.test('deleted content cannot masquerade as a successful retry for legacy, workout or meal saves',async()=>{
      for(const kind of ['legacy','workout','meal']){
        const id=randomUUID();
        const save=version=>as(alice,()=>kind==='legacy'
          ?db.query('select public.save_plan($1,$2,$3,$4,$5)',[id,'Synthetic unchanged plan','workout','Unchanged instructions',version])
          :db.query(`select public.save_${kind}_plan($1,$2,$3,$4,$5::jsonb)`,[id,'Synthetic unchanged plan','Unchanged instructions',version,JSON.stringify(structure())]));
        await save(0);await remove(id,1);
        await assert.rejects(save(0),{code:'40001'});
        // Version 2 is the deletion snapshot, not proof that a version-1 content save succeeded.
        await assert.rejects(save(1),{code:'40001'});
        await assert.rejects(save(2),{code:'40001'});
        assert.equal((await snapshot(id)).version,2);assert.equal((await versions(id)).length,2);
      }
    });
    await t.test('stale and removed AI adjustments are rejected atomically even with a matching removed snapshot',async()=>{
      const id=randomUUID();await saveMeal(id);
      const before=await snapshot(id),newId=randomUUID();
      const stale=await seedDraft([change(newId),change(id,before)]);
      await remove(id,1);
      await assert.rejects(accept(stale),{code:'40001'});
      assert.equal(await snapshot(newId),undefined);
      const forged=await seedDraft([change(id,await snapshot(id))]);
      await assert.rejects(accept(forged),{code:'40001'});
      assert.equal((await snapshot(id)).version,2);
      for(const proposal of [stale,forged])assert.equal((await db.query('select status from public.coach_proposals where id=$1',[proposal])).rows[0].status,'pending');
    });
    await t.test('replayed accepted AI receipts remain historical after removal and cannot resurrect a plan',async()=>{
      const id=randomUUID(),proposal=await seedDraft([change(id)]);
      const receipt=await accept(proposal);assert.deepEqual(receipt,[{plan_id:id,version:1}]);
      await remove(id,1);assert.deepEqual(await accept(proposal),receipt);
      const reuse=await seedDraft([change(id)]);await assert.rejects(accept(reuse),{code:'40001'});
      assert.equal((await snapshot(id)).version,2);
      assert.ok((await snapshot(id)).deleted_at);
    });
  } finally { await db.close(); }
});

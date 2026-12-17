import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { syntheticHealthConsent } from './helpers/health-consent.mjs';

const set = (patch = {}) => ({ id: 'set-one', kind: 'working', reps: 8, weightKg: 20, durationSeconds: null, restSeconds: 90, completed: false, ...patch });
const exercise = (patch = {}) => ({ id: 'exercise-one', exerciseId: 'dumbbell_goblet_squat', catalogVersion: '2026-10-09.1', name: 'Synthetic squat', trainingMode: 'strength', note: '', activeSeconds: 0, energyReferenceId: null, sets: [set()], ...patch });

test('routine versions and completed session facts preserve ownership, retry safety and explicit completion', async t => {
  const db = new PGlite();
  const alice = randomUUID(), bob = randomUUID(), routine = randomUUID(), workoutPlan = randomUUID(), mealPlan = randomUUID();
  const now = new Date(), started = new Date(now.getTime() - 3600000).toISOString(), finished = new Date(now.getTime() - 1000).toISOString();
  async function as(user, fn, role = 'authenticated', anonymous = false) {
    await db.exec(`set role ${role}`);
    await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)", [user ?? '', JSON.stringify({ sub: user, is_anonymous: anonymous })]);
    try { return await fn(); } finally { await db.exec('reset role'); }
  }
  const save = (id = routine, version = 0, rows = [exercise()], title = 'Synthetic routine', user = alice, note = '') => as(user, async () => (await db.query('select public.save_workout_routine($1,$2,$3,$4,$5) result', [id, title, note, JSON.stringify(rows), version])).rows[0].result);
  const remove = (id, version, user = alice) => as(user, async () => (await db.query('select public.delete_workout_routine($1,$2) result', [id, version])).rows[0].result);
  const finish = (id, patch = {}, user = alice, anonymous = false) => {
    const data = { routineId: routine, routineVersion: 1, planId: null, planVersion: null, title: 'Synthetic workout', note: '', started, finished, active: 1800, mass: 70, energyConfirmed: true, exercises: [exercise({ activeSeconds: 120, sets: [set({ completed: true })] })], confirmed: true, ...patch };
    return as(user, async () => (await db.query('select public.finish_workout_session($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) result', [id, data.routineId, data.routineVersion, data.planId, data.planVersion, data.title, data.note, data.started, data.finished, data.active, data.mass, data.energyConfirmed, JSON.stringify(data.exercises), data.confirmed])).rows[0].result, 'authenticated', anonymous);
  };
  try {
    await db.exec("create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to anon,authenticated,service_role;grant execute on function auth.uid() to anon,authenticated,service_role;");
    await db.query('insert into auth.users values($1),($2)', [alice, bob]);
    const migrations = new URL('../../backend/supabase/migrations/', import.meta.url);
    for (const file of fs.readdirSync(migrations).filter(file => file.endsWith('.sql')).sort()) await db.exec(fs.readFileSync(new URL(file, migrations), 'utf8'));
    for (const owner of [alice,bob]) await as(owner,()=>db.query('select public.save_wellness_profile($1)',[JSON.stringify({considerations:syntheticHealthConsent})]));

    await t.test('tables are owner-readable only; direct writes and anonymous RPCs are denied', async () => {
      for (const name of ['workout_routines', 'workout_routine_versions', 'workout_sessions']) {
        assert.equal((await db.query('select relrowsecurity from pg_class where oid=$1::regclass', [`public.${name}`])).rows[0].relrowsecurity, true);
        for (const action of ['insert', 'update', 'delete']) assert.equal((await db.query('select has_table_privilege(\'authenticated\',$1,$2) allowed', [`public.${name}`, action])).rows[0].allowed, false);
        await as(null, () => assert.rejects(db.query(`select * from public.${name}`), { code: '42501' }), 'anon');
      }
      await as(null, () => assert.rejects(db.query('select public.delete_workout_routine($1,1)', [routine]), { code: '42501' }), 'anon');
      await as(alice, () => assert.rejects(db.query('select public.save_workout_routine($1,\'Test\',\'\',$2,0)', [randomUUID(), JSON.stringify([exercise()])]), { code: '42501' }), 'authenticated', true);
      const functions = (await db.query("select n.nspname,p.prosecdef,p.proconfig from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.proname in ('save_workout_routine','delete_workout_routine','finish_workout_session','finish_workout_session_with_progress')")).rows;
      assert.equal(functions.length, 8);
      for (const fn of functions) { assert.equal(fn.prosecdef, fn.nspname === 'private'); assert.deepEqual(fn.proconfig, ['search_path=""']); }
      const linkedGrants = (await db.query("select n.nspname,has_function_privilege('anon',p.oid,'EXECUTE') anon,has_function_privilege('authenticated',p.oid,'EXECUTE') authenticated,has_function_privilege('service_role',p.oid,'EXECUTE') service from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.proname='finish_workout_session_with_progress' order by n.nspname")).rows;
      assert.deepEqual(linkedGrants, [{ nspname: 'private', anon: false, authenticated: true, service: false }, { nspname: 'public', anon: false, authenticated: true, service: false }]);
      for (const [role, user, anonymous] of [['anon', null, false], ['authenticated', null, false], ['authenticated', alice, true]]) {
        await as(user, () => assert.rejects(db.query('select public.finish_workout_session_with_progress(null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null)'), { code: '42501' }), role, anonymous);
      }
    });

    await t.test('create/edit retry idempotently and keep immutable previous versions', async () => {
      const one = await save();
      assert.equal(one.version, 1); assert.equal(one.user_id, alice); assert.deepEqual(await save(), one);
      const two = await save(routine, 1, [exercise({ sets: [set({ weightKg: 25 })] })], 'Edited routine', alice, 'Edited note');
      assert.equal(two.version, 2); assert.deepEqual(await save(routine, 1, two.exercises, two.title, alice, two.note), two);
      await assert.rejects(save(routine, 1), { code: '40001' });
      await assert.rejects(save(routine, 2, [exercise()], 'Other user', bob), { code: '40001' });
      assert.equal((await db.query('select count(*)::int n from public.workout_routine_versions where routine_id=$1', [routine])).rows[0].n, 2);
      assert.equal((await db.query('select exercises from public.workout_routine_versions where routine_id=$1 and version=1', [routine])).rows[0].exercises[0].sets[0].weightKg, 20);
      await as(bob, async () => assert.equal((await db.query('select count(*)::int n from public.workout_routines')).rows[0].n, 0));
      await as(alice, async () => assert.equal((await db.query('select count(*)::int n from public.workout_routines')).rows[0].n, 0), 'authenticated', true);
    });

    await t.test('strict bounds, unique row IDs, supported catalog and distinct set metrics are required', async () => {
      const badRows = [[], Array.from({ length: 31 }, (_, i) => exercise({ id: `row-${i}` })), [exercise(), exercise()], [exercise({ activeSeconds: 1 })], [exercise({ trainingMode: 'cardio' })], [exercise({ exerciseId: 'unknown' })], [exercise({ catalogVersion: 'future' })], [exercise({ energyReferenceId: 'met_2024_17355' })], [exercise({ unexpected: true })], [exercise({ sets: [set(), set()] })], [exercise({ sets: Array.from({ length: 21 }, (_, i) => set({ id: `set-${i}` })) })], [exercise({ note: 'x'.repeat(1001) })]];
      for (const patch of [{ reps: 0 }, { reps: 101 }, { reps: 1.5 }, { reps: null }, { durationSeconds: 10 }, { reps: null, durationSeconds: 10 }, { weightKg: 500.01 }, { weightKg: 1.001 }, { restSeconds: 601 }, { completed: true }, { completed: 'true' }, { id: 'with spaces' }]) badRows.push([exercise({ sets: [set(patch)] })]);
      for (const rows of badRows) await assert.rejects(save(randomUUID(), 0, rows), { code: '22023' });
      const generic = exercise({ exerciseId: null, catalogVersion: null, name: 'Synthetic mobility', trainingMode: 'mobility', sets: [set({ reps: null, weightKg: null, durationSeconds: 30 })] });
      assert.equal((await save(randomUUID(), 0, [generic])).exercises[0].sets[0].durationSeconds, 30);
      const zero = exercise({ sets: [set({ weightKg: 0, restSeconds: 0 })] });
      assert.equal((await save(randomUUID(), 0, [zero])).exercises[0].sets[0].weightKg, 0);
    });

    const sessionId = randomUUID();
    await t.test('explicit partial finish creates one activity with exact completed-set facts; no plan checkbox mutation', async () => {
      await assert.rejects(finish(sessionId, { confirmed: false }), { code: '22023' });
      await assert.rejects(finish(sessionId, { exercises: [exercise()] }), { code: '22023' });
      await assert.rejects(finish(sessionId, {}, alice, true), { code: '42501' });
      const rows = [exercise({ activeSeconds: 120, sets: [set({ id: 'warm', kind: 'warmup', weightKg: 10, completed: true }), set({ id: 'work', completed: true }), set({ id: 'skipped' })] })];
      const receipt = await finish(sessionId, { exercises: rows });
      assert.equal(receipt.activity_id, sessionId); assert.equal(receipt.routine_version, 1); assert.equal(receipt.summary.completedSets, 2); assert.equal(receipt.summary.completedWorkingSets, 1); assert.equal(receipt.summary.completedWarmupSets, 1); assert.equal(receipt.summary.completedExercises, 0); assert.equal(receipt.summary.workingVolumeKg, 160); assert.equal(receipt.summary.kcal, null); assert.equal(receipt.summary.energyStatus, 'missing_reference');
      assert.deepEqual(await finish(sessionId, { exercises: rows }), receipt);
      await assert.rejects(finish(sessionId, { exercises: rows, note: 'Changed submitted facts' }), { code: '40001' });
      assert.equal((await db.query('select count(*)::int n from public.activities where id=$1', [sessionId])).rows[0].n, 1);
      assert.equal((await db.query('select minutes from public.activities where id=$1', [sessionId])).rows[0].minutes, 30);
      assert.equal((await db.query('select count(*)::int n from public.plan_progress')).rows[0].n, 0);
      await as(bob, async () => assert.equal((await db.query('select count(*)::int n from public.workout_sessions')).rows[0].n, 0));
      await assert.rejects(finish(sessionId, {}, bob), { code: '40001' });
    });

    await t.test('movement time excludes rest; energy is sourced, optional and never double-counts entered timed sets', async () => {
      const cardio = exercise({ exerciseId: 'treadmill_walk_3mph', name: 'Synthetic treadmill', trainingMode: 'cardio', activeSeconds: 600, energyReferenceId: 'met_2024_17355', sets: [set({ reps: null, weightKg: null, durationSeconds: 700, completed: true })] });
      const receipt = await finish(randomUUID(), { routineId: null, routineVersion: null, exercises: [cardio] });
      assert.equal(receipt.summary.kcal, 44.3); assert.equal(receipt.summary.energyStatus, 'estimated'); assert.equal(receipt.summary.movementSeconds, 600); assert.equal(receipt.summary.cardioSeconds, 600); assert.equal(receipt.summary.timedSetSeconds, 700); assert.equal(receipt.summary.workingVolumeKg, 0);
      assert.deepEqual(receipt.summary.energyReferences, [{ exerciseRowId: 'exercise-one', referenceId: 'met_2024_17355', sourceId: 'compendium_walk', met: 3.8, seconds: 600 }]);
      for (const [patch, status] of [[{ mass: null }, 'missing_body_mass'], [{ energyConfirmed: false }, 'unconfirmed_reference'], [{ exercises: [{ ...cardio, energyReferenceId: null }] }, 'missing_reference'], [{ exercises: [{ ...cardio, activeSeconds: 0 }] }, 'no_movement']]) {
        const other = await finish(randomUUID(), { exercises: [cardio], ...patch });
        assert.equal(other.summary.kcal, null); assert.equal(other.summary.energyStatus, status);
      }
      const mixed = await finish(randomUUID(), { exercises: [cardio, exercise({ id: 'other', activeSeconds: 60, sets: [set({ completed: true })] })] });
      assert.equal(mixed.summary.kcal, null); assert.equal(mixed.summary.energyStatus, 'missing_reference');
    });

    await t.test('invalid clocks, mass, source versions and forged activity identity roll back without rewards', async () => {
      const count = (await db.query('select count(*)::int n from public.activities')).rows[0].n;
      for (const patch of [{ active: 0 }, { active: 14401 }, { active: 4000 }, { active: 100 }, { started: finished, finished: started }, { finished: new Date(now.getTime() + 3600000).toISOString() }, { started: new Date(now.getTime() - 31 * 86400000).toISOString() }, { mass: 10 }, { mass: 70.001 }, { mass: 'NaN' }, { energyConfirmed: null }, { routineVersion: null }, { planVersion: 1 }]) await assert.rejects(finish(randomUUID(), patch), { code: '22023' });
      await assert.rejects(finish(randomUUID(), { routineVersion: 999 }), { code: '42501' });
      await assert.rejects(finish(randomUUID(), {}, bob), { code: '42501' });
      await as(alice, () => db.query("select public.save_plan($1,'Workout','workout','Synthetic instructions',0)", [workoutPlan]));
      await as(alice, () => db.query("select public.save_plan($1,'Meal','meal','Synthetic instructions',0)", [mealPlan]));
      await assert.rejects(finish(randomUUID(), { planId: mealPlan, planVersion: 1 }), { code: '42501' });
      assert.equal((await db.query('select count(*)::int n from public.activities')).rows[0].n, count);
      const manual = randomUUID(); await as(alice, () => db.query("select public.log_activity($1,'Synthetic workout',30)", [manual]));
      await assert.rejects(finish(manual), { code: '40001' });
      assert.equal((await db.query('select count(*)::int n from public.workout_sessions where id=$1', [manual])).rows[0].n, 0);
      const fromPlan = await finish(randomUUID(), { planId: workoutPlan, planVersion: 1 }); assert.equal(fromPlan.plan_id, workoutPlan);
      assert.equal((await db.query("select count(*)::int n from public.reward_ledger where user_id=$1 and kind='activity'", [alice])).rows[0].n, 1);
    });

    await t.test('workout-specific resistance references are sourced and cannot be attached to unmatched movements', async () => {
      const rows = [exercise({ activeSeconds: 600, energyReferenceId: 'workout_v1_resistance_varied', sets: [set({ completed: true })] })];
      const varied = await finish(randomUUID(), { exercises: rows });
      assert.equal(varied.summary.kcal, 40.8); assert.equal(varied.summary.energyReferences[0].met, 3.5); assert.equal(varied.summary.energyReferences[0].sourceId, 'compendium_conditioning');
      const vigorous = await finish(randomUUID(), { exercises: [{ ...rows[0], energyReferenceId: 'workout_v1_resistance_vigorous' }] });
      assert.equal(vigorous.summary.kcal, 70);
      for (const patch of [{ sets: [set({ completed: true, weightKg: 0 })] }, { sets: [set({ completed: true, weightKg: null })] }, { sets: [set({ completed: true, reps: 5 })] }, { exerciseId: 'bodyweight_squat' }, { exerciseId: 'band_standing_row' }, { exerciseId: null, catalogVersion: null }, { energyReferenceId: 'workout_v2_forged' }]) await assert.rejects(finish(randomUUID(), { exercises: [{ ...rows[0], ...patch }] }), { code: '22023' });
      assert.equal((await finish(randomUUID(), { energyConfirmed: false, exercises: rows })).summary.kcal, null);
      assert.equal((await db.query("select metadata->'energyReferences' as refs from public.exercise_catalog_releases where version='2026-10-09.1'")).rows[0].refs.some(row => row.id.startsWith('workout_')), false);
    });

    await t.test('paused drafts remain finishable for thirty days without inflating active time', async () => {
      const finishTime = new Date(now.getTime() - 1000);
      for (const days of [2, 30]) {
        const receipt = await finish(randomUUID(), { started: new Date(finishTime.getTime() - days * 86400000).toISOString(), finished: finishTime.toISOString(), active: 1800 });
        assert.equal(receipt.active_seconds, 1800); assert.equal(receipt.summary.movementSeconds, 120);
        assert.equal((await db.query('select minutes from public.activities where id=$1', [receipt.id])).rows[0].minutes, 30);
      }
      await assert.rejects(finish(randomUUID(), { started: new Date(finishTime.getTime() - 30 * 86400000 - 1).toISOString(), finished: finishTime.toISOString() }), { code: '22023' });
      await assert.rejects(finish(randomUUID(), { started: new Date(finishTime.getTime() - 2 * 86400000).toISOString(), finished: finishTime.toISOString(), active: 14401 }), { code: '22023' });
    });

    await t.test('routine removal keeps history and in-flight source references, rejects further editing', async () => {
      await assert.rejects(remove(routine, 1), { code: '40001' });
      await assert.rejects(remove(routine, 2, bob), { code: '40001' });
      const removed = await remove(routine, 2); assert.ok(removed.deleted_at); assert.deepEqual(await remove(routine, 2), removed);
      await assert.rejects(save(routine, 2), { code: '40001' });
      assert.equal((await finish(randomUUID())).routine_version, 1);
      assert.equal((await db.query('select count(*)::int n from public.workout_routine_versions where routine_id=$1', [routine])).rows[0].n, 2);
      assert.equal((await db.query('select count(*)::int n from public.workout_sessions where routine_id=$1', [routine])).rows[0].n > 0, true);
    });
    await t.test('linked finish atomically records exact current items; partial and old versions never become done', async () => {
      const planId = randomUUID();
      const structure = { schema_version: 1, period: 'One week', time_commitment: 'Ten minutes', expectations: 'Synthetic plan', items: [0, 1, 2].map(index => ({ label: `Movement ${index}`, day: '2026-10-21', details: 'Synthetic movement', minutes: null, exercise: { exercise_id: 'dumbbell_goblet_squat', catalog_version: '2026-10-09.1', sets: 2, reps: 8, rest_seconds: 60, load_kg: 20, side: null } })) };
      const savePlan = version => as(alice, () => db.query("select public.save_workout_plan($1,'Linked workout','Synthetic instructions',$2,$3)", [planId, version, JSON.stringify(structure)]));
      await savePlan(0);
      const rows = [exercise({ id: 'done', name: 'Movement 0', activeSeconds: 60, sets: [set({ completed: true })] }), exercise({ id: 'partial', name: 'Movement 1', activeSeconds: 60, sets: [set({ completed: true }), set({ id: 'unfinished', completed: false })] }), exercise({ id: 'untouched', name: 'Movement 2', sets: [set()] })];
      const linked = (id, map = { done: 0, partial: 1, untouched: 2 }, version = 1, user = alice, items = rows, date = '2026-10-21') => as(user, async () => (await db.query('select public.finish_workout_session_with_progress($1,null,null,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) result', [id, planId, version, 'Linked session', '', started, finished, 1800, null, false, JSON.stringify(items), true, JSON.stringify(map), date])).rows[0].result);
      const id = randomUUID(), saved = await linked(id);
      assert.equal(saved.plan_progress_sync, 'updated');
      assert.deepEqual(saved.plan_item_map, { done: 0, partial: 1, untouched: 2 });
      const progress = (await db.query('select item_index,status,local_date::text from public.plan_progress where plan_id=$1 order by item_index', [planId])).rows;
      assert.deepEqual(progress, [{ item_index: 0, status: 'done', local_date: '2026-10-21' }, { item_index: 1, status: 'partial', local_date: '2026-10-21' }]);
      assert.deepEqual(await linked(id), saved);
      await assert.rejects(linked(id, { done: 2, partial: 1, untouched: 0 }), { code: '40001' });
      await assert.rejects(linked(id, undefined, 1, alice, rows, '2026-10-20'), { code: '40001' });
      await assert.rejects(linked(randomUUID(), undefined, 1, bob), { code: '42501' });
      for (const map of [{ missing: 0 }, { done: 0, partial: 0 }, { done: 3 }, { done: -1 }, { done: 0.5 }, { done: '0' }]) {
        const invalidId = randomUUID();
        await assert.rejects(linked(invalidId, map), { code: '22023' });
        assert.equal((await db.query('select count(*)::int n from public.activities where id=$1', [invalidId])).rows[0].n, 0);
      }
      const forged = [exercise({ id: 'done', exerciseId: 'barbell_back_squat', sets: [set({ completed: true })] })];
      await assert.rejects(linked(randomUUID(), { done: 0 }, 1, alice, forged), { code: '22023' });
      // Exact retries never undo a later explicit checklist correction.
      await as(alice, () => db.query("select public.save_plan_progress($1,1,0,'skipped','2026-10-21')", [planId]));
      assert.deepEqual(await linked(id), saved);
      assert.equal((await db.query('select status from public.plan_progress where plan_id=$1 and item_index=0', [planId])).rows[0].status, 'skipped');
      await savePlan(1);
      const old = await linked(randomUUID());
      assert.equal(old.plan_progress_sync, 'source_changed');
      assert.equal((await db.query('select count(*)::int n from public.plan_progress where plan_id=$1 and plan_version=2', [planId])).rows[0].n, 0);
      assert.deepEqual(await linked(id), saved);
      await as(alice, () => db.query('select public.remove_plan($1,2)', [planId]));
      const removedSource = await linked(randomUUID(), undefined, 2);
      assert.equal(removedSource.plan_progress_sync, 'source_changed');
      assert.equal((await db.query('select count(*)::int n from public.activities where id=$1', [removedSource.id])).rows[0].n, 1);
      assert.equal((await db.query('select count(*)::int n from public.plan_progress where plan_id=$1 and plan_version=2', [planId])).rows[0].n, 0);
      assert.deepEqual(await linked(id), saved);
    });

    await t.test('long custom labels retain exact truncated source identity, including emoji boundaries', async () => {
      for (const [label, name] of [['x'.repeat(160), 'x'.repeat(160)], ['x'.repeat(159) + '🏋', 'x'.repeat(159)], ['🏋'.repeat(90), '🏋'.repeat(80)]]) {
        const planId = randomUUID(), id = randomUUID();
        const structure = { schema_version: 1, period: 'One week', time_commitment: 'One minute', expectations: 'Synthetic custom plan', items: [{ label, day: '2026-10-21', details: 'Synthetic movement', minutes: 1, exercise: null }] };
        await as(alice, () => db.query("select public.save_workout_plan($1,'Custom workout','Synthetic instructions',0,$2)", [planId, JSON.stringify(structure)]));
        const linked = (sessionId, movementName) => as(alice, async () => (await db.query('select public.finish_workout_session_with_progress($1,null,null,$2,1,$3,$4,$5,$6,1800,null,false,$7,true,$8,$9) result', [sessionId, planId, 'Custom session', '', started, finished, JSON.stringify([exercise({ exerciseId: null, catalogVersion: null, name: movementName, trainingMode: 'mixed', activeSeconds: 60, sets: [set({ reps: null, weightKg: null, durationSeconds: 60, completed: true })] })]), JSON.stringify({ 'exercise-one': 0 }), '2026-10-21'])).rows[0].result);
        await assert.rejects(linked(randomUUID(), 'Renamed movement'), { code: '22023' });
        const saved = await linked(id, name);
        assert.equal(saved.plan_progress_sync, 'updated');
        assert.equal(saved.exercises[0].name, name);
        assert.deepEqual(await linked(id, name), saved);
        assert.equal((await db.query('select item_label from public.plan_progress where plan_id=$1', [planId])).rows[0].item_label, label);
      }
    });

    await t.test('session and source facts cannot be edited directly, and account deletion removes linked records', async () => {
      await as(alice, () => assert.rejects(db.query('update public.workout_sessions set active_seconds=1 where id=$1', [sessionId]), { code: '42501' }));
      await as(alice, () => assert.rejects(db.query('delete from public.workout_sessions where id=$1', [sessionId]), { code: '42501' }));
      await as(alice, () => assert.rejects(db.query("update public.workout_routine_versions set title='Forged' where routine_id=$1", [routine]), { code: '42501' }));
      const otherRoutine = randomUUID(); await save(otherRoutine, 0, [exercise()], 'Other account synthetic', bob);
      const otherSession = randomUUID(); await finish(otherSession, { routineId: otherRoutine, routineVersion: 1 }, bob);
      await db.query('delete from auth.users where id=$1', [bob]);
      for (const table of ['workout_routines', 'workout_routine_versions', 'workout_sessions', 'activities', 'reward_ledger']) assert.equal((await db.query(`select count(*)::int n from public.${table} where user_id=$1`, [bob])).rows[0].n, 0);
      assert.equal((await db.query('select count(*)::int n from public.workout_sessions where user_id=$1', [alice])).rows[0].n > 0, true);
    });
  } finally { await db.close(); }
});

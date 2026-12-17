import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';

test('load metadata round-trips with strict SQL validation, owner history and Coach freshness', async t => {
  const db = new PGlite(), alice = randomUUID(), bob = randomUUID();
  const load = { basis: 'per_dumbbell', source: 'user', equipmentId: 'dumbbells', equipmentInstance: null, historySessionId: null, guidance: 'Confirmed 4 kg per dumbbell.' };
  const row = { id: 'curl', exerciseId: 'dumbbell_biceps_curl', catalogVersion: '2026-10-09.1', name: 'Synthetic curl', trainingMode: 'strength', note: '', activeSeconds: 30, energyReferenceId: null,
    sets: [{ id: 'working', kind: 'working', reps: 8, weightKg: 4, durationSeconds: null, restSeconds: 60, completed: true, load }] };
  async function as(owner, fn, role = 'authenticated') {
    await db.exec('set role ' + role);
    await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)", [owner ?? '', JSON.stringify({ sub: owner, is_anonymous: false })]);
    try { return await fn(); } finally { await db.exec('reset role'); }
  }
  const server = fn => as(null, fn, 'service_role');
  const finish = (id, rows = [row]) => as(alice, async () => (await db.query('select public.finish_workout_session($1,null,null,null,null,$2,$3,$4,$5,120,null,false,$6,true) result',
    [id, 'Synthetic session', '', '2026-11-23T12:00:00Z', '2026-11-23T12:02:00Z', JSON.stringify(rows)])).rows[0].result);
  try {
    await db.exec("create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to anon,authenticated,service_role;grant execute on function auth.uid() to anon,authenticated,service_role;");
    await db.query('insert into auth.users values($1),($2)', [alice, bob]);
    const migrations = new URL('../../backend/supabase/migrations/', import.meta.url);
    for (const file of fs.readdirSync(migrations).filter(file => file.endsWith('.sql')).sort()) await db.exec(fs.readFileSync(new URL(file, migrations), 'utf8'));

    await t.test('SQL and shared contract retain legacy rows and reject inconsistent metadata', async () => {
      const valid = async rows => (await db.query('select private.valid_workout_exercises($1,false) ok', [JSON.stringify(rows)])).rows[0].ok;
      assert.equal(await valid([row]), true);
      const legacy = structuredClone(row); delete legacy.sets[0].load;
      assert.equal(await valid([legacy]), true);
      for (const patch of [{ basis: 'machine_stack' }, { equipmentId: 'bench' }, { equipmentId: 'barbell', basis: 'total_external' }, { source: 'minimum_setting' }, { guidance: '' }, { historySessionId: randomUUID() }, { invented: true }]) {
        const invalid = structuredClone(row); Object.assign(invalid.sets[0].load, patch);
        assert.equal(await valid([invalid]), false, JSON.stringify(patch));
      }
      const pending = structuredClone(row); pending.sets[0].weightKg = null; pending.sets[0].load.source = 'minimum_setting';
      pending.sets[0].load.guidance = 'Use the lowest available setting for a brief controlled trial; choose an unloaded alternative if unsuitable.';
      assert.equal(await valid([pending]), true);
      const prescription = { exercise_id: row.exerciseId, catalog_version: row.catalogVersion, sets: 2, reps: 8, rest_seconds: 60, load_kg: 4, side: 'both', load };
      assert.equal((await db.query('select private.valid_exercise_prescription($1) ok', [JSON.stringify(prescription)])).rows[0].ok, true);
      const bad = { ...prescription, load: { ...load, source: 'clarification' } };
      assert.equal((await db.query('select private.valid_exercise_prescription($1) ok', [JSON.stringify(bad)])).rows[0].ok, false);
      const lunge = structuredClone(row); lunge.exerciseId = 'reverse_lunge'; lunge.sets[0].weightKg = 3;
      assert.equal(await valid([lunge]), true);
      const loadedLunge = { ...prescription, exercise_id: 'reverse_lunge', load_kg: 3 };
      assert.equal((await db.query('select private.valid_exercise_prescription($1) ok', [JSON.stringify(loadedLunge)])).rows[0].ok, true);
      lunge.sets[0].load = { ...load, equipmentId: 'barbell', basis: 'total_external' };
      assert.equal(await valid([lunge]), false);
      lunge.sets[0].load = null; lunge.sets[0].weightKg = 0;
      assert.equal(await valid([lunge]), true);
      const bar = { ...prescription, exercise_id: 'barbell_back_squat', load_kg: 20, load: { ...load, equipmentId: 'barbell', basis: 'total_external' } };
      assert.equal((await db.query('select private.valid_exercise_prescription($1) ok', [JSON.stringify(bar)])).rows[0].ok, true);
      bar.load.equipmentId = 'weight_plates';
      assert.equal((await db.query('select private.valid_exercise_prescription($1) ok', [JSON.stringify(bar)])).rows[0].ok, false);
    });

    const turn = await server(async () => (await db.query('select public.reserve_coach_turn($1,$2,$3) result', [randomUUID(), alice, 'Synthetic workout request'])).rows[0].result.turn);
    const id = randomUUID();
    const result = await finish(id);
    await t.test('actual load meaning is immutable and only the owner can read it', async () => {
      assert.deepEqual(result.exercises[0].sets[0].load, load);
      assert.deepEqual(await finish(id), result);
      const own = await as(alice, () => db.query('select id,exercises from public.workout_sessions order by finished_at desc limit 20'));
      assert.equal(own.rows.length, 1); assert.deepEqual(own.rows[0].exercises[0].sets[0].load, load);
      assert.equal((await as(bob, () => db.query('select id from public.workout_sessions'))).rows.length, 0);
      await as(null, () => assert.rejects(db.query('select id from public.workout_sessions'), { code: '42501' }), 'anon');
      await as(alice, () => assert.rejects(db.query('update public.workout_sessions set exercises=$1 where id=$2', [JSON.stringify([]), id]), { code: '42501' }));
    });
    await t.test('new completion invalidates in-flight context; identical retry does not increment it', async () => {
      await assert.rejects(server(() => db.query('select public.complete_coach_turn($1,$2,$3,null,null)', [turn.id, alice, 'Synthetic answer'])), { message: 'COACH_CONTEXT_CHANGED' });
      const revision = async () => (await db.query('select revision from private.coach_context_revisions where user_id=$1', [alice])).rows[0].revision;
      const before = await revision(); await finish(id); assert.equal(await revision(), before);
      const definitions = await db.query("select pg_get_functiondef(p.oid) source from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='private' and p.proname in ('finish_workout_session','finish_workout_session_with_progress')");
      for (const { source } of definitions.rows) assert.ok(source.indexOf('form-coach-context:') < source.indexOf(source.includes('form-plan:') ? 'form-plan:' : 'form-workout:'));
    });
  } finally { await db.close(); }
});

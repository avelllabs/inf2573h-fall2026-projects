import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { moduleUrl, readMobile, workoutModule } from './helpers/workout-modules.mjs';

const { verifyWorkoutFeedbackReceipt } = await import(moduleUrl(readMobile('../shared/workout-feedback.ts')));
const { validateWorkoutExercises } = await import(workoutModule);

test('owner feedback journal preserves immutable reports without manufacturing workout completion', async t => {
  const db = new PGlite(), alice = randomUUID(), bob = randomUUID();
  const input = (patch = {}) => ({ eventId: randomUUID(), sessionId: randomUUID(), exerciseRowId: 'movement', setId: 'working',
    exerciseId: 'dumbbell_biceps_curl', catalogVersion: '2026-10-09.1', feedback: 'pain', ...patch });
  const row = { id: 'movement', exerciseId: 'dumbbell_biceps_curl', catalogVersion: '2026-10-09.1', name: 'Synthetic curl', trainingMode: 'strength', note: '', activeSeconds: 30, energyReferenceId: null,
    sets: [{ id: 'working', kind: 'working', reps: 8, weightKg: 4, durationSeconds: null, restSeconds: 60, completed: true, feedback: 'about_right',
      load: { basis: 'per_dumbbell', source: 'user', equipmentId: 'dumbbells', equipmentInstance: null, historySessionId: null, guidance: 'Synthetic user-confirmed load.' } }] };
  async function as(owner, fn, role = 'authenticated', anonymous = false) {
    await db.exec('set role ' + role);
    await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)", [owner ?? '', JSON.stringify({ sub: owner, is_anonymous: anonymous })]);
    try { return await fn(); } finally { await db.exec('reset role'); }
  }
  const server = fn => as(null, fn, 'service_role');
  const save = (owner, value) => as(owner, async () => (await db.query('select public.record_workout_feedback($1,$2,$3,$4,$5,$6,$7) result',
    [value.eventId, value.sessionId, value.exerciseRowId, value.setId, value.exerciseId, value.catalogVersion, value.feedback])).rows[0].result);
  const finish = (owner, id, rows = [row]) => as(owner, async () => (await db.query('select public.finish_workout_session($1,null,null,null,null,$2,$3,$4,$5,120,null,false,$6,true) result',
    [id, 'Synthetic session', '', '2026-11-23T12:00:00Z', '2026-11-23T12:02:00Z', JSON.stringify(rows)])).rows[0].result);
  const revision = async owner => (await db.query('select revision from private.coach_context_revisions where user_id=$1', [owner])).rows[0]?.revision ?? 0;
  const count = async table => (await db.query(`select count(*)::int n from public.${table}`)).rows[0].n;
  try {
    await db.exec("create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to anon,authenticated,service_role;grant execute on function auth.uid() to anon,authenticated,service_role;");
    await db.query('insert into auth.users values($1),($2)', [alice, bob]);
    const migrations = new URL('../../backend/supabase/migrations/', import.meta.url);
    for (const file of fs.readdirSync(migrations).filter(file => file.endsWith('.sql') && file <= '20261126001445_workout_feedback_journal.sql').sort()) await db.exec(fs.readFileSync(new URL(file, migrations), 'utf8'));

    await t.test('SQL and shared validators agree on optional feedback, unfinished pain and routine rejection', async () => {
      for (const feedback of [undefined, null, 'too_light', 'about_right', 'too_heavy', 'pain', '', 'easy', false, 1, {}, []]) {
        const candidate = structuredClone(row); candidate.sets[0].completed = false;
        if (feedback !== undefined) candidate.sets[0].feedback = feedback; else delete candidate.sets[0].feedback;
        for (const routine of [false, true]) {
          candidate.activeSeconds = routine ? 0 : 30;
          const actual = (await db.query('select private.valid_workout_exercises($1,$2) ok', [JSON.stringify([candidate]), routine])).rows[0].ok;
          assert.equal(actual, validateWorkoutExercises([candidate], { routine }), JSON.stringify({ feedback, routine }));
          assert.equal(actual, feedback == null || (!routine && ['too_light', 'about_right', 'too_heavy', 'pain'].includes(feedback)));
        }
      }
      const malformed = structuredClone(row); malformed.sets[0].load.equipmentId = 'barbell';
      assert.equal((await db.query('select private.valid_workout_exercises($1,false) ok', [JSON.stringify([malformed])])).rows[0].ok, false);
      const extra = structuredClone(row); extra.sets[0].privateText = 'not an allowed field';
      assert.equal((await db.query('select private.valid_workout_exercises($1,false) ok', [JSON.stringify([extra])])).rows[0].ok, false);
    });

    let firstInput, firstReceipt;
    await t.test('first-set pain records an owner receipt without session, activity, reward or actual load', async () => {
      firstInput = input(); firstReceipt = await save(alice, firstInput);
      assert.deepEqual(verifyWorkoutFeedbackReceipt(firstReceipt, firstInput, alice), firstReceipt);
      assert.equal(firstReceipt.feedback, 'pain');
      assert.equal(await count('workout_sessions'), 0);
      assert.equal(await count('activities'), 0);
      assert.equal(await count('reward_ledger'), 0);
      assert.equal(await revision(alice), 1);
      const custom = input({ exerciseId: null, catalogVersion: null, feedback: 'too_heavy' });
      assert.deepEqual(verifyWorkoutFeedbackReceipt(await save(alice, custom), custom, alice).exerciseId, null);
    });

    await t.test('exact feedback replay is stable; changed payload or another owner cannot replace it', async () => {
      const before = await revision(alice), rows = await count('workout_feedback');
      assert.deepEqual(await save(alice, firstInput), firstReceipt);
      for (const patch of [{ sessionId: randomUUID() }, { exerciseRowId: 'other' }, { setId: 'other' },
        { exerciseId: 'dumbbell_goblet_squat' }, { feedback: 'about_right' }, { exerciseId: null, catalogVersion: null }]) {
        await assert.rejects(save(alice, { ...firstInput, ...patch }), { code: '40001' });
      }
      await assert.rejects(save(bob, firstInput), { code: '40001' });
      assert.equal(await revision(alice), before); assert.equal(await revision(bob), 0);
      assert.equal(await count('workout_feedback'), rows);
    });

    await t.test('only the signed-in owner reads receipts; direct writes and anonymous RPCs are denied', async () => {
      assert.equal((await as(alice, () => db.query('select event_id from public.workout_feedback'))).rows.length, 2);
      assert.equal((await as(bob, () => db.query('select event_id from public.workout_feedback'))).rows.length, 0);
      await as(null, () => assert.rejects(db.query('select event_id from public.workout_feedback'), { code: '42501' }), 'anon');
      await as(alice, () => assert.rejects(db.query("update public.workout_feedback set feedback='about_right' where event_id=$1", [firstInput.eventId]), { code: '42501' }));
      await as(alice, () => assert.rejects(db.query('delete from public.workout_feedback where event_id=$1', [firstInput.eventId]), { code: '42501' }));
      await as(alice, () => assert.rejects(db.query("insert into public.workout_feedback(event_id,user_id,session_id,exercise_row_id,set_id,feedback) values($1,$2,$3,'movement','working','pain')", [randomUUID(), alice, randomUUID()]), { code: '42501' }));
      const sql = "select public.record_workout_feedback($1,$2,'movement','working',null,null,'pain')", args = [randomUUID(), randomUUID()];
      await as(null, () => assert.rejects(db.query(sql, args), { code: '42501' }), 'anon');
      await as(alice, () => assert.rejects(db.query(sql, args), { code: '42501' }), 'authenticated', true);
      await as(null, () => assert.rejects(db.query(sql, args), { code: '42501' }));
    });

    await t.test('malformed enums, oversized identities and unavailable catalog references fail without inserting', async () => {
      const before = await count('workout_feedback');
      for (const patch of [{ eventId: null }, { sessionId: null }, { exerciseRowId: '' }, { exerciseRowId: 'x'.repeat(81) },
        { setId: 'space here' }, { feedback: null }, { feedback: 'unknown' }, { feedback: 'pain'.repeat(1000) },
        { exerciseId: null }, { catalogVersion: null }, { exerciseId: 'unknown_exercise' }, { catalogVersion: 'unknown-version' }]) {
        await assert.rejects(save(alice, input(patch)), { code: '22023' }, JSON.stringify(patch));
      }
      assert.equal(await count('workout_feedback'), before);
    });

    await t.test('saved sessions stay immutable and owned while delayed reports retain removed or replaced rows', async () => {
      const id = randomUUID(), result = await finish(alice, id);
      assert.equal(result.exercises[0].sets[0].feedback, 'about_right');
      assert.deepEqual(await finish(alice, id), result);
      const changed = structuredClone(row); changed.sets[0].feedback = 'too_light';
      await assert.rejects(finish(alice, id, [changed]), { code: '40001' });
      await assert.rejects(save(bob, input({ sessionId: id })), { code: '42501' });
      const removed = input({ sessionId: id, setId: 'removed', feedback: 'pain' });
      assert.deepEqual(verifyWorkoutFeedbackReceipt(await save(alice, removed), removed, alice).setId, 'removed');
      const replaced = input({ sessionId: id, exerciseId: 'dumbbell_goblet_squat', feedback: 'pain' });
      assert.deepEqual(verifyWorkoutFeedbackReceipt(await save(alice, replaced), replaced, alice).exerciseId, 'dumbbell_goblet_squat');
      assert.equal((await save(alice, input({ sessionId: id, feedback: 'too_light' }))).sessionId, id);
      assert.equal((await db.query('select exercises from public.workout_sessions where id=$1', [id])).rows[0].exercises[0].sets[0].feedback, 'about_right', 'later self-reports never rewrite a completed snapshot');
    });

    await t.test('a saved feedback event invalidates in-flight and pending Coach context exactly once', async () => {
      const reserve = async owner => server(async () => (await db.query('select public.reserve_coach_turn($1,$2,$3) result', [randomUUID(), owner, 'Synthetic workout request'])).rows[0].result.turn);
      const turn = await reserve(alice), report = input({ feedback: 'too_heavy' });
      await save(alice, report);
      await assert.rejects(server(() => db.query('select public.complete_coach_turn($1,$2,$3,null,null)', [turn.id, alice, 'Synthetic response'])), { message: 'COACH_CONTEXT_CHANGED' });
      await server(() => db.query("update public.coach_turns set status='failed',error_code='COACH_CONTEXT_CHANGED' where id=$1", [turn.id]));
      const before = await revision(alice); await save(alice, report); assert.equal(await revision(alice), before);
      const next = await reserve(alice), proposal = { id: randomUUID(), summary: 'Synthetic draft', rationale: 'Synthetic request', scope: 'Today', changes: [{
        plan_id: randomUUID(), expected_version: 0, title: 'Synthetic walk', kind: 'workout', instructions: 'Comfortable movement.', before: null,
        structured_payload: { schema_version: 1, period: 'Today', time_commitment: '10 minutes', expectations: 'Comfortable movement.', items: [{ label: 'Walk', day: '2026-11-25', details: 'Stop if uncomfortable.', minutes: 10 }] } }] };
      await server(() => db.query('select public.complete_coach_turn($1,$2,$3,$4,null)', [next.id, alice, 'Synthetic draft', JSON.stringify(proposal)]));
      await save(alice, input({ feedback: 'pain' }));
      assert.equal((await db.query('select status from public.coach_proposals where id=$1', [proposal.id])).rows[0].status, 'rejected');
      await as(alice, () => assert.rejects(db.query('select public.accept_coach_proposal($1)', [proposal.id]), { code: '40001' }));
      const source = (await db.query("select pg_get_functiondef('private.record_workout_feedback(uuid,uuid,text,text,text,text,text)'::regprocedure) source")).rows[0].source;
      assert.ok(source.indexOf('form-coach-context:') < source.indexOf('insert into public.workout_feedback'));
    });

    await t.test('daily storage budget rejects a new event but permits an exact retry at the cap', async () => {
      const first = input({ exerciseId: null, catalogVersion: null, feedback: 'about_right' }), receipt = await save(bob, first);
      await db.query("insert into public.workout_feedback(event_id,user_id,session_id,exercise_row_id,set_id,feedback) select md5('synthetic-limit-'||n::text)::uuid,$1,$2,'movement','working','about_right' from generate_series(1,1999) n", [bob, first.sessionId]);
      const before = await revision(bob);
      assert.deepEqual(await save(bob, first), receipt);
      await assert.rejects(save(bob, input()), { message: 'Daily feedback limit reached' });
      assert.equal(await revision(bob), before);
      assert.equal((await db.query('select count(*)::int n from public.workout_feedback where user_id=$1', [bob])).rows[0].n, 2000);
    });

    await t.test('account deletion cascades private feedback without recreating a context row', async () => {
      await db.query('delete from auth.users where id=$1', [bob]);
      assert.equal((await db.query('select count(*)::int n from public.workout_feedback where user_id=$1', [bob])).rows[0].n, 0);
      assert.equal(await revision(bob), 0);
    });
  } finally { await db.close(); }
});

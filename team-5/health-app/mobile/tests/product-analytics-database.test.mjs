import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';

test('analytics is opt-in, owner-separated, bounded and contains only action metadata', async t => {
  const db = new PGlite(), alice = randomUUID(), bob = randomUUID();
  async function as(owner, fn, role = 'authenticated', anonymous = false) {
    await db.exec('set role ' + role);
    await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)", [owner ?? '', JSON.stringify({ sub: owner, is_anonymous: anonymous })]);
    try { return await fn(); } finally { await db.exec('reset role'); }
  }
  const rpc = async (sql, args = []) => (await db.query(sql, args)).rows[0]?.result;
  const consent = enabled => as(alice, () => rpc('select public.set_product_analytics_consent($1) result', [enabled]));
  const enqueue = (id = randomUUID()) => as(alice, () => rpc("select public.enqueue_product_analytics($1,'form_workout_load_adjustment_confirmed') result", [id]));
  const claim = (owner = alice) => as(null, () => rpc('select public.claim_product_analytics($1) result', [owner]), 'service_role');
  const auth = id => as(null, () => rpc('select public.authorize_product_analytics($1,$2) result', [alice, id]), 'service_role');
  const finish = (id, success = true) => as(null, () => rpc('select public.finish_product_analytics($1,$2,$3) result', [alice, id, success]), 'service_role');
  const feedback = async (owner = alice, id = randomUUID()) => as(owner, () => rpc("select public.record_workout_feedback($1,$2,'movement','first',null,null,'pain') result", [id, randomUUID()]));
  try {
    await db.exec("create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to anon,authenticated,service_role;grant execute on function auth.uid() to anon,authenticated,service_role;");
    await db.query('insert into auth.users values($1),($2)', [alice, bob]);
    const path = new URL('../../backend/supabase/migrations/', import.meta.url);
    for (const file of fs.readdirSync(path).filter(file => file.endsWith('.sql')).sort()) await db.exec(fs.readFileSync(new URL(file, path), 'utf8'));
    await t.test('default is off, anonymous calls denied, and clients cannot read identity or delivery data', async () => {
      assert.deepEqual(await as(alice, () => rpc('select public.get_product_analytics_consent() result')), { enabled: false, version: 1 });
      assert.equal(await enqueue(), false);
      assert.deepEqual(await claim(), []);
      await as(null, () => assert.rejects(db.query('select public.get_product_analytics_consent()'), { code: '42501' }), 'anon');
      await as(alice, () => assert.rejects(db.query('select public.set_product_analytics_consent(true)'), { code: '42501' }), 'authenticated', true);
      await as(alice, () => assert.rejects(db.query('select * from private.product_analytics_consent'), { code: '42501' }));
      await as(alice, () => assert.rejects(db.query('select public.claim_product_analytics($1)', [bob]), { code: '42501' }));
    });
    await t.test('trusted consent gates actions, duplicates retain one opaque event, and Bob remains off', async () => {
      assert.deepEqual(await consent(true), { enabled: true, version: 1 });
      const id = randomUUID(); assert.equal(await enqueue(id), true); assert.equal(await enqueue(id), true);
      assert.deepEqual(await as(bob, () => rpc('select public.get_product_analytics_consent() result')), { enabled: false, version: 1 });
      const rows = await claim(); assert.equal(rows.length, 1);
      assert.notEqual(rows[0].event_id, id); assert.notEqual(rows[0].subject_id, alice);
      assert.deepEqual(Object.keys(rows[0]).sort(), ['created_at','event_id','event_name','subject_id']);
      assert(!JSON.stringify(rows).includes(alice)); assert(!JSON.stringify(rows).includes(id));
      assert.equal(await auth(rows[0].event_id), true);
      assert.deepEqual(await claim(), []);
      await finish(rows[0].event_id); assert.deepEqual(await claim(), []);
      assert.equal(await auth(rows[0].event_id), false);
      await as(alice, () => assert.rejects(db.query("select public.enqueue_product_analytics($1,'form_workout_saved')", [randomUUID()]), /Invalid action/));
    });
    await t.test('feedback commit emits generic action without feedback, exercise, session or set data', async () => {
      const saved = await feedback(); const rows = await claim();
      assert.equal(rows.length, 1); assert.equal(rows[0].event_name, 'form_workout_feedback_saved');
      for (const forbidden of ['pain', 'movement', 'first', saved.eventId, saved.sessionId, alice]) assert(!JSON.stringify(rows).includes(forbidden));
      assert.equal((await db.query('select count(*) n from public.activities where user_id=$1', [alice])).rows[0].n, 0);
      await finish(rows[0].event_id);
    });
    await t.test('withdrawal clears pending and leased rows, forbids dispatch and never opts in another owner', async () => {
      await enqueue(); const [row] = await claim(); assert.equal(await auth(row.event_id), true);
      await consent(false); assert.equal(await auth(row.event_id), false); assert.deepEqual(await claim(), []);
      await feedback(); assert.deepEqual(await claim(), []);
      await consent(true); await feedback(bob); assert.deepEqual(await claim(bob), []);
    });
    await t.test('a confirmed workout emits one saved action; exact save retry does not emit again', async () => {
      const id = randomUUID(), ended = new Date().toISOString(), began = new Date(Date.now() - 120000).toISOString();
      const exercises = [{ id: 'movement', exerciseId: null, catalogVersion: null, name: 'Private synthetic exercise', trainingMode: 'strength', note: 'Private synthetic note', activeSeconds: 30, energyReferenceId: null,
        sets: [{ id: 'first', kind: 'working', reps: 8, weightKg: 5, durationSeconds: null, restSeconds: 60, completed: true }] }];
      const save = () => as(alice, () => rpc('select public.finish_workout_session($1,null,null,null,null,$2,$3,$4,$5,120,null,false,$6,true) result', [id, 'Private synthetic workout', '', began, ended, JSON.stringify(exercises)]));
      await save(); await save();
      const rows = await claim(); assert.equal(rows.length, 1); assert.equal(rows[0].event_name, 'form_workout_saved');
      assert(!JSON.stringify(rows).includes(id)); assert(!JSON.stringify(rows).includes('Private'));
      await finish(rows[0].event_id);
    });
    await t.test('bounded retry keeps event identity, expires old events, and batches at most three', async () => {
      for (let i = 0; i < 4; i++) await enqueue();
      const rows = await claim(); assert.equal(rows.length, 3); const first = rows[0];
      await finish(first.event_id, false);
      await db.query("update private.product_analytics_outbox set lease_until=now()-interval '1 second',attempts=4 where event_id=$1", [first.event_id]);
      const retry = (await claim()).find(row => row.event_id === first.event_id);
      assert.deepEqual(retry, first);
      await finish(first.event_id, false);
      await db.query("update private.product_analytics_outbox set lease_until=now()-interval '1 second' where event_id=$1", [first.event_id]);
      assert(!(await claim()).some(row => row.event_id === first.event_id));
      await db.query("update private.product_analytics_outbox set created_at=now()-interval '8 days' where user_id=$1", [alice]);
      assert.deepEqual(await claim(), []);
      assert.equal((await db.query('select count(*) n from private.product_analytics_outbox where user_id=$1', [alice])).rows[0].n, 0);
    });
    await t.test('analytics enqueue failure cannot roll back a saved feedback record', async () => {
      await db.exec('begin');
      await db.exec("create or replace function private.enqueue_product_analytics_for(p_user_id uuid,p_dedup_id uuid,p_event_name text) returns boolean language plpgsql security definer set search_path='' as $$begin raise exception 'synthetic analytics outage';end$$;");
      const saved = await feedback(); assert(saved.eventId);
      assert.equal((await db.query('select count(*) n from public.workout_feedback where event_id=$1', [saved.eventId])).rows[0].n, 1);
      await db.exec('rollback');
    });
    await t.test('account deletion removes mapping and queue and creates opaque-only external erasure request', async () => {
      await enqueue(); const [row] = await claim();
      await db.query('delete from auth.users where id=$1', [alice]);
      assert.equal((await db.query('select count(*) n from private.product_analytics_consent where user_id=$1', [alice])).rows[0].n, 0);
      assert.equal((await db.query('select count(*) n from private.product_analytics_outbox where user_id=$1', [alice])).rows[0].n, 0);
      const requests = (await db.query('select * from private.product_analytics_erasure_requests')).rows;
      assert.equal(requests.length, 1); assert.equal(requests[0].subject_id, row.subject_id); assert.equal(requests[0].completed_at, null);
      assert(!JSON.stringify(requests).includes(alice));
    });
  } finally { await db.close(); }
});

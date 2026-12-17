import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

test('coach drafts require explicit, isolated and atomic confirmation', async t => {
 const db = new PGlite();
 const [alice, bob, limitedMinute, limitedDay, reservationUser, timeoutUser, raceUser, globalUser, globalPool] = Array.from({length: 9}, randomUUID);
 const planId = randomUUID();
 const structure = (minutes = 15) => ({
  schema_version: 1, period: 'Three days chosen by the user', time_commitment: '15 minutes on two days',
  expectations: 'Practice comfortable consistency, with optional rest.',
  items: [{label: 'Comfortable walk', day: 'Day 1', details: 'Choose a comfortable pace and stop if uncomfortable.', minutes}],
 });
 const newChange = (id = randomUUID()) => ({
  plan_id: id, expected_version: 0, title: 'Synthetic flexible plan', kind: 'workout',
  instructions: 'Walk comfortably for 15 minutes; rest is an option.',
  structured_payload: structure(), before: null,
 });
 async function role(name, user, fn) {
  await db.exec('set role ' + name);
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user ?? '']);
  try { return await fn(); } finally { await db.exec('reset role'); }
 }
 const as = (user, fn) => role('authenticated', user, fn);
 const server = fn => role('service_role', null, fn);
 const count = async table => (await db.query('select count(*)::int as n from public.' + table)).rows[0].n;
 const plan = async id => (await db.query('select * from public.plans where id=$1', [id])).rows[0];
 const reserve = async (id, user, message, focus = null) => server(async () =>
  (await db.query('select public.reserve_coach_turn($1,$2,$3,$4) as result', [id,user,message,focus])).rows[0].result);
 const complete = async (id, user, proposal = null, reply = 'Here is a draft for your review.', source = null) => server(async () =>
  (await db.query('select public.complete_coach_turn($1,$2,$3,$4::jsonb,$5) as result', [id,user,reply,JSON.stringify(proposal),source])).rows[0].result);
 const accept = async (id, user = alice) => as(user, async () =>
  (await db.query('select public.accept_coach_proposal($1) as result', [id])).rows[0].result);
 const reject = (id, user = alice) => as(user, () => db.query('select public.reject_coach_proposal($1)', [id]));
 const draftBody = changes => ({id:randomUUID(), summary:'A flexible synthetic plan', rationale:'Fits the requested time.', scope:'The selected three-day period.', changes});
 // Direct service fixtures deliberately permit malformed/stale drafts to test the confirmation boundary.
 async function seedDraft(changes, user = alice) {
  const turnId = randomUUID(), proposal = draftBody(changes);
  await server(async () => {
   await db.query("insert into public.coach_turns(id,user_id,user_message,status,assistant_message,created_at) values($1,$2,'Synthetic fixture','completed','Review the synthetic draft.',now()-interval '2 minutes')", [turnId,user]);
   await db.query('insert into public.coach_proposals(id,user_id,turn_id,summary,rationale,scope,changes) values($1,$2,$3,$4,$5,$6,$7::jsonb)', [proposal.id,user,turnId,proposal.summary,proposal.rationale,proposal.scope,JSON.stringify(changes)]);
   await db.query('update public.coach_turns set proposal_id=$1 where id=$2', [proposal.id,turnId]);
  });
  return {...proposal, turnId};
 }
 const editChange = (snapshot, title = 'Adjusted synthetic plan') => ({
  ...newChange(snapshot.id), expected_version:snapshot.version, title,
  structured_payload:structure(10), before:snapshot,
 });
 const manual = (title, version, user = alice, id = planId) => as(user, () =>
  db.query('select public.save_plan($1,$2,$3,$4,$5)', [id,title,'workout','Manual synthetic instructions',version]));

 try {
  await db.exec("create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$; grant usage on schema auth to authenticated,anon,service_role; grant execute on function auth.uid() to authenticated,anon,service_role;");
  for (const user of [alice,bob,limitedMinute,limitedDay,reservationUser,timeoutUser,raceUser,globalUser,globalPool]) await db.query('insert into auth.users values($1)', [user]);
  const migrations = new URL('../../backend/supabase/migrations/', import.meta.url);
  for (const filename of fs.readdirSync(migrations).filter(f => f.endsWith('.sql')).sort()) {
   await db.exec(fs.readFileSync(new URL(filename,migrations),'utf8'));
  }
  let first;
  await t.test('server completion persists an unconfirmed draft without creating a plan', async () => {
   const turn = await reserve(randomUUID(), alice, 'Synthetic request for a three-day routine.');
   assert.equal(turn.created,true);
   first = draftBody([newChange(planId)]);
   const completed = await complete(turn.turn.id,alice,first);
   assert.equal(completed.turn.status,'completed');
   assert.equal(completed.turn.proposal_id,first.id);
   assert.equal(completed.proposal.status,'pending');
   assert.equal(await count('plans'),0);
   assert.equal(await count('plan_versions'),0);
   const replay = await complete(turn.turn.id,alice,draftBody([newChange()]),'A duplicate response must not replace the first.');
   assert.deepEqual(replay,completed);
   assert.equal(await count('coach_proposals'),1);
  });
  await t.test('clients can read only their drafts and cannot fabricate turns or proposal status', async () => {
   await as(alice,async () => {
    assert.equal(await count('coach_proposals'),1);
    await assert.rejects(db.query("update public.coach_proposals set status='accepted' where id=$1",[first.id]), {code:'42501'});
    await assert.rejects(db.query("insert into public.coach_turns(id,user_id,user_message) values($1,$2,'Forged')",[randomUUID(),alice]), {code:'42501'});
    await assert.rejects(db.query('select public.reserve_coach_turn($1,$2,$3)',[randomUUID(),alice,'Forbidden']), {code:'42501'});
    await assert.rejects(db.query('select public.complete_coach_turn($1,$2,$3)',[randomUUID(),alice,'Forbidden']), {code:'42501'});
   });
   await as(bob,async () => {
    assert.equal(await count('coach_proposals'),0);
    assert.equal(await count('coach_turns'),0);
   });
   await assert.rejects(accept(first.id,bob),{code:'42501'});
   await assert.rejects(reject(first.id,bob),{code:'42501'});
  });
  await t.test('accepting once creates a structured historical snapshot; retry adds nothing', async () => {
   const result = await accept(first.id);
   assert.deepEqual(result,[{plan_id:planId,version:1}]);
   assert.deepEqual(await accept(first.id),result);
   assert.equal(await count('plans'),1);
   assert.equal(await count('plan_versions'),1);
   assert.deepEqual((await plan(planId)).structured_payload,structure());
   assert.deepEqual((await db.query('select structured_payload from public.plan_versions where plan_id=$1',[planId])).rows[0].structured_payload,structure());
   await assert.rejects(reject(first.id),{code:'P0001'});
  });
  await t.test('an accepted adjustment creates a new version without touching actual activity', async () => {
   const activityId = randomUUID();
   await as(alice, () => db.query('select public.log_activity($1,$2,$3)',[activityId,'Synthetic completed walk',12]));
   const beforeActivity = (await db.query('select * from public.activities where id=$1',[activityId])).rows[0];
   const proposal = await seedDraft([editChange(await plan(planId))]);
   assert.deepEqual(await accept(proposal.id),[{plan_id:planId,version:2}]);
   assert.equal(await count('plan_versions'),2);
   assert.deepEqual((await db.query('select * from public.activities where id=$1',[activityId])).rows[0],beforeActivity);
  });
  await t.test('manual edits clear obsolete structure, preserve old snapshots and remain idempotent', async () => {
   await manual('Manually edited plan',2);
   await manual('Manually edited plan',2);
   const updated = await plan(planId);
   assert.equal(updated.version,3);
   assert.equal(updated.structured_payload,null);
   const revisions = (await db.query('select version,structured_payload from public.plan_versions where plan_id=$1 order by version',[planId])).rows;
   assert.equal(revisions.length,3);
   assert.deepEqual(revisions[1].structured_payload,structure(10));
   assert.equal(revisions[2].structured_payload,null);
  });
  await t.test('stale proposals cannot overwrite a newer manual edit', async () => {
   const proposal = await seedDraft([editChange(await plan(planId))]);
   await manual('Newer manual edit',3);
   await assert.rejects(accept(proposal.id),{code:'40001'});
   assert.equal((await plan(planId)).version,4);
   assert.equal((await db.query('select status from public.coach_proposals where id=$1',[proposal.id])).rows[0].status,'pending');
  });
  await t.test('a misleading before card is rejected even when its version number is current', async () => {
   const before = {...await plan(planId),title:'Not the actual original'};
   const proposal = await seedDraft([editChange(before)]);
   await assert.rejects(accept(proposal.id),{code:'40001'});
   assert.equal((await plan(planId)).version,4);
  });
  await t.test('a later conflict rolls back all earlier changes and snapshots in a batch', async () => {
   const newId = randomUUID();
   const current = await plan(planId);
   const stale = {...current,version:current.version-1};
   const proposal = await seedDraft([newChange(newId),editChange(stale)]);
   const versions = await count('plan_versions');
   await assert.rejects(accept(proposal.id),{code:'40001'});
   assert.equal(await plan(newId),undefined);
   assert.equal(await count('plan_versions'),versions);
   assert.equal((await db.query('select status from public.coach_proposals where id=$1',[proposal.id])).rows[0].status,'pending');
  });
  await t.test('direct plan writes cannot bypass version checks or take another user’s plan', async () => {
   await as(alice,async () => {
    await assert.rejects(db.query("update public.plans set title='Bypass' where id=$1",[planId]),{code:'42501'});
    await assert.rejects(db.query("insert into public.plans(id,title,kind,instructions) values($1,'Bypass','workout','Bypass')",[randomUUID()]),{code:'42501'});
   });
   await assert.rejects(manual('Cross-user update',4,bob),{code:'40001'});
   const stolen = await seedDraft([editChange(await plan(planId))],bob);
   await assert.rejects(accept(stolen.id,bob),{code:'40001'});
   assert.equal((await plan(planId)).user_id,alice);
  });
  await t.test('rejecting is idempotent and rejected proposals never create plans', async () => {
   const id = randomUUID(), proposal = await seedDraft([newChange(id)]);
   await reject(proposal.id);
   await reject(proposal.id);
   await assert.rejects(accept(proposal.id),{code:'P0001'});
   assert.equal(await plan(id),undefined);
  });
  await t.test('confirmation independently rejects malformed structure, duplicate targets and invalid versions', async () => {
   const invalid = [
    change => { change.structured_payload.items[0].minutes = -1; },
    change => { change.structured_payload.items[0].minutes = 241; },
    change => { delete change.structured_payload.items[0].minutes; },
    change => { change.structured_payload.items = []; },
    change => { change.structured_payload.items = Array.from({length:31},() => structure().items[0]); },
    change => { change.structured_payload.period = 'x'.repeat(241); },
    change => { change.expected_version = -1; },
    change => { change.expected_version = 1.5; },
    change => { change.expected_version = 2147483647; },
    change => { change.plan_id = 'not-a-uuid'; },
    change => { change.before = {}; },
    change => { delete change.before; },
    change => { change.kind = 'medical'; },
   ];
   const versions = await count('plan_versions');
   for (const mutate of invalid) {
    const change = newChange(); mutate(change);
    const proposal = await seedDraft([change]);
    await assert.rejects(accept(proposal.id),{code:'22023'});
   }
   const change = newChange(), duplicate = await seedDraft([change,change]);
   await assert.rejects(accept(duplicate.id),{code:'22023'});
   assert.equal(await count('plan_versions'),versions);
  });
  await t.test('turn/proposal foreign keys prevent owner mismatch and linking another turn’s draft', async () => {
   const turnId = randomUUID();
   await server(async () => {
    await db.query("insert into public.coach_turns(id,user_id,user_message) values($1,$2,'FK fixture')",[turnId,bob]);
    await assert.rejects(db.query("insert into public.coach_proposals(id,user_id,turn_id,summary,rationale,scope,changes) values($1,$2,$3,'S','R','Today',$4::jsonb)",[randomUUID(),alice,turnId,JSON.stringify([newChange()])]),{code:'23503'});
    await assert.rejects(db.query('update public.coach_turns set proposal_id=$1 where id=$2',[first.id,turnId]),{code:'23503'});
    await db.query("update public.coach_turns set status='failed',error_code='TEST_COMPLETE' where id=$1",[turnId]);
   });
  });
  await t.test('reserving retries reuses the exact request and blocks a second simultaneous model call', async () => {
   const id = randomUUID();
   const firstReservation = await reserve(id,reservationUser,'Synthetic request');
   assert.equal(firstReservation.created,true);
   const retry = await reserve(id,reservationUser,'Synthetic request');
   assert.equal(retry.created,false);
   assert.equal(retry.turn.id,id);
   await assert.rejects(reserve(id,reservationUser,'Different request'),{code:'P0001',message:'COACH_REQUEST_CONFLICT'});
   await assert.rejects(reserve(id,bob,'Synthetic request'),{code:'P0001',message:'COACH_REQUEST_CONFLICT'});
   await assert.rejects(reserve(randomUUID(),reservationUser,'Concurrent request'),{code:'P0001',message:'COACH_BUSY'});
   await complete(id,reservationUser,null,'A follow-up question.');
   assert.equal((await reserve(randomUUID(),reservationUser,'Next request')).created,true);
  });
  await t.test('expired processing requests become failed and are never paid retries under the same ID', async () => {
   const id = randomUUID();
   await reserve(id,timeoutUser,'Synthetic timeout');
   await server(() => db.query("update public.coach_turns set created_at=now()-interval '91 seconds' where id=$1",[id]));
   const retry = await reserve(id,timeoutUser,'Synthetic timeout');
   assert.equal(retry.created,false);
   assert.equal(retry.turn.status,'failed');
   assert.equal(retry.turn.error_code,'TURN_TIMEOUT');
   await assert.rejects(complete(id,timeoutUser),{code:'P0001',message:'COACH_TURN_NOT_PROCESSING'});
   const next = await reserve(randomUUID(),timeoutUser,'Explicit new attempt');
   assert.equal(next.created,true);
   await complete(next.turn.id,timeoutUser,null,'A fresh response.');
  });
  await t.test('minute and UTC-day limits count failed attempts while allowing exact retries', async () => {
   let firstId;
   await server(async () => {
    for(let i=0;i<5;i++) {
     const id=randomUUID(); firstId ??= id;
     await db.query("insert into public.coach_turns(id,user_id,user_message,status,error_code) values($1,$2,'Limited fixture','failed','TEST')",[id,limitedMinute]);
    }
    for(let i=0;i<50;i++) {
     await db.query("insert into public.coach_turns(id,user_id,user_message,status,error_code,created_at) values($1,$2,'Daily fixture','failed','TEST',date_trunc('day',now() at time zone 'UTC') at time zone 'UTC')",[randomUUID(),limitedDay]);
    }
   });
   await assert.rejects(reserve(randomUUID(),limitedMinute,'Over minute limit'),{code:'P0001',message:'COACH_RATE_LIMIT_MINUTE'});
   assert.equal((await reserve(firstId,limitedMinute,'Limited fixture')).created,false);
   await assert.rejects(reserve(randomUUID(),limitedDay,'Over day limit'),{code:'P0001',message:'COACH_RATE_LIMIT_DAY'});
  });
  await t.test('a new proposal supersedes older pending drafts, but never changes active plans', async () => {
   const older = await seedDraft([newChange()]);
   const turn = await reserve(randomUUID(),alice,'Synthetic revised request');
   const next = draftBody([newChange()]);
   const plans = await count('plans'), versions = await count('plan_versions');
   const response = await complete(turn.turn.id,alice,next,'An updated draft.',older.id);
   assert.equal(response.proposal.id,next.id);
   assert.equal((await db.query('select status from public.coach_proposals where id=$1',[older.id])).rows[0].status,'rejected');
   await assert.rejects(accept(older.id),{code:'40001'});
   assert.equal(await count('plans'),plans);
   assert.equal(await count('plan_versions'),versions);
  });
  await t.test('invalid completion leaves the turn processing and existing draft intact', async () => {
   const older = await seedDraft([newChange()]);
   const turn = await reserve(randomUUID(),alice,'Synthetic invalid completion');
   const invalid = draftBody([newChange()]); invalid.changes[0].structured_payload.items[0].minutes = -2;
   await assert.rejects(complete(turn.turn.id,alice,invalid),{code:'22023'});
   // A table failure after superseding older drafts must roll back those status changes too.
   const failsDuringInsert = {...draftBody([newChange()]),summary:''};
   await assert.rejects(complete(turn.turn.id,alice,failsDuringInsert),{code:'23514'});
   assert.equal((await db.query('select status from public.coach_turns where id=$1',[turn.turn.id])).rows[0].status,'processing');
   assert.equal((await db.query('select status from public.coach_proposals where id=$1',[older.id])).rows[0].status,'pending');
   assert.equal((await db.query('select count(*)::int as n from public.coach_proposals where id=$1',[invalid.id])).rows[0].n,0);
   await assert.rejects(complete(turn.turn.id,bob),{code:'42501'});
   await complete(turn.turn.id,alice,null,'A question without a replacement proposal.');
   assert.equal((await db.query('select status from public.coach_proposals where id=$1',[older.id])).rows[0].status,'rejected');
  });
  await t.test('focus context persists, participates in idempotency and must belong to the caller', async () => {
   const id=randomUUID();
   const focused=await reserve(id,alice,'Adjust this plan',planId);
   assert.equal(focused.turn.focus_plan_id,planId);
   assert.equal((await reserve(id,alice,'Adjust this plan',planId)).created,false);
   await assert.rejects(reserve(id,alice,'Adjust this plan',null),{code:'P0001',message:'COACH_REQUEST_CONFLICT'});
   await assert.rejects(reserve(randomUUID(),bob,'Adjust another user plan',planId),{code:'42501'});
   await complete(id,alice,null,'A focused follow-up.');
  });
  await t.test('already accepted or concurrently rejected source drafts cannot be replaced by a duplicate draft', async () => {
   for (const decision of ['accepted','rejected']) {
    const original=await seedDraft([newChange()],raceUser);
    if(decision==='accepted') await accept(original.id,raceUser);
    const turn=await reserve(randomUUID(),raceUser,'Refine the original ' + decision + ' fixture');
    if(decision==='rejected') await reject(original.id,raceUser);
    const replacement=draftBody([newChange()]);
    const proposals=await count('coach_proposals'), plans=await count('plans');
    await assert.rejects(complete(turn.turn.id,raceUser,replacement,'A late model response.',original.id),
      {code:'P0001',message:'COACH_CONTEXT_CHANGED'});
    assert.equal(await count('coach_proposals'),proposals);
    assert.equal(await count('plans'),plans);
    assert.equal((await db.query('select status from public.coach_turns where id=$1',[turn.turn.id])).rows[0].status,'processing');
    await server(() => db.query("update public.coach_turns set status='failed',error_code='COACH_CONTEXT_CHANGED' where id=$1",[turn.turn.id]));
   }
  });
  await t.test('the global UTC-day cap bounds combined accounts without preventing exact retries', async () => {
   const current=(await db.query("select count(*)::int as n from public.coach_turns where created_at >= (date_trunc('day',now() at time zone 'UTC') at time zone 'UTC') and created_at < (date_trunc('day',now() at time zone 'UTC') at time zone 'UTC') + interval '1 day'")).rows[0].n;
   await server(async () => {
    for(let i=current;i<2000;i++) await db.query("insert into public.coach_turns(id,user_id,user_message,status,error_code) values($1,$2,'Global quota fixture','failed','TEST')",[randomUUID(),globalPool]);
   });
   await assert.rejects(reserve(randomUUID(),globalUser,'Over shared daily budget'),{code:'P0001',message:'COACH_RATE_LIMIT_GLOBAL'});
   const existing=(await db.query('select id,user_message,focus_plan_id from public.coach_turns where user_id=$1 order by created_at limit 1',[reservationUser])).rows[0];
   assert.equal((await reserve(existing.id,reservationUser,existing.user_message,existing.focus_plan_id)).created,false);
  });
  await t.test('anonymous callers cannot read drafts or call any coach mutation', async () => {
   await role('anon',null,async () => {
    await assert.rejects(db.exec('select * from public.coach_turns'),{code:'42501'});
    await assert.rejects(db.exec('select * from public.coach_proposals'),{code:'42501'});
    await assert.rejects(db.query('select public.accept_coach_proposal($1)',[first.id]),{code:'42501'});
    await assert.rejects(db.query('select public.reject_coach_proposal($1)',[first.id]),{code:'42501'});
    await assert.rejects(db.query('select public.reserve_coach_turn($1,$2,$3)',[randomUUID(),alice,'Forbidden']),{code:'42501'});
   });
  });
 } finally { await db.close(); }
});


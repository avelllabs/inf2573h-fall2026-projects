import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';

const marker = (enabled, extra = {}) => `--- Forme onboarding v1 ---\n${Object.entries({
  'Terms version': '2026-12-02', 'Optional health storage': enabled ? 'Yes' : 'No',
  'Optional health AI context': 'No', ...extra,
}).map(([key, value]) => `${key}: ${JSON.stringify(value)}`).join('\n')}\n--- End Forme onboarding ---`;

test('database enforces optional health consent, owned erasure/export and bounded retention', async t => {
  const db = new PGlite(), alice = randomUUID(), bob = randomUUID(), deleted = randomUUID();
  async function as(owner, fn, role = 'authenticated', anonymous = false) {
    await db.exec(`set role ${role}`);
    await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)", [owner ?? '', JSON.stringify({ sub: owner, is_anonymous: anonymous })]);
    try { return await fn(); } finally { await db.exec('reset role'); }
  }
  const value = async (sql, args = []) => (await db.query(sql, args)).rows[0].result;
  const profile = (patch, owner = alice) => as(owner, () => value('select public.save_wellness_profile($1) result', [JSON.stringify(patch)]));
  const consent = (enabled, extra = {}, owner = alice) => profile({ considerations: marker(enabled, extra) }, owner);
  const body = (id = randomUUID(), owner = alice) => as(owner, () => value("select public.save_body_record($1,'2026-12-03',70,175,null,null,null,null,null,null,'','manual') result", [id]));
  const sleep = (hours, date = '2026-12-03') => as(alice, () => value('select public.save_sleep($1,$2,null) result', [date, hours]));
  const checkIn = energy => as(alice, () => db.query('select public.daily_check_in($1)', [energy]));
  const exportPage = (cursor = null, limit = 100, owner = alice, anonymous = false) => as(owner,
    () => value('select public.export_account_data($1,$2) result', [cursor, limit]), 'authenticated', anonymous);
  let legacyId;
  try {
    await db.exec("create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to anon,authenticated,service_role;grant execute on function auth.uid() to anon,authenticated,service_role;");
    await db.query('insert into auth.users values($1),($2)', [alice, bob]);
    const dir = new URL('../../backend/supabase/migrations/', import.meta.url);
    const files = fs.readdirSync(dir).filter(f => f.endsWith('.sql')).sort();
    const privacy = files.find(f => f.endsWith('_health_privacy_enforcement_export_retention.sql'));
    for (const f of files.filter(f => f < privacy)) await db.exec(fs.readFileSync(new URL(f, dir), 'utf8'));
    legacyId = randomUUID(); await body(legacyId);
    await profile({ considerations: 'Legacy sensitive context', sleep_target_hours: 8, allergies: 'Legacy allergy' });
    await db.exec(fs.readFileSync(new URL(privacy, dir), 'utf8'));
    for (const f of files.filter(f => f > privacy)) {
      try { await db.exec(fs.readFileSync(new URL(f, dir), 'utf8')); }
      catch (error) { throw new Error(`${f}: ${error.message}`, { cause: error }); }
    }

    await t.test('default off rejects new health facts through RPC and direct column grants', async () => {
      await assert.rejects(body(), /HEALTH_STORAGE_CONSENT_REQUIRED/);
      await assert.rejects(sleep(8), /HEALTH_STORAGE_CONSENT_REQUIRED/);
      await assert.rejects(checkIn(3), /HEALTH_STORAGE_CONSENT_REQUIRED/);
      await as(alice, () => assert.rejects(db.query("insert into public.sleep_records(local_date,hours) values('2026-12-02',8)"), /HEALTH_STORAGE_CONSENT_REQUIRED/));
      await as(alice, () => assert.rejects(db.query('insert into public.check_ins(energy) values(3)'), /HEALTH_STORAGE_CONSENT_REQUIRED/));
      await as(alice, () => assert.rejects(db.query("update public.wellness_profiles set allergies='New sensitive allergy' where user_id=$1", [alice]), /HEALTH_STORAGE_CONSENT_REQUIRED/));
      await assert.rejects(profile({ sleep_target_hours: 7 }), /HEALTH_STORAGE_CONSENT_REQUIRED/);
    });

    await t.test('unchanged legacy values, retries, removing data and training remain available', async () => {
      await body(legacyId);
      await profile({ goal: 'Build a training habit', sleep_target_hours: 8, considerations: 'Legacy sensitive context' });
      await profile({ sleep_target_hours: null, allergies: null, considerations: '' });
      await as(alice, () => db.query("select public.save_plan($1,'Simple workout','workout','Ten minute walk',0)", [randomUUID()]));
      await profile({ experience: 'New to training', equipment: 'Chair' });
      const records = await as(alice, () => db.query('select id from public.body_records'));
      assert(records.rows.some(row => row.id === legacyId));
    });

    await t.test('parser rejects duplicate, malformed, mismatched and obsolete consent without throwing', async () => {
      const valid = marker(true);
      const bad = [null, '', marker(true, { 'Terms version': 'old' }), valid + '\n' + valid,
        valid.replace('--- End Forme onboarding ---', ''), valid + '\n--- Forme onboarding v1 ---',
        valid + '\n--- Forme onboarding v1', '--- End Forme onboarding\n' + valid,
        valid.replace('Optional health storage: "Yes"', 'Optional health storage: "Yes"\nUnrelated: "1"\nUnrelated: "2"\nUnrelated: "3"'),
        valid.replace('Optional health storage: "Yes"', 'Optional health storage: true'),
        valid.replace('Optional health storage: "Yes"', 'Optional health storage: "Yes"\nOptional health storage: "No"\nOptional health storage: "Yes"'),
        valid.replace('Optional health storage: "Yes"', 'Optional health storage: invalid'),
        valid.replace('Optional health storage: "Yes"', 'Optional health storage: "Yes"\nbroken line')];
      for (const raw of bad) assert.equal(await value('select private.health_storage_allowed($1) result', [raw]), false);
      assert.equal(await value('select private.health_storage_allowed($1) result', [valid]), true);
      assert.equal(await value('select private.health_storage_allowed($1) result', [valid.replaceAll('\n', '\r\n')]), true);
    });

    await t.test('consent permits explicit details, withdrawal retains history but rejects new facts', async () => {
      await consent(true, { 'Height in cm': '175' });
      await body(); await sleep(8); await checkIn(3);
      await profile({ experience: 'New to training\n' + marker(true, { 'Usual sleep hours': '8' }) });
      await consent(false, { 'Height in cm': '175' });
      await sleep(8); await checkIn(3); // identical upsert is not new collection
      await assert.rejects(sleep(7), /HEALTH_STORAGE_CONSENT_REQUIRED/);
      await assert.rejects(checkIn(4), /HEALTH_STORAGE_CONSENT_REQUIRED/);
      await assert.rejects(body(), /HEALTH_STORAGE_CONSENT_REQUIRED/);
      await assert.rejects(consent(false, { 'Height in cm': '180' }), /HEALTH_STORAGE_CONSENT_REQUIRED/);
      await consent(false); // explicit removal remains possible
      await profile({ experience: 'Intermediate\n' + marker(true) });
    });

    await t.test('write and withdrawal acquire the same owner advisory lock and later writes see revocation', async () => {
      // PGlite has one session: this verifies the real lock contract and ordering,
      // not an independent multi-session race or cloud concurrency claim.
      await db.exec('begin');
      await consent(true); await sleep(7);
      const before = await db.query("select classid,objid from pg_locks where locktype='advisory' and granted");
      assert(before.rows.length > 0);
      await consent(false);
      const after = await db.query("select classid,objid from pg_locks where locktype='advisory' and granted");
      assert(before.rows.every(lock => after.rows.some(other => other.classid === lock.classid && other.objid === lock.objid)));
      await db.exec('commit');
      await assert.rejects(sleep(6), /HEALTH_STORAGE_CONSENT_REQUIRED/);
    });

    await t.test('physical delete is owned and retry-safe; earlier soft-deleted rows stay hidden', async () => {
      await as(bob, () => assert.rejects(db.query('select public.delete_body_record($1)', [legacyId]), { code: '42501' }));
      await as(alice, () => db.query('select public.delete_body_record($1)', [legacyId]));
      await as(alice, () => db.query('select public.delete_body_record($1)', [legacyId]));
      assert.equal((await db.query('select count(*)::int n from public.body_records where id=$1', [legacyId])).rows[0].n, 0);
      await consent(true); await assert.rejects(body(legacyId), { code: '40001' });
      const hidden = await body();
      await db.query('update public.body_records set deleted_at=now() where id=$1', [hidden.id]);
      assert.equal((await as(alice, () => db.query('select id from public.body_records where id=$1', [hidden.id]))).rows.length, 0);
      assert.equal((await db.query('select count(*)::int n from public.body_records where id=$1', [hidden.id])).rows[0].n, 1);
    });

    await t.test('export pages contain only owned allowlisted data and never claim truncation is complete', async () => {
      await consent(true, {}, bob); const other = await body(randomUUID(), bob);
      await db.query("insert into private.push_devices(token,user_id,platform,timezone,weekly_recap,comeback) values('ExponentPushToken[SYNTHETIC_PRIVATE_TOKEN]', $1,'ios','UTC',true,true)", [alice]);
      const sessionId = randomUUID();
      const hasSessions = (await db.query("select to_regclass('public.coach_sessions') is not null present")).rows[0].present;
      if (hasSessions) await as(null, () => db.query('select public.reserve_coach_turn_v3($1,$2,$3,null,null,$4)', [randomUUID(), alice, 'Synthetic export conversation', sessionId]), 'service_role');
      let cursor = null, all = [], pages = 0;
      do {
        const page = await exportPage(cursor, 1); pages++;
        assert.equal(page.version, 1); assert.equal(page.snapshot_consistent, false);
        assert(page.records.length <= 1);
        assert.equal(page.complete, page.next_cursor === null);
        all.push(...page.records); cursor = page.next_cursor;
        assert(pages < 50);
      } while (cursor);
      assert(all.length > 3); assert(pages > 1);
      assert(all.every(row => row.data.user_id === alice));
      if (hasSessions) {
        assert(all.some(row => row.table === 'coach_sessions' && row.data.id === sessionId));
        assert(all.some(row => row.table === 'coach_turns' && row.data.session_id === sessionId));
        await as(alice, () => db.query('select public.delete_coach_session($1)', [sessionId]));
        const afterDelete = await exportPage();
        assert.equal(afterDelete.complete, true);
        assert(!afterDelete.records.some(row => row.table === 'coach_sessions' && row.data.id === sessionId));
        assert(!afterDelete.records.some(row => row.table === 'coach_turns' && row.data.session_id === sessionId));
      }
      const output = JSON.stringify(all);
      assert(!output.includes(bob)); assert(!output.includes(other.id)); assert(!output.includes('SYNTHETIC_PRIVATE_TOKEN'));
      assert.equal(new Set(all.map(row => row.table + ':' + row.key)).size, all.length);
      await assert.rejects(exportPage(null, 101), { code: '22023' });
      await assert.rejects(exportPage({ table: 0, key: '', user_id: bob }), { code: '22023' });
      await assert.rejects(exportPage({ table: 99, key: '' }), { code: '22023' });
      await assert.rejects(exportPage(null, 1, alice, true), { code: '42501' });
      await assert.rejects(exportPage(null, 1, deleted), { code: '42501' });
      await as(null, () => assert.rejects(db.query('select public.export_account_data()'), { code: '42501' }), 'anon');
    });

    await t.test('retention physically clears only expired outbox rows in bounded service-only batches', async () => {
      // Historical pending metadata is cleanup input even after the legacy export
      // path is disabled by the independent analytics migration.
      for (let i = 0; i < 3; i++) await db.query("insert into private.product_analytics_outbox(user_id,dedup_id,event_name,created_at) values($1,$2,'form_workout_load_adjustment_confirmed',now()-interval '8 days')", [alice, randomUUID()]);
      await as(alice, () => assert.rejects(db.query('select public.cleanup_product_analytics_outbox(1)'), { code: '42501' }));
      assert.equal(await as(null, () => value('select public.cleanup_product_analytics_outbox(2) result'), 'service_role'), 2);
      assert.equal(await as(null, () => value('select public.cleanup_product_analytics_outbox(2) result'), 'service_role'), 1);
      assert.equal(await as(null, () => value('select public.cleanup_product_analytics_outbox(2) result'), 'service_role'), 0);
      await as(null, () => assert.rejects(db.query('select public.cleanup_product_analytics_outbox(10001)'), { code: '22023' }), 'service_role');
    });

    await t.test('export stops at its byte budget and explicitly continues without losing large rows', async () => {
      const originalCount = (await db.query('select count(*)::int n from public.coach_turns where user_id=$1 and deleted_at is null', [alice])).rows[0].n;
      for (let i = 0; i < 40; i++) await db.query("insert into public.coach_turns(id,user_id,user_message,assistant_message,status) values($1,$2,$3,$4,'failed')", [randomUUID(), alice, 's'.repeat(4000), 'r'.repeat(12000)]);
      const first = await exportPage({ table: 20, key: '' });
      assert.equal(first.complete, false);
      assert(first.records.length > 0 && first.records.length < 40);
      assert(Buffer.byteLength(JSON.stringify(first.records), 'utf8') <= 524288);
      const second = await exportPage(first.next_cursor);
      assert.equal(second.complete, true);
      assert.equal(first.records.filter(row => row.table === 'coach_turns').length + second.records.filter(row => row.table === 'coach_turns').length, originalCount + 40);
      assert.equal(new Set([...first.records, ...second.records].map(row => row.table + ':' + row.key)).size, first.records.length + second.records.length);
    });
  } finally { await db.close(); }
});

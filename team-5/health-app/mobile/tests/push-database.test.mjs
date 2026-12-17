import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

test('push devices are account-isolated, nudges respect local time and caps, and only the server can send', async () => {
  const db = new PGlite();
  const [alice, bob, carol, dave] = Array.from({ length: 4 }, randomUUID);
  async function role(name, user, fn, anonymous = false) {
    await db.exec('set role ' + name);
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user ?? '']);
    await db.query("select set_config('request.jwt.claims',$1,false)", [JSON.stringify({ sub: user, is_anonymous: anonymous })]);
    try { return await fn(); } finally { await db.exec('reset role'); }
  }
  const as = (user, fn) => role('authenticated', user, fn);
  const server = fn => role('service_role', null, fn);
  const token = name => `ExponentPushToken[TEST${name}abcdefgh]`;
  const register = (user, name, tz = 'America/Toronto', recap = true, comeback = true, platform = 'ios') => as(user, () =>
    db.query('select public.register_push_device($1,$2,$3,$4,$5)', [token(name), platform, tz, recap, comeback]));
  const devices = async () => (await db.query('select token,user_id,timezone,weekly_recap,comeback from private.push_devices order by token')).rows;
  const seen = (name, at) => db.query('update private.push_devices set last_seen_at=$2 where token=$1', [token(name), at]);
  const candidates = now => server(async () => (await db.query('select user_id,kind,local_date::text,tokens from public.push_nudge_candidates($1)', [now])).rows);
  const claimRaw = (user, kind, date, now = date + 'T22:00:00Z') => server(async () => (await db.query('select public.claim_push_delivery($1,$2,$3,$4) as result', [user, kind, date, now])).rows[0].result);
  const claim = async (...args) => Boolean(await claimRaw(...args));
  try {
    await db.exec("create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$; grant usage on schema auth to authenticated,anon,service_role; grant execute on function auth.uid() to authenticated,anon,service_role;");
    for (const user of [alice, bob, carol, dave]) await db.query('insert into auth.users values($1)', [user]);
    const migrations = new URL('../../backend/supabase/migrations/', import.meta.url);
    for (const filename of fs.readdirSync(migrations).filter(f => f.endsWith('.sql')).sort()) await db.exec(fs.readFileSync(new URL(filename, migrations), 'utf8'));

    // Registration: signed-in only, validated, unknown time zones fall back to UTC.
    await assert.rejects(as(null, () => db.query('select public.register_push_device($1,$2,$3,$4,$5)', [token('A'), 'ios', 'UTC', true, true])), /Sign in required/);
    await assert.rejects(role('authenticated',alice,()=>db.query('select public.register_push_device($1,$2,$3,$4,$5)',[token('A'),'ios','UTC',true,true]),true), /Sign in required/);
    await assert.rejects(role('authenticated',alice,()=>db.query('select public.unregister_push_device($1)',[token('A')]),true), /Sign in required/);
    await assert.rejects(as(alice, () => db.query('select public.register_push_device($1,$2,$3,$4,$5)', ['not-a-token', 'ios', 'UTC', true, true])), /PUSH_INVALID_DEVICE/);
    await assert.rejects(as(alice, () => db.query('select public.register_push_device($1,$2,$3,$4,$5)', [token('A'), 'web', 'UTC', true, true])), /PUSH_INVALID_DEVICE/);
    await register(alice, 'A', 'Not/AZone');
    assert.equal((await devices())[0].timezone, 'UTC');
    await register(alice, 'A', 'America/Toronto');
    assert.equal((await devices()).length, 1);

    // Clients can never read tokens or call the server-side functions.
    await assert.rejects(as(alice, () => db.query('select * from private.push_devices')), /permission denied/);
    await assert.rejects(as(alice, () => db.query('select * from public.push_nudge_candidates()')), /permission denied/);
    await assert.rejects(as(alice, () => db.query("select public.claim_push_delivery($1,'comeback',current_date)", [alice])), /permission denied/);
    await assert.rejects(as(alice, () => db.query("select public.check_push_cron_secret('x')")), /permission denied/);
    await assert.rejects(as(alice, () => db.query('select public.forget_push_tokens($1)', [[token('A')]])), /permission denied/);
    await assert.rejects(role('anon', null, () => db.query('select public.register_push_device($1,$2,$3,$4,$5)', [token('Z'), 'ios', 'UTC', true, true])), /permission denied/);
    await assert.rejects(server(() => db.query('select public.register_push_device($1,$2,$3,$4,$5)', [token('Z'), 'ios', 'UTC', true, true])), /permission denied/);

    // A phone that switches accounts moves its token; the old account cannot unregister it.
    await register(bob, 'A', 'Europe/London');
    assert.equal((await devices())[0].user_id, bob);
    await as(alice, () => db.query('select public.unregister_push_device($1)', [token('A')]));
    assert.equal((await devices()).length, 1);
    await as(bob, () => db.query('select public.unregister_push_device($1)', [token('A')]));
    assert.equal((await devices()).length, 0);

    // At most ten devices per account.
    for (let i = 0; i < 12; i++) { await register(dave, 'D' + String(i).padStart(2, '0'), 'UTC'); await seen('D' + String(i).padStart(2, '0'), new Date(Date.UTC(2026, 9, 1, 0, i))); }
    await register(dave, 'D99', 'UTC');
    assert.equal((await devices()).filter(d => d.user_id === dave).length, 10);
    const daves = (await devices()).filter(d => d.user_id === dave).map(d => d.token);
    await server(() => db.query('select public.forget_push_tokens($1)', [daves]));
    assert.equal((await devices()).length, 0);

    // Sunday 2026-10-25, 22:00 UTC = 18:00 in Toronto (EDT), 23:00 in London.
    const sunday6pmToronto = '2026-10-25T22:00:00Z';
    await register(alice, 'A', 'America/Toronto');
    await seen('A', '2026-10-24T12:00:00Z');
    await register(bob, 'B', 'Europe/London');
    await seen('B', '2026-10-24T12:00:00Z');
    await register(carol, 'C', 'America/Toronto', true, true, 'android');
    await seen('C', '2026-10-10T12:00:00Z');
    let due = await candidates(sunday6pmToronto);
    assert.deepEqual(due.map(r => [r.user_id, r.kind]).sort(), [[alice, 'weekly_recap'], [carol, 'comeback']].sort(), 'only people at 18:00 local; quiet 15 days wins over recap');
    assert.equal(due.find(r => r.user_id === alice).local_date, '2026-10-25');
    assert.deepEqual(due.find(r => r.user_id === alice).tokens, [token('A')]);
    assert.equal((await candidates('2026-10-25T21:00:00Z')).length, 0, '17:00 in Toronto, 22:00 in London');
    assert.equal((await candidates('2026-10-24T22:00:00Z')).filter(r => r.kind === 'weekly_recap').length, 0, 'recap only on Sunday');
    await register(dave,'QuarterHour','Asia/Kathmandu');await seen('QuarterHour','2026-10-24T12:00:00Z');
    assert.equal((await candidates('2026-10-25T12:00:00Z')).some(r=>r.user_id===dave),false,'17:45 local is too early');
    assert.equal((await candidates('2026-10-25T12:15:00Z')).find(r=>r.user_id===dave)?.local_date,'2026-10-25','15-minute Cron reaches quarter-hour timezones at18:00');

    // A stale discovery must not deliver after opt-out, sign-out or a token's account reassignment.
    await register(alice, 'A', 'America/Toronto', false, false);await seen('A', '2026-10-24T12:00:00Z');
    assert.equal(await claim(alice,'weekly_recap','2026-10-25'),false);
    await register(bob,'A','America/Toronto');await seen('A','2026-10-24T12:00:00Z');
    assert.equal(await claim(alice,'weekly_recap','2026-10-25'),false);
    await register(alice,'A','America/Toronto');await seen('A','2026-10-24T12:00:00Z');
    // Provider token cleanup cannot remove a token that was refreshed after the send snapshot.
    await server(()=>db.query('select public.forget_push_tokens($1,$2)',[[token('A')],'2026-10-23T12:00:00Z']));
    assert((await devices()).some(d=>d.token===token('A')));

    // Claims: one per person per local day, so a rerun or overlap never double-sends.
    const claimed = await claimRaw(alice, 'weekly_recap', '2026-10-25');
    assert.deepEqual(claimed.tokens,[token('A')]);assert.equal(claimed.user_id,alice);
    const generation = (await db.query('select registration_id from private.push_devices where token=$1',[token('A')])).rows[0].registration_id;
    assert.deepEqual(claimed.registrations,{[token('A')]:generation},'claim binds the same locked device registration');
    assert.equal(await claim(alice, 'weekly_recap', '2026-10-25'), false);
    assert.equal(await claim(alice, 'comeback', '2026-10-25'), false);
    due = await candidates(sunday6pmToronto);
    assert.deepEqual(due.map(r => r.user_id), [carol]);

    // One comeback per quiet stretch; a new visit resets it.
    assert.equal(await claim(carol, 'comeback', '2026-10-25'), true);
    assert.equal((await candidates('2026-10-26T22:00:00Z')).filter(r => r.user_id === carol).length, 0);
    await seen('C', '2026-10-27T12:00:00Z');
    assert.equal((await candidates('2026-11-03T23:00:00Z')).find(r => r.user_id === carol)?.kind, 'comeback', 'quiet again 7 days later (EST after DST)');
    // Dormant over 30 days: no more comebacks.
    assert.equal((await candidates('2026-12-01T23:00:00Z')).filter(r => r.user_id === carol).length, 0);

    // Turning a nudge off removes it; turning both off removes the person.
    await register(alice, 'A', 'America/Toronto', false, true);
    await seen('A', '2026-10-30T12:00:00Z');
    assert.equal((await candidates('2026-11-01T23:00:00Z')).filter(r => r.user_id === alice).length, 0);

    // Weekly cap: three pushes in seven days.
    for (const day of ['2026-11-10', '2026-11-11', '2026-11-12']) {
      await db.query("insert into private.push_deliveries(user_id,local_date,kind,sent_at) values($1,$2,'comeback',now())", [bob, day]);
    }
    assert.equal(await claim(bob, 'weekly_recap', '2026-11-13'), false);

    // Cron secret: generated by the migration, 64 hex characters, wrong values fail.
    const secret = (await db.query('select secret from private.push_cron_secret')).rows[0].secret;
    assert.match(secret, /^[0-9a-f]{64}$/);
    const check = value => server(async () => (await db.query('select public.check_push_cron_secret($1) as ok', [value])).rows[0].ok);
    assert.equal(await check(secret), true);
    assert.equal(await check(secret.slice(0, 63) + (secret[63] === 'a' ? 'b' : 'a')), false);
    assert.equal(await check(''), false);
    assert.equal(await check(null), false);

    // Deleting an account removes its devices and receipts.
    await db.query('delete from auth.users where id=$1', [carol]);
    assert.equal((await db.query('select count(*)::int as n from private.push_deliveries where user_id=$1', [carol])).rows[0].n, 0);
    assert(!(await devices()).some(d => d.user_id === carol));
  } finally { await db.close(); }
});

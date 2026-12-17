import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import { syntheticHealthConsent } from './helpers/health-consent.mjs';

const a='11111111-1111-4111-8111-111111111111', b='22222222-2222-4222-8222-222222222222';
const plan='33333333-3333-4333-8333-333333333333';
const meal='44444444-4444-4444-8444-444444444444';
const activity='55555555-5555-4555-8555-555555555555';
test('product database enforces ownership, history and reward rules',async t=>{
 const db=new PGlite();
 try {
 await db.exec(`create role anon; create role authenticated; create role service_role bypassrls; create schema auth;
 create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 grant usage on schema auth to authenticated,anon; grant execute on function auth.uid() to authenticated,anon;
 insert into auth.users values('${a}'),('${b}');`);
 const dir=new URL('../../backend/supabase/migrations/',import.meta.url);
 for(const filename of fs.readdirSync(dir).filter(f=>f.endsWith('.sql')).sort())await db.exec(fs.readFileSync(new URL(filename,dir),'utf8'));
 async function as(user,fn){await db.exec('set role authenticated');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[user]);try{return await fn();}finally{await db.exec('reset role');}}
 await as(a,()=>db.query('select public.save_wellness_profile($1)',[JSON.stringify({considerations:syntheticHealthConsent})]));
 const count=async table=>(await db.query(`select count(*)::int as n from public.${table}`)).rows[0].n;
 const save=(title,version)=>db.query('select public.save_plan($1,$2,$3,$4,$5)',[plan,title,'workout','Walk 20 minutes',version]);
 await t.test('initial plan persists and a lost-response retry creates no second revision',()=>as(a,async()=>{await save('Walk',0);await save('Walk',0);assert.equal(await count('plans'),1);assert.equal(await count('plan_versions'),1);}));
 await t.test('editing produces an immutable historical revision',()=>as(a,async()=>{await save('Gentle walk',1);await save('Gentle walk',1);const rows=(await db.query('select title,version from public.plan_versions order by version')).rows;assert.deepEqual(rows,[{title:'Walk',version:1},{title:'Gentle walk',version:2}]);}));
 await t.test('stale edits cannot overwrite a newer plan',()=>as(a,async()=>{await assert.rejects(save('Stale edit',1),{code:'40001'});assert.equal((await db.query('select version from public.plans')).rows[0].version,2);}));
 await t.test('another user cannot read plans or their history',()=>as(b,async()=>{assert.equal(await count('plans'),0);assert.equal(await count('plan_versions'),0);await assert.rejects(save('Steal plan',2),{code:'40001'});}));
 await t.test('clients cannot change ownership or manufacture history',()=>as(a,async()=>{await assert.rejects(db.query('update public.plans set user_id=$1 where id=$2',[b,plan]),{code:'42501'});await assert.rejects(db.exec('delete from public.plan_versions'),{code:'42501'});}));
 await t.test('manual meal retries are idempotent',()=>as(a,async()=>{const q=()=>db.query('select public.log_meal($1,$2,$3,$4,$5,$6)',[meal,'Synthetic test rice',300,8,60,3]);await q();await q();assert.equal(await count('meals'),1);}));
 await t.test('retry IDs cannot silently discard a changed meal',()=>as(a,async()=>{await assert.rejects(db.query('select public.log_meal($1,$2,$3,$4,$5,$6)',[meal,'Changed rice',500,8,60,3]),{code:'P0001'});}));
 await t.test('database rejects invalid nutrition even without client validation',()=>as(a,async()=>{await assert.rejects(db.query('select public.log_meal($1,$2,$3,$4,$5,$6)',['66666666-6666-4666-8666-666666666666','Invalid',-1,0,0,0]),{code:'23514'});}));
 await t.test('rest-day check-in gives coins once, including repeated updates',()=>as(a,async()=>{await db.query('select public.daily_check_in($1)',[3]);await db.query('select public.daily_check_in($1)',[4]);assert.equal(await count('check_ins'),1);assert.equal(await count('reward_ledger'),1);assert.equal(Number((await db.query('select public.reward_balance() as n')).rows[0].n),5);}));
 await t.test('repeated and additional activities cannot farm daily coins',()=>as(a,async()=>{for(const id of [activity,activity,'77777777-7777-4777-8777-777777777777'])await db.query('select public.log_activity($1,$2,$3)',[id,'Synthetic walk',20]);assert.equal(await count('activities'),2);assert.equal(Number((await db.query('select public.reward_balance() as n')).rows[0].n),15);}));
 await t.test('clients cannot grant themselves rewards',()=>as(a,async()=>{await assert.rejects(db.query("insert into public.reward_ledger(user_id,kind,amount) values($1,'activity',999)",[a]),{code:'42501'});}));
 await t.test('invalid activity cannot issue a reward',()=>as(b,async()=>{await assert.rejects(db.query('select public.log_activity($1,$2,$3)',['88888888-8888-4888-8888-888888888888','Invalid',0]),{code:'23514'});assert.equal(await count('reward_ledger'),0);}));
 await t.test('another user cannot see any logs, check-ins or rewards',()=>as(b,async()=>{for(const table of ['meals','activities','check_ins','reward_ledger'])assert.equal(await count(table),0);assert.equal(Number((await db.query('select public.reward_balance() as n')).rows[0].n),0);}));
 await t.test('anonymous requests cannot read or mutate product data',async()=>{await db.exec('set role anon');try{await assert.rejects(db.exec('select * from public.plans'),{code:'42501'});await assert.rejects(db.exec('select public.daily_check_in(3)'),{code:'42501'});}finally{await db.exec('reset role');}});
 }finally{await db.close();}
});

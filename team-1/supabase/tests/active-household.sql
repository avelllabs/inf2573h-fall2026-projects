-- Run with psql -v ON_ERROR_STOP=1 -f supabase/tests/active-household.sql
-- against a disposable database with the migrations BEFORE active_household applied.
-- Fixtures, the migration, and all test changes are rolled back together.
\set ON_ERROR_STOP on
begin;

create function pg_temp.check_that(ok boolean, label text) returns void
language plpgsql as $$
begin
  if ok is distinct from true then raise exception 'FAIL: %', label; end if;
  raise notice 'PASS: %', label;
end;
$$;

-- Pre-migration accounts: A has a personal fridge and most recently joined B's.
insert into auth.users (id, email, raw_user_meta_data) values
  ('90000000-0000-0000-0000-000000000001', 'active-a@example.test', '{}'),
  ('90000000-0000-0000-0000-000000000002', 'active-b@example.test', '{}'),
  ('90000000-0000-0000-0000-000000000003', 'active-c@example.test', '{}');
update public.households set name = 'personal A' where created_by = '90000000-0000-0000-0000-000000000001';
update public.households set name = 'shared B', invite_code = 'AHPR1BBB' where created_by = '90000000-0000-0000-0000-000000000002';
update public.households set name = 'other C' where created_by = '90000000-0000-0000-0000-000000000003';
update public.household_members set joined_at = '2020-01-01';
insert into public.household_members (household_id, user_id, joined_at)
select id, '90000000-0000-0000-0000-000000000001', '2020-01-02'
from public.households where name = 'shared B';
insert into public.items (household_id, name, best_by, added_by)
select id, 'personal food', current_date + 5, created_by from public.households where name = 'personal A';

\ir ../migrations/20261019000955_active_household.sql

-- Use a temp fixture map so assertions can also address rows hidden by RLS.
create temp table fixture_fridges as select name, id from public.households
where created_by in ('90000000-0000-0000-0000-000000000001', '90000000-0000-0000-0000-000000000002', '90000000-0000-0000-0000-000000000003');
grant select on fixture_fridges to authenticated, service_role;

select pg_temp.check_that(
  (select active_household_id from public.household_preferences where user_id = '90000000-0000-0000-0000-000000000001') =
  (select id from fixture_fridges where name = 'shared B'), 'backfill preserves newest membership');

insert into auth.users (id, email, raw_user_meta_data)
values ('90000000-0000-0000-0000-000000000004', 'active-new@example.test', '{}');
select pg_temp.check_that(
  (select p.active_household_id = h.id from public.household_preferences p
    join public.households h on h.created_by = p.user_id
    where p.user_id = '90000000-0000-0000-0000-000000000004'), 'new account selects starter fridge');

set local role authenticated;
select set_config('request.jwt.claim.sub', '90000000-0000-0000-0000-000000000001', true);
select pg_temp.check_that(public.get_active_household() = (select id from fixture_fridges where name = 'shared B'), 'mobile resolver uses backfill');
select public.set_active_household((select id from fixture_fridges where name = 'personal A'));
select pg_temp.check_that(public.get_active_household() = (select id from fixture_fridges where name = 'personal A'), 'explicit selection beats latest join');
select pg_temp.check_that((select count(*) from public.household_members where user_id = auth.uid()) = 2, 'switch preserves memberships');
select pg_temp.check_that((select count(*) from public.items where name = 'personal food') = 1, 'switch preserves inventory');
select pg_temp.check_that((select count(*) from public.household_preferences) = 1, 'RLS only exposes own selection');

-- Test both the RPC boundary and direct table writes; neither may select C.
do $$
begin
  begin
    perform public.set_active_household((select id from fixture_fridges where name = 'other C'));
    raise exception 'FAIL: non-member RPC accepted';
  exception when insufficient_privilege then raise notice 'PASS: non-member RPC refused'; end;
  begin
    update public.household_preferences set active_household_id = (select id from fixture_fridges where name = 'other C') where user_id = auth.uid();
    raise exception 'FAIL: non-member direct update accepted';
  exception when foreign_key_violation then raise notice 'PASS: composite FK refuses non-member direct update'; end;
  begin
    perform public.get_active_household('90000000-0000-0000-0000-000000000002');
    raise exception 'FAIL: another user resolver accepted';
  exception when insufficient_privilege then raise notice 'PASS: cannot resolve another user selection'; end;
  begin
    update public.household_preferences set user_id = '90000000-0000-0000-0000-000000000002' where user_id = auth.uid();
    raise exception 'FAIL: reassigned selection owner';
  exception when insufficient_privilege then raise notice 'PASS: cannot reassign selection owner'; end;
  begin
    insert into public.household_preferences (user_id, active_household_id)
    values ('90000000-0000-0000-0000-000000000003', (select id from fixture_fridges where name = 'other C'));
    raise exception 'FAIL: inserted another user preference';
  exception when insufficient_privilege then raise notice 'PASS: cannot insert another user selection'; end;
end;
$$;
with changed as (
  update public.household_preferences set active_household_id = (select id from fixture_fridges where name = 'shared B')
  where user_id = '90000000-0000-0000-0000-000000000002' returning user_id
) select pg_temp.check_that((select count(*) from changed) = 0, 'cannot update another user selection');

do $$
begin
  begin
    perform public.join_household('INVALID!');
    raise exception 'FAIL: invalid invite accepted';
  exception when raise_exception then
    if sqlerrm <> 'invalid invite code' then raise; end if;
    raise notice 'PASS: invalid invite refused';
  end;
end;
$$;
select pg_temp.check_that(public.get_active_household() = (select id from fixture_fridges where name = 'personal A'), 'failed join preserves selection');
select public.join_household('  ahpr1bbb  ');
select pg_temp.check_that(public.get_active_household() = (select id from fixture_fridges where name = 'shared B'), 'rejoining existing membership selects it');
select public.join_household('AHPR1BBB');
select pg_temp.check_that((select count(*) from public.household_members where user_id = auth.uid()) = 2, 'repeated join does not duplicate membership');

-- A first-time join adds membership and selects it together.
select set_config('request.jwt.claim.sub', '90000000-0000-0000-0000-000000000003', true);
select public.join_household('AHPR1BBB');
select pg_temp.check_that(public.get_active_household() = (select id from fixture_fridges where name = 'shared B'), 'first join selects shared fridge');
select pg_temp.check_that((select count(*) from public.household_members where user_id = auth.uid()) = 2, 'first join preserves starter membership');

-- Force selection failure to prove a new membership cannot be committed alone.
reset role;
create function pg_temp.reject_selection() returns trigger language plpgsql as $$
begin raise exception 'test selection failure'; end;
$$;
create trigger test_reject_selection before insert or update on public.household_preferences
for each row execute function pg_temp.reject_selection();
set local role authenticated;
select set_config('request.jwt.claim.sub', '90000000-0000-0000-0000-000000000004', true);
do $$
begin
  begin
    perform public.join_household('AHPR1BBB');
    raise exception 'FAIL: selection failure ignored';
  exception when raise_exception then
    if sqlerrm <> 'test selection failure' then raise; end if;
    raise notice 'PASS: join reports selection failure';
  end;
end;
$$;
select pg_temp.check_that((select count(*) from public.household_members where user_id = auth.uid()) = 1, 'failed selection rolls membership back');
reset role;
drop trigger test_reject_selection on public.household_preferences;

set local role service_role;
select pg_temp.check_that(public.get_active_household('90000000-0000-0000-0000-000000000001') =
  (select id from fixture_fridges where name = 'shared B'), 'server jobs resolve same selection');
reset role;

-- Leaving a selected household removes its preference; the remaining membership is the fallback.
set local role authenticated;
select set_config('request.jwt.claim.sub', '90000000-0000-0000-0000-000000000001', true);
delete from public.household_members where user_id = auth.uid() and household_id = (select id from fixture_fridges where name = 'shared B');
select pg_temp.check_that(public.get_active_household() = (select id from fixture_fridges where name = 'personal A'), 'removed membership falls back to remaining fridge');
delete from public.household_members where user_id = auth.uid();
select pg_temp.check_that(public.get_active_household() is null, 'no memberships resolves to null');
reset role;

select pg_temp.check_that(not has_function_privilege('anon', 'public.get_active_household(uuid)', 'execute'), 'anon cannot resolve households');
select pg_temp.check_that(not has_function_privilege('anon', 'public.set_active_household(uuid)', 'execute'), 'anon cannot select households');
select pg_temp.check_that(not has_function_privilege('anon', 'public.join_household(text)', 'execute'), 'anon cannot join households');
select pg_temp.check_that(not has_table_privilege('anon', 'public.household_preferences', 'select'), 'anon cannot read preferences');
rollback;

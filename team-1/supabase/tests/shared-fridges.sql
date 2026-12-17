begin;
create function public.test_assert(value boolean, message text) returns void language plpgsql as $$
begin if value is distinct from true then raise exception 'FAILED: %', message; end if; end;
$$;
select public.test_assert((select active_household_id from public.household_preferences where user_id = '10000000-0000-0000-0000-000000000001') =
 (select household_id from public.household_members where user_id = '10000000-0000-0000-0000-000000000002'), 'backfill preserves currently selected shared fridge');
select public.test_assert((select count(*) from public.household_members where user_id = '10000000-0000-0000-0000-000000000001') = 2, 'backfill preserves memberships');
select public.test_assert((select count(*) from public.items where name = 'Original food') = 1, 'backfill preserves inventory');
insert into auth.users (id, email) values ('10000000-0000-0000-0000-000000000004', 'new@example.test');
select public.test_assert((select s.active_household_id = m.household_id from public.household_preferences s join public.household_members m on m.user_id = s.user_id where s.user_id = '10000000-0000-0000-0000-000000000004'), 'signup selects starter fridge');
select public.test_assert(exists(select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'household_inventory_versions'), 'signal table is published');
select public.test_assert(not has_function_privilege('anon', 'public.join_household(text)', 'execute'), 'anonymous join denied');
select public.test_assert(not has_function_privilege('anon', 'public.set_active_household(uuid)', 'execute'), 'anonymous selection denied');
select public.test_assert(has_table_privilege('authenticated', 'public.household_preferences', 'update'), 'owner preference writes retain RLS and membership constraints');
select public.test_assert(not has_table_privilege('authenticated', 'public.household_inventory_versions', 'update'), 'direct signal writes denied');

-- Store nonmember identifiers before assuming the authenticated role.
select set_config('test.outsider', household_id::text, true) from public.household_members where user_id = '10000000-0000-0000-0000-000000000003';
select set_config('test.starter', household_id::text, true) from public.household_members where user_id = '10000000-0000-0000-0000-000000000001' and role = 'owner';
select set_config('test.shared', household_id::text, true) from public.household_members where user_id = '10000000-0000-0000-0000-000000000002';
select set_config('test.shared_code', invite_code, true) from public.households where id = current_setting('test.shared')::uuid;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
set local role authenticated;
select public.test_assert((select count(*) from public.household_preferences) = 1, 'only own selection readable');
select public.test_assert((select count(*) from public.household_inventory_versions) = 2, 'only member signals readable');
do $$ begin
  perform public.set_active_household(current_setting('test.outsider')::uuid);
  raise exception 'FAILED: nonmember selection accepted';
exception when insufficient_privilege then null; end; $$;
select public.set_active_household(current_setting('test.starter')::uuid);
select public.test_assert((select active_household_id from public.household_preferences) = current_setting('test.starter')::uuid, 'explicit selection persists');
select public.test_assert((select household_id from public.household_members where user_id = auth.uid() order by joined_at desc limit 1) = current_setting('test.starter')::uuid, 'legacy mobile sees selected fridge');
select public.join_household(lower('  ' || current_setting('test.shared_code') || '  '));
select public.set_active_household(current_setting('test.starter')::uuid);
select public.join_household(current_setting('test.shared_code'));
select public.join_household(current_setting('test.shared_code'));
select public.test_assert((select active_household_id from public.household_preferences) = current_setting('test.shared')::uuid, 'repeat join selects shared fridge atomically');
select public.test_assert((select count(*) from public.household_members where user_id = auth.uid()) = 2, 'repeat join does not duplicate or remove memberships');
do $$ begin
  perform public.join_household('BADCODE!');
  raise exception 'FAILED: invalid code accepted';
exception when raise_exception then
  if sqlerrm <> 'invalid invite code' then raise; end if;
end; $$;
select public.test_assert((select active_household_id from public.household_preferences) = current_setting('test.shared')::uuid, 'failed join leaves selection unchanged');
select public.test_assert((select count(*) from public.items where name = 'Original food' and household_id = current_setting('test.starter')::uuid) = 1, 'original inventory stays in starter');

-- Every supported inventory mutation emits a canonical-refresh signal.
select set_config('test.version', version::text, true) from public.household_inventory_versions where household_id = current_setting('test.shared')::uuid;
insert into public.items (id, household_id, name, best_by) values
 ('30000000-0000-0000-0000-000000000001', current_setting('test.shared')::uuid, 'Shared milk', current_date + 2),
 ('30000000-0000-0000-0000-000000000002', current_setting('test.shared')::uuid, 'Shared bread', current_date + 2);
update public.items set name = 'Edited milk' where id = '30000000-0000-0000-0000-000000000001';
insert into public.item_events (item_id, household_id, kind) values
 ('30000000-0000-0000-0000-000000000001', current_setting('test.shared')::uuid, 'used'),
 ('30000000-0000-0000-0000-000000000002', current_setting('test.shared')::uuid, 'tossed');
select public.test_assert((select version from public.household_inventory_versions where household_id = current_setting('test.shared')::uuid) = current_setting('test.version')::bigint + 5, 'add edit use toss all signal');
delete from public.items where id = '30000000-0000-0000-0000-000000000002';
select public.test_assert((select version from public.household_inventory_versions where household_id = current_setting('test.shared')::uuid) = current_setting('test.version')::bigint + 6, 'hard delete signals');
select public.test_assert(not exists(select 1 from public.items where household_id = current_setting('test.outsider')::uuid), 'nonmember inventory inaccessible');
reset role;
-- A second user shares the same canonical rows, while both starter memberships remain.
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
set local role authenticated;
select public.test_assert(exists(select 1 from public.items where name = 'Edited milk' and status = 'used'), 'housemate sees canonical use and edit');
reset role;
rollback;
\echo 'Shared fridge database checks passed.'

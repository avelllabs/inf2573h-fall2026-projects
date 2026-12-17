-- Disposable database only; run after all Smart Reminders migrations.
\set ON_ERROR_STOP on
begin;
create function pg_temp.check_that(ok boolean, label text) returns void language plpgsql as $$
begin
  if ok is distinct from true then raise exception 'FAIL: %', label; end if;
  raise notice 'PASS: %', label;
end;
$$;

select pg_temp.check_that(private.in_smart_reminder_window(added_at, best_by, local_day, zone) = expected, label)
from (values
  ('2030-05-24T12:00Z'::timestamptz, '2030-06-03'::date, '2030-06-01'::date, 'America/Toronto', true, '10-day shelf life includes exactly two days remaining'),
  ('2030-05-24T12:00Z', '2030-06-03', '2030-05-31', 'America/Toronto', false, '10-day shelf life excludes three days remaining'),
  ('2030-05-28T12:00Z', '2030-06-02', '2030-06-01', 'America/Toronto', true, '5-day shelf life includes one day remaining'),
  ('2030-05-28T12:00Z', '2030-06-02', '2030-05-31', 'America/Toronto', false, '5-day shelf life excludes two days remaining'),
  ('2030-05-16T12:00Z', '2030-06-05', '2030-06-01', 'America/Toronto', true, '20-day shelf life includes four days remaining'),
  ('2030-05-16T12:00Z', '2030-06-05', '2030-05-31', 'America/Toronto', false, '20-day shelf life excludes five days remaining'),
  ('2030-05-27T12:00Z', '2030-06-03', '2030-06-01', 'America/Toronto', false, 'fractional day threshold is not rounded up'),
  ('2030-05-31T12:00Z', '2030-06-03', '2030-06-02', 'America/Toronto', false, '3-day shelf life waits until best-before day'),
  ('2030-05-31T12:00Z', '2030-06-03', '2030-06-03', 'America/Toronto', true, '3-day shelf life qualifies on best-before day'),
  ('2030-06-03T12:00Z', '2030-06-03', '2030-06-03', 'America/Toronto', true, 'same-day shelf life qualifies without division by zero'),
  ('2030-06-04T12:00Z', '2030-06-03', '2030-06-02', 'America/Toronto', false, 'reversed date span does not qualify early'),
  ('2030-06-04T12:00Z', '2030-06-03', '2030-06-03', 'America/Toronto', true, 'reversed date span qualifies only on best-before day'),
  ('2030-05-24T12:00Z', '2030-06-03', '2030-06-04', 'America/Toronto', false, 'expired food never qualifies'),
  ('2030-05-25T01:00Z', '2030-06-03', '2030-06-01', 'America/Toronto', true, 'date added uses recipient local day at UTC boundary'),
  ('2030-05-25T01:00Z', '2030-06-03', '2030-06-01', 'UTC', false, 'UTC recipient uses its own date-added day')
) cases(added_at, best_by, local_day, zone, expected, label);

insert into auth.users (id, email, raw_user_meta_data) values
  ('83000000-0000-0000-0000-000000000001', 'shelf-life@example.test', '{}');
insert into auth.sessions (id, user_id) values
  ('84000000-0000-0000-0000-000000000001', '83000000-0000-0000-0000-000000000001');
insert into public.smart_reminder_devices (session_id, user_id, expo_push_token) values
  ('84000000-0000-0000-0000-000000000001', '83000000-0000-0000-0000-000000000001', 'ExpoPushToken[shelf-life]');
insert into public.smart_reminder_preferences (user_id, enabled, time_zone) values
  ('83000000-0000-0000-0000-000000000001', true, 'America/Toronto');
insert into public.items (household_id, name, best_by, created_at)
  select h.id, x.name, x.best_by::date, x.added_at::timestamptz
  from public.households h cross join (values
    ('Long shelf life', '2030-06-05', '2030-05-16T12:00Z'),
    ('Short shelf life', '2030-06-03', '2030-05-31T12:00Z')
  ) x(name, best_by, added_at)
  where h.created_by = '83000000-0000-0000-0000-000000000001';

set local role service_role;
create temp table claimed_shelf_life as select public.claim_smart_reminders('2030-06-01T21:00Z') as id;
select pg_temp.check_that((select count(*) from claimed_shelf_life) = 1,
  'claim includes four-day remainder on long shelf life and excludes two-day remainder on short shelf life');
select pg_temp.check_that((select name from public.smart_reminder_payload(
  (select id from claimed_shelf_life), '2030-06-01T21:00Z')) = 'Long shelf life', 'send-time check accepts the longer window');
create temp table shelf_recipe as select public.smart_reminder_recipe_payload(
  (select id from claimed_shelf_life), '2030-06-01T21:00Z') as value;
select pg_temp.check_that((select (ingredient ->> 'expiring')::boolean from shelf_recipe,
  jsonb_array_elements(value -> 'ingredients') ingredient where ingredient ->> 'name' = 'Long shelf life'),
  'recipe copy labels long-lived food expiring with four days remaining');
select pg_temp.check_that((select not (ingredient ->> 'expiring')::boolean from shelf_recipe,
  jsonb_array_elements(value -> 'ingredients') ingredient where ingredient ->> 'name' = 'Short shelf life'),
  'recipe copy excludes short-lived food even with only two days remaining');
reset role;

-- The expiry stays the same, so this specifically tests shelf-life revalidation.
update public.items set created_at = '2030-05-31T12:00Z'
  where name = 'Long shelf life' and household_id in (select id from public.households where created_by = '83000000-0000-0000-0000-000000000001');
set local role service_role;
select pg_temp.check_that((select count(*) from public.smart_reminder_payload(
  (select id from claimed_shelf_life), '2030-06-01T21:00Z')) = 0, 'shortened shelf life suppresses an already-claimed alert');
select pg_temp.check_that(public.smart_reminder_recipe_payload(
  (select id from claimed_shelf_life), '2030-06-01T21:00Z') is null, 'shortened shelf life also suppresses recipe payload');
reset role;

-- Changing an expiry recalculates its span from the original date added.
update public.items set best_by = '2030-06-01'
  where name = 'Short shelf life' and household_id in (select id from public.households where created_by = '83000000-0000-0000-0000-000000000001');
set local role service_role;
select pg_temp.check_that((select count(*) from public.claim_smart_reminders('2030-06-01T21:05Z')) = 1,
  'edited short shelf life can qualify on its new best-before day');
select pg_temp.check_that((select count(*) from public.claim_smart_reminders('2030-06-01T21:10Z')) = 0,
  'percentage threshold preserves deduplication');
reset role;
select pg_temp.check_that(not has_function_privilege('authenticated',
  'private.in_smart_reminder_window(timestamptz,date,date,text)', 'execute')
  and not has_function_privilege('anon', 'private.in_smart_reminder_window(timestamptz,date,date,text)', 'execute'),
  'threshold helper is worker-only');
rollback;

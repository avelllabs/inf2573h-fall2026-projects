-- Disposable database only; run after all Smart Reminders migrations.
\set ON_ERROR_STOP on
begin;
create function pg_temp.check_that(ok boolean, label text) returns void language plpgsql as $$
begin
  if ok is distinct from true then raise exception 'FAIL: %', label; end if;
  raise notice 'PASS: %', label;
end;
$$;
insert into auth.users (id, email, raw_user_meta_data) values
  ('81000000-0000-0000-0000-000000000001', 'smart-a@example.test', '{}'),
  ('81000000-0000-0000-0000-000000000002', 'smart-b@example.test', '{}');
insert into auth.sessions (id, user_id) values
  ('82000000-0000-0000-0000-000000000001', '81000000-0000-0000-0000-000000000001'),
  ('82000000-0000-0000-0000-000000000002', '81000000-0000-0000-0000-000000000001'),
  ('82000000-0000-0000-0000-000000000003', '81000000-0000-0000-0000-000000000002');
create temp table test_houses as select created_by as user_id, id from public.households
  where created_by in ('81000000-0000-0000-0000-000000000001', '81000000-0000-0000-0000-000000000002');
grant select on test_houses to authenticated, service_role;
insert into public.household_members (household_id, user_id)
  select id, '81000000-0000-0000-0000-000000000001' from test_houses where user_id = '81000000-0000-0000-0000-000000000002';
insert into public.items (household_id, name, best_by, status, created_at)
  select h.id, x.name, x.best_by::date, x.status::public.item_status,
    case when x.name = 'Tomorrow' then '2030-05-28T12:00Z'::timestamptz
      when x.name in ('Spinach', 'Added after time') then '2030-05-24T12:00Z'::timestamptz
      else '2030-05-30T12:00Z'::timestamptz end
  from test_houses h cross join (values
    ('Spinach','2030-06-03','active'), ('Tomorrow','2030-06-02','active'), ('Today','2030-06-01','active'),
    ('Later','2030-06-04','active'), ('Expired','2030-05-31','active'), ('Used','2030-06-03','used'),
    ('Tossed','2030-06-03','tossed'), ('Removed','2030-06-03','removed'), ('Added after time','2030-06-03','active')
  ) x(name,best_by,status) where h.user_id = '81000000-0000-0000-0000-000000000001';
insert into public.items (household_id, name, best_by, created_at)
  select id, 'Housemate food', '2030-06-03', '2030-05-24T12:00Z' from test_houses where user_id = '81000000-0000-0000-0000-000000000002';
-- Simulate creation/edit timestamps relative to the test clock, without changing the trigger's contract.
alter table public.items disable trigger track_reminder_expiry;
update public.items set expiry_changed_at = created_at where household_id in (select id from test_houses);
update public.items set expiry_changed_at = '2030-06-01T21:01Z' where name = 'Added after time' and household_id in (select id from test_houses);
alter table public.items enable trigger track_reminder_expiry;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"81000000-0000-0000-0000-000000000001","session_id":"82000000-0000-0000-0000-000000000001"}', true);
select public.register_smart_reminder_device('ExpoPushToken[one]');
select public.register_smart_reminder_device('ExpoPushToken[rotated]');
select pg_temp.check_that((select count(*) from public.smart_reminder_devices) = 1, 'token rotation updates one session');
select set_config('request.jwt.claims', '{"sub":"81000000-0000-0000-0000-000000000001","session_id":"82000000-0000-0000-0000-000000000002"}', true);
select public.register_smart_reminder_device('ExpoPushToken[two]');
select pg_temp.check_that((select count(*) from public.smart_reminder_devices) = 2, 'separate devices have separate registrations');
select public.unregister_smart_reminder_device();
select pg_temp.check_that((select count(*) from public.smart_reminder_devices) = 1, 'unregister only affects this session');
select public.register_smart_reminder_device('ExpoPushToken[two]');
insert into public.smart_reminder_preferences (time_zone) values ('America/Toronto');
insert into public.items (household_id, name, best_by, created_at)
  select id, 'RLS edit', '2030-06-10', '2030-05-30T12:00Z' from test_houses where user_id = auth.uid();
update public.items set best_by = '2030-06-11', expiry_changed_at = '1900-01-01' where name = 'RLS edit';
select pg_temp.check_that((select expiry_changed_at = now() from public.items where name = 'RLS edit'), 'normal member edits work and cannot forge expiry timestamp');
select pg_temp.check_that((select enabled from public.smart_reminder_preferences) = false, 'preferences default off');
do $$
begin
  begin
    perform public.register_smart_reminder_device('not-a-push-token');
    raise exception 'FAIL: malformed token accepted';
  exception when check_violation then raise notice 'PASS: malformed push token refused'; end;
  begin
    update public.smart_reminder_preferences set time_zone = 'Invalid/Timezone';
    raise exception 'FAIL: invalid zone accepted';
  exception when invalid_parameter_value then raise notice 'PASS: invalid time zone refused'; end;
  begin
    update public.smart_reminder_preferences set hour = 24;
    raise exception 'FAIL: invalid hour accepted';
  exception when check_violation then raise notice 'PASS: invalid hour refused'; end;
  begin
    update public.smart_reminder_preferences set user_id = '81000000-0000-0000-0000-000000000002';
    raise exception 'FAIL: preference owner changed';
  exception when insufficient_privilege then raise notice 'PASS: preference ownership protected'; end;
end;
$$;
reset role;
set local role service_role;
select pg_temp.check_that((select count(*) from public.claim_smart_reminders('2030-06-01T21:00Z')) = 0, 'disabled preferences queue nothing');
reset role;
update public.smart_reminder_preferences set enabled = true where user_id = '81000000-0000-0000-0000-000000000001';
set local role service_role;
select pg_temp.check_that((select count(*) from public.claim_smart_reminders('2030-06-01T20:59Z')) = 0, 'Toronto delivery waits until selected local time');
create temp table claimed as select public.claim_smart_reminders('2030-06-01T21:00Z') as id;
select pg_temp.check_that((select count(*) from claimed) = 6, '20-percent boundary, tomorrow and today each target two devices');
select pg_temp.check_that((select count(*) from private.smart_reminder_events) = 3, 'expired, future, resolved and after-time items excluded');
select pg_temp.check_that((select count(*) from public.claim_smart_reminders('2030-06-01T21:05Z')) = 0, 'overlapping jobs cannot claim sending deliveries');
select pg_temp.check_that((select count(*) from public.smart_reminder_payload((select id from claimed limit 1), '2030-06-01T21:00Z')) = 1, 'claimed alert is rechecked before send');
create temp table recipe_payload as select public.smart_reminder_recipe_payload((select id from claimed limit 1), '2030-06-01T21:00Z') as value;
select pg_temp.check_that((select value -> 'item' ->> 'item_id' is not null from recipe_payload), 'recipe payload includes the validated alert');
select pg_temp.check_that((select count(*) from recipe_payload, jsonb_array_elements(value -> 'ingredients')) = 6,
  'recipe ingredients include active non-expired food from only the alert household');
select pg_temp.check_that((select (ingredient ->> 'expiring')::boolean from recipe_payload,
  jsonb_array_elements(value -> 'ingredients') ingredient where ingredient ->> 'name' = 'Spinach'), '20-percent boundary is expiring for recipe copy');
select pg_temp.check_that((select not (ingredient ->> 'expiring')::boolean from recipe_payload,
  jsonb_array_elements(value -> 'ingredients') ingredient where ingredient ->> 'name' = 'Later'), 'fresh supporting ingredient is not labelled expiring');
select pg_temp.check_that(public.smart_reminder_recipe_payload('00000000-0000-0000-0000-000000000000', '2030-06-01T21:00Z') is null,
  'unknown delivery cannot expose recipe inventory');
reset role;
update auth.sessions set not_after = '2030-06-01T21:00Z' where id = '82000000-0000-0000-0000-000000000001';
set local role service_role;
select pg_temp.check_that((select count(*) from public.smart_reminder_payload(
  (select id from private.smart_reminder_deliveries where session_id = '82000000-0000-0000-0000-000000000001' limit 1),
  '2030-06-01T21:00Z')) = 0, 'expired auth session is suppressed after claim');
reset role;
update auth.sessions set not_after = null where id = '82000000-0000-0000-0000-000000000001';
update public.smart_reminder_preferences set enabled = false;
set local role service_role;
select pg_temp.check_that((select count(*) from public.smart_reminder_payload((select id from claimed limit 1), '2030-06-01T21:00Z')) = 0, 'opt-out suppresses already-claimed alert');
select pg_temp.check_that(public.smart_reminder_recipe_payload((select id from claimed limit 1), '2030-06-01T21:00Z') is null, 'opt-out also suppresses recipe payload');
reset role;
update public.smart_reminder_preferences set enabled = true;
update public.items set status = 'used' where name in ('Spinach','Tomorrow','Today') and household_id in (select id from test_houses);
set local role service_role;
select pg_temp.check_that((select count(*) from public.smart_reminder_payload((select id from claimed limit 1), '2030-06-01T21:00Z')) = 0, 'resolved item is suppressed after claim');
select pg_temp.check_that(public.smart_reminder_recipe_payload((select id from claimed limit 1), '2030-06-01T21:00Z') is null, 'resolved target cannot produce recipe copy');
reset role;
update public.items set status = 'active' where name in ('Spinach','Tomorrow','Today') and household_id in (select id from test_houses);
update public.household_preferences set active_household_id = (select id from test_houses where user_id = '81000000-0000-0000-0000-000000000002')
  where user_id = '81000000-0000-0000-0000-000000000001';
set local role service_role;
select pg_temp.check_that((select count(*) from public.smart_reminder_payload((select id from claimed limit 1), '2030-06-01T21:00Z')) = 0, 'switching household suppresses old alert');
select pg_temp.check_that(public.smart_reminder_recipe_payload((select id from claimed limit 1), '2030-06-01T21:00Z') is null, 'household switch cannot expose old recipe inventory');
select pg_temp.check_that((select count(*) from public.claim_smart_reminders('2030-06-01T21:05Z')) = 2, 'housemate-added food in active household qualifies');
reset role;
update public.household_preferences set active_household_id = (select id from test_houses where user_id = '81000000-0000-0000-0000-000000000001')
  where user_id = '81000000-0000-0000-0000-000000000001';

-- Explicit transient rejections retry with bounded exponential backoff.
set local role service_role;
select public.finish_smart_reminder((select id from claimed limit 1), 'retry', run_at => '2030-06-01T21:01Z');
select pg_temp.check_that((select count(*) from public.claim_smart_reminders('2030-06-01T21:05Z')) = 0, 'retry respects backoff');
select pg_temp.check_that((select count(*) from public.claim_smart_reminders('2030-06-01T21:06Z')) = 1, 'retry becomes claimable after backoff');
select public.finish_smart_reminder((select id from claimed limit 1), 'retry', run_at => '2030-06-01T21:06Z');
select pg_temp.check_that((select count(*) from public.claim_smart_reminders('2030-06-01T21:15Z')) = 0, 'second retry doubles backoff');
select pg_temp.check_that((select count(*) from public.claim_smart_reminders('2030-06-01T21:16Z')) = 1, 'third attempt becomes due');
select public.finish_smart_reminder((select id from claimed limit 1), 'retry', run_at => '2030-06-01T21:16Z');
select pg_temp.check_that((select status from private.smart_reminder_deliveries where id = (select id from claimed limit 1)) = 'error', 'retry cap ends after three attempts');
select pg_temp.check_that((select count(*) from private.smart_reminder_deliveries where status = 'unknown') >= 1, 'interrupted sends become uncertain rather than resent');
reset role;

-- Changing expiry creates a different target; editing back never repeats the old target.
update public.items set best_by = '2030-06-04' where name = 'Spinach' and household_id in (select id from test_houses);
set local role service_role;
select pg_temp.check_that((select count(*) from public.claim_smart_reminders('2030-06-02T21:00Z')) = 4, 'next-day clock and edited expiry recalculate eligibility');
select pg_temp.check_that((select count(*) from public.claim_smart_reminders('2030-06-02T21:05Z')) = 0, 'same item and expiry do not repeat on later runs');
select pg_temp.check_that((select count(*) from public.smart_reminder_payload((select id from claimed limit 1), '2030-06-02T21:00Z')) = 0, 'old-day work never leaks into a different delivery day');
reset role;

-- Authentication, session validity and RLS boundaries.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"81000000-0000-0000-0000-000000000002","session_id":"82000000-0000-0000-0000-000000000003"}', true);
select pg_temp.check_that((select count(*) from public.smart_reminder_devices) = 0, 'other user cannot read registrations');
select pg_temp.check_that((select count(*) from public.smart_reminder_preferences) = 0, 'other user cannot read preferences');
with changed as (update public.smart_reminder_preferences set enabled = false where user_id = '81000000-0000-0000-0000-000000000001' returning user_id)
  select pg_temp.check_that((select count(*) from changed) = 0, 'other user cannot change preferences');
select set_config('request.jwt.claims', '{"sub":"81000000-0000-0000-0000-000000000002","session_id":"82000000-0000-0000-0000-000000000001"}', true);
do $$
begin
  begin
    perform public.register_smart_reminder_device('ExpoPushToken[spoof]');
    raise exception 'FAIL: forged session accepted';
  exception when insufficient_privilege then raise notice 'PASS: cannot register another user session'; end;
end;
$$;
reset role;
delete from auth.sessions where id = '82000000-0000-0000-0000-000000000001';
select pg_temp.check_that((select count(*) from public.smart_reminder_devices where session_id = '82000000-0000-0000-0000-000000000001') = 0, 'revoked session removes its registration');
select pg_temp.check_that(not has_function_privilege('authenticated','public.claim_smart_reminders(timestamptz)','execute'), 'users cannot run delivery job');
select pg_temp.check_that(not has_function_privilege('authenticated','public.smart_reminder_recipe_payload(uuid,timestamptz)','execute')
  and not has_function_privilege('anon','public.smart_reminder_recipe_payload(uuid,timestamptz)','execute'), 'recipe inventory RPC is worker-only');
select pg_temp.check_that(not has_function_privilege('anon','public.register_smart_reminder_device(text)','execute'), 'anonymous role cannot register');
select pg_temp.check_that(not has_table_privilege('authenticated','private.smart_reminder_deliveries','select'), 'users cannot read delivery queue');
select pg_temp.check_that(not has_table_privilege('anon','public.smart_reminder_devices','select'), 'anonymous role cannot read devices');

-- Daylight-saving gaps/folds are resolved by PostgreSQL using the IANA time zone.
delete from private.smart_reminder_events where user_id = '81000000-0000-0000-0000-000000000001';
update public.items set status = 'removed' where household_id in (select id from test_houses);
update public.smart_reminder_preferences set hour = 2, minute = 30 where user_id = '81000000-0000-0000-0000-000000000001';
insert into public.items (household_id, name, best_by, created_at)
  select id, 'DST spring', '2027-03-16', '2027-03-06T12:00Z' from test_houses where user_id = '81000000-0000-0000-0000-000000000001';
set local role service_role;
select pg_temp.check_that((select count(*) from public.claim_smart_reminders('2027-03-14T07:29Z')) = 0, 'spring gap waits until shifted delivery time');
create temp table spring_claim as select public.claim_smart_reminders('2027-03-14T07:30Z') as id;
select pg_temp.check_that((select count(*) from spring_claim) = 1, 'nonexistent spring time shifts forward');
select public.finish_smart_reminder((select id from spring_claim), 'accepted', 'ticket-spring', 'ExpoPushToken[two]', run_at => '2027-03-14T07:30Z');
select pg_temp.check_that((select count(*) from public.smart_reminder_receipts('2027-03-14T07:44Z')) = 0, 'receipts wait fifteen minutes');
select pg_temp.check_that((select count(*) from public.smart_reminder_receipts('2027-03-14T07:45Z')) = 1, 'accepted tickets become due for receipt checks');
reset role;
update public.smart_reminder_devices set expo_push_token = 'ExpoPushToken[new]' where session_id = '82000000-0000-0000-0000-000000000002';
set local role service_role;
select pg_temp.check_that((select expo_push_token from public.smart_reminder_receipts('2027-03-14T07:45Z')) = 'ExpoPushToken[two]', 'receipt keeps sent token after rotation');
select public.retire_smart_reminder_device('82000000-0000-0000-0000-000000000002', 'ExpoPushToken[two]');
select pg_temp.check_that((select count(*) from public.smart_reminder_devices) = 1, 'old receipt cannot retire rotated device');
select public.finish_smart_reminder((select id from spring_claim), 'retry', source_ticket => 'older-ticket', run_at => '2027-03-14T07:45Z');
select pg_temp.check_that((select status from private.smart_reminder_deliveries where id = (select id from spring_claim)) = 'accepted', 'stale receipt cannot retry a newer accepted ticket');
select public.finish_smart_reminder((select id from spring_claim), 'provider_delivered', source_ticket => 'ticket-spring', run_at => '2027-03-14T07:45Z');
select pg_temp.check_that((select status from private.smart_reminder_deliveries where id = (select id from spring_claim)) = 'provider_delivered', 'provider delivery is distinct from acceptance');
reset role;
delete from private.smart_reminder_events where user_id = '81000000-0000-0000-0000-000000000001';
update public.items set status = 'removed' where name = 'DST spring' and household_id in (select id from test_houses);
update public.smart_reminder_preferences set hour = 1, minute = 30;
insert into public.items (household_id, name, best_by, created_at)
  select id, 'DST fall', '2027-11-09', '2027-10-30T12:00Z' from test_houses where user_id = '81000000-0000-0000-0000-000000000001';
set local role service_role;
select pg_temp.check_that((select count(*) from public.claim_smart_reminders('2027-11-07T05:30Z')) = 0, 'fall fold waits for standard-time occurrence');
create temp table fall_claim as select public.claim_smart_reminders('2027-11-07T06:30Z') as id;
select pg_temp.check_that((select count(*) from fall_claim) = 1, 'fall fold queues one alert');
select pg_temp.check_that((select count(*) from public.claim_smart_reminders('2027-11-07T06:35Z')) = 0, 'fall fold does not repeat an alert');
select public.finish_smart_reminder((select id from fall_claim), 'cancelled', run_at => '2027-11-07T06:35Z');
reset role;
update public.smart_reminder_preferences set hour = 2, minute = 0;
set local role service_role;
select pg_temp.check_that((select count(*) from public.claim_smart_reminders('2027-11-07T06:45Z')) = 0, 'unsent cancellation respects changed delivery time');
select pg_temp.check_that((select count(*) from public.claim_smart_reminders('2027-11-07T07:00Z')) = 1, 'unsent cancellation can qualify again without repeating a send');
reset role;
delete from public.household_members where user_id = '81000000-0000-0000-0000-000000000001'
  and household_id = (select id from test_houses where user_id = '81000000-0000-0000-0000-000000000001');
set local role service_role;
select pg_temp.check_that((select count(*) from public.smart_reminder_payload((select id from fall_claim), '2027-11-07T07:00Z')) = 0, 'membership removal suppresses already-claimed alert');
reset role;
rollback;

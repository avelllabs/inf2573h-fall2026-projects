begin;
-- Keep the shipped void registration RPC compatible. New clients require a receipt
-- read from the row that this transaction actually registered, never a 2xx alone.
create function private.register_push_device_confirmed(p_token text,p_platform text,p_timezone text,p_weekly_recap boolean,p_comeback boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_user uuid := auth.uid(); v_device private.push_devices;
begin
 if v_user is null or coalesce((nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'is_anonymous')::boolean,false) then raise exception 'Sign in required' using errcode='42501'; end if;
 perform public.register_push_device(p_token,p_platform,p_timezone,p_weekly_recap,p_comeback);
 select * into strict v_device from private.push_devices where token=p_token and user_id=v_user;
 return jsonb_build_object('user_id',v_device.user_id,'registration_id',v_device.registration_id,
  'platform',v_device.platform,'timezone',v_device.timezone,'weekly_recap',v_device.weekly_recap,
  'comeback',v_device.comeback,'confirmed_at',v_device.last_seen_at);
end $$;
create function public.register_push_device_confirmed(p_token text,p_platform text,p_timezone text,p_weekly_recap boolean,p_comeback boolean)
returns jsonb language sql security invoker set search_path='' as $$
 select private.register_push_device_confirmed(p_token,p_platform,p_timezone,p_weekly_recap,p_comeback)
$$;
revoke all on function private.register_push_device_confirmed(text,text,text,boolean,boolean),public.register_push_device_confirmed(text,text,text,boolean,boolean) from public,anon,authenticated,service_role;
grant execute on function private.register_push_device_confirmed(text,text,text,boolean,boolean),public.register_push_device_confirmed(text,text,text,boolean,boolean) to authenticated;

-- Explicit device diagnostics have a separate small quota, so testing never consumes
-- a weekly nudge. No tokens, health data or message bodies are retained here.
create table private.push_test_requests (
 user_id uuid not null references auth.users(id) on delete cascade,
 request_id uuid not null,
 registration_id uuid not null,
 status text not null default 'reserved' check(status in ('reserved','accepted','failed','unknown')),
 error_code text check(error_code in ('DeviceNotRegistered','MessageTooBig','MessageRateExceeded','MismatchSenderId','InvalidCredentials','ProviderError')),
 created_at timestamptz not null default clock_timestamp(),
 primary key(user_id,request_id),
 check((status='failed')=(error_code is not null))
);
create index push_test_requests_owner_time on private.push_test_requests(user_id,created_at);
alter table private.push_test_requests enable row level security;
revoke all on private.push_test_requests from public,anon,authenticated,service_role;

create function private.reserve_push_test(p_user_id uuid,p_request_id uuid,p_registration_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_existing private.push_test_requests; v_device private.push_devices; v_now timestamptz;
begin
 if p_user_id is null or p_request_id is null or p_registration_id is null then raise exception 'PUSH_INVALID_TEST' using errcode='22023'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('push-devices',0));
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('push-test:'||p_user_id::text,0));
 v_now := clock_timestamp();
 select * into v_existing from private.push_test_requests where user_id=p_user_id and request_id=p_request_id;
 if found then
  if v_existing.registration_id<>p_registration_id then raise exception 'PUSH_TEST_CONFLICT' using errcode='40001'; end if;
  return jsonb_build_object('request_id',p_request_id,'send',false,'status',v_existing.status,'error_code',v_existing.error_code);
 end if;
 select * into v_device from private.push_devices where user_id=p_user_id and registration_id=p_registration_id;
 if not found or not(v_device.weekly_recap or v_device.comeback) then raise exception 'PUSH_DEVICE_NOT_REGISTERED' using errcode='42501'; end if;
 if exists(select 1 from private.push_test_requests where user_id=p_user_id and created_at>v_now-interval '1 minute')
  or (select count(*) from private.push_test_requests where user_id=p_user_id and created_at>v_now-interval '24 hours')>=5 then
  raise exception 'PUSH_TEST_RATE_LIMIT' using errcode='P0001';
 end if;
 -- Bound retained diagnostic metadata per account. Exact requests never resend,
 -- including after an uncertain result; old registrations are invalidated on refresh.
 delete from private.push_test_requests t where t.user_id=p_user_id and t.created_at<v_now-interval '7 days'
  and not exists(select 1 from private.push_devices d where d.user_id=t.user_id and d.registration_id=t.registration_id);
 insert into private.push_test_requests(user_id,request_id,registration_id,created_at) values(p_user_id,p_request_id,p_registration_id,v_now);
 return jsonb_build_object('request_id',p_request_id,'send',true,'status','reserved','user_id',p_user_id,'registration_id',p_registration_id,'token',v_device.token);
end $$;
create function public.reserve_push_test(p_user_id uuid,p_request_id uuid,p_registration_id uuid)
returns jsonb language sql security invoker set search_path='' as $$ select private.reserve_push_test(p_user_id,p_request_id,p_registration_id) $$;

create function private.complete_push_test(p_user_id uuid,p_request_id uuid,p_registration_id uuid,p_status text,p_error_code text default null)
returns void language plpgsql security definer set search_path='' as $$
begin
 if p_status is null or p_status not in ('accepted','failed','unknown')
  or (p_status='failed')<>(p_error_code is not null)
  or (p_error_code is not null and p_error_code not in ('DeviceNotRegistered','MessageTooBig','MessageRateExceeded','MismatchSenderId','InvalidCredentials','ProviderError')) then
  raise exception 'PUSH_INVALID_TEST_RESULT' using errcode='22023';
 end if;
 update private.push_test_requests set status=p_status,error_code=p_error_code
 where user_id=p_user_id and request_id=p_request_id and registration_id=p_registration_id and status='reserved';
end $$;
create function public.complete_push_test(p_user_id uuid,p_request_id uuid,p_registration_id uuid,p_status text,p_error_code text default null)
returns void language sql security invoker set search_path='' as $$ select private.complete_push_test(p_user_id,p_request_id,p_registration_id,p_status,p_error_code) $$;
revoke all on function private.reserve_push_test(uuid,uuid,uuid),public.reserve_push_test(uuid,uuid,uuid),
 private.complete_push_test(uuid,uuid,uuid,text,text),public.complete_push_test(uuid,uuid,uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function private.reserve_push_test(uuid,uuid,uuid),public.reserve_push_test(uuid,uuid,uuid),
 private.complete_push_test(uuid,uuid,uuid,text,text),public.complete_push_test(uuid,uuid,uuid,text,text) to service_role;
commit;

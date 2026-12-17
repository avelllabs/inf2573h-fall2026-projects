begin;
-- Expo tickets/receipts are operational metadata, never proof of device delivery.
-- A registration generation protects new sign-ins and opt-ins from delayed provider errors.
alter table private.push_devices add column registration_id uuid not null default gen_random_uuid();
create function private.rotate_push_registration() returns trigger language plpgsql security invoker set search_path='' as $$
begin new.registration_id := gen_random_uuid(); return new; end $$;
create trigger rotate_push_registration before update on private.push_devices for each row execute function private.rotate_push_registration();
revoke all on function private.rotate_push_registration() from public,anon,authenticated,service_role;

-- Keep the old response fields so already shipped clients/workers remain compatible.
do $$ declare v_sql text; v_anchor text := 'return jsonb_build_object(''user_id'',p_user_id,''kind'',p_kind,''local_date'',p_local_date,''tokens'',v_tokens);';
begin
 v_sql := pg_get_functiondef('public.claim_push_delivery(uuid,text,date,timestamptz)'::regprocedure);
 if strpos(v_sql,v_anchor)=0 then raise exception 'PUSH_CLAIM_ANCHOR_CHANGED'; end if;
 v_sql := replace(v_sql,v_anchor,$patch$return jsonb_build_object('user_id',p_user_id,'kind',p_kind,'local_date',p_local_date,'tokens',v_tokens,
 'registrations',(select jsonb_object_agg(d.token,d.registration_id) from private.push_devices d where d.user_id=p_user_id and d.token=any(v_tokens)));$patch$);
 execute v_sql;
end $$;

create table private.push_receipts (
 ticket_id text primary key check(ticket_id ~ '^[A-Za-z0-9_-]{1,200}$'),
 user_id uuid not null,
 local_date date not null,
 token text check(token is null or token ~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{8,200}\]$'),
 registration_id uuid,
 payload_hash text not null check(payload_hash ~ '^[0-9a-f]{32}$'),
 status text not null default 'pending' check(status in ('pending','provider_accepted','provider_error','expired')),
 error_code text check(error_code in ('DeviceNotRegistered','MessageTooBig','MessageRateExceeded','MismatchSenderId','InvalidCredentials','ProviderError')),
 created_at timestamptz not null default clock_timestamp(),
 checked_at timestamptz,
 foreign key(user_id,local_date) references private.push_deliveries(user_id,local_date) on delete cascade,
 check((status='pending' and token is not null and registration_id is not null and error_code is null)
  or (status<>'pending' and token is null and registration_id is null)),
 check((status='provider_error')=(error_code is not null))
);
create index push_receipts_due on private.push_receipts(coalesce(checked_at,created_at),created_at) where status='pending';
create index push_receipts_owner on private.push_receipts(user_id,local_date);
create index push_receipts_retention on private.push_receipts(created_at);
alter table private.push_receipts enable row level security;
revoke all on private.push_receipts from public,anon,authenticated,service_role;

create function public.record_push_tickets(p_tickets jsonb) returns integer language plpgsql security definer set search_path='' as $$
declare v jsonb; v_existing private.push_receipts; v_count integer := 0;
begin
 if p_tickets is null or jsonb_typeof(p_tickets)<>'array' or jsonb_array_length(p_tickets)>100 then raise exception 'PUSH_INVALID_TICKETS' using errcode='22023'; end if;
 for v in select value from jsonb_array_elements(p_tickets) loop
  if jsonb_typeof(v)<>'object' or not(v ?& array['ticket_id','user_id','local_date','token','registration_id'])
   or (v-array['ticket_id','user_id','local_date','token','registration_id'])<>'{}'::jsonb
   or exists(select 1 from jsonb_each(v) x where jsonb_typeof(x.value)<>'string')
   or v->>'ticket_id' is null or (v->>'ticket_id') !~ '^[A-Za-z0-9_-]{1,200}$'
   or v->>'token' is null or (v->>'token') !~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{8,200}\]$'
   or v->>'user_id' is null or v->>'registration_id' is null or v->>'local_date' is null
   or (v->>'local_date') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'PUSH_INVALID_TICKETS' using errcode='22023'; end if;
  insert into private.push_receipts(ticket_id,user_id,local_date,token,registration_id,payload_hash)
   values(v->>'ticket_id',(v->>'user_id')::uuid,(v->>'local_date')::date,v->>'token',(v->>'registration_id')::uuid,md5(v::text)) on conflict do nothing;
  select * into strict v_existing from private.push_receipts where ticket_id=v->>'ticket_id';
  if v_existing.payload_hash<>md5(v::text) or v_existing.user_id<>(v->>'user_id')::uuid or v_existing.local_date<>(v->>'local_date')::date
   or (v_existing.status='pending' and (v_existing.token<>v->>'token' or v_existing.registration_id<>(v->>'registration_id')::uuid)) then
   raise exception 'PUSH_TICKET_CONFLICT' using errcode='40001';
  end if;
  v_count := v_count+1;
 end loop;
 return v_count;
end $$;

-- Immediate ticket errors use the same exact-generation cleanup as delayed receipts.
create function public.forget_push_registrations(p_devices jsonb) returns integer language plpgsql security definer set search_path='' as $$
declare v jsonb; v_count integer := 0; v_rows integer;
begin
 if p_devices is null or jsonb_typeof(p_devices)<>'array' or jsonb_array_length(p_devices)>100 then raise exception 'PUSH_INVALID_DEVICES' using errcode='22023'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('push-devices',0));
 for v in select value from jsonb_array_elements(p_devices) loop
  if jsonb_typeof(v)<>'object' or not(v ?& array['token','user_id','registration_id'])
   or (v-array['token','user_id','registration_id'])<>'{}'::jsonb
   or v->>'token' is null or v->>'user_id' is null or v->>'registration_id' is null then raise exception 'PUSH_INVALID_DEVICES' using errcode='22023'; end if;
  delete from private.push_devices where token=v->>'token' and user_id=(v->>'user_id')::uuid and registration_id=(v->>'registration_id')::uuid;
  get diagnostics v_rows = row_count; v_count := v_count+v_rows;
 end loop;
 return v_count;
end $$;

-- Bounded maintenance and polling; missing receipts can retry, but sending never retries.
create function public.pending_push_receipts() returns table(ticket_id text) language plpgsql security definer set search_path='' as $$
declare v_now timestamptz := clock_timestamp();
begin
 update private.push_receipts set status='expired',token=null,registration_id=null,checked_at=v_now
 where push_receipts.ticket_id in (select r.ticket_id from private.push_receipts r where r.status='pending' and r.created_at<=v_now-interval '24 hours' order by r.created_at limit 1000);
 delete from private.push_receipts where push_receipts.ticket_id in (select r.ticket_id from private.push_receipts r where r.status<>'pending' and r.created_at<v_now-interval '7 days' order by r.created_at limit 1000);
 return query select r.ticket_id from private.push_receipts r where r.status='pending'
  and r.created_at>v_now-interval '24 hours' and r.created_at<=v_now-interval '15 minutes'
  and (r.checked_at is null or r.checked_at<=v_now-interval '15 minutes')
  order by coalesce(r.checked_at,r.created_at),r.created_at,r.ticket_id limit 100;
end $$;

create function public.complete_push_receipts(p_results jsonb) returns integer language plpgsql security definer set search_path='' as $$
declare v jsonb; v_row private.push_receipts; v_count integer := 0; v_now timestamptz;
begin
 if p_results is null or jsonb_typeof(p_results)<>'array' or jsonb_array_length(p_results)>100 then raise exception 'PUSH_INVALID_RECEIPTS' using errcode='22023'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('push-devices',0));
 v_now := clock_timestamp();
 for v in select value from jsonb_array_elements(p_results) loop
  if jsonb_typeof(v)<>'object' or not(v ?& array['ticket_id','status','error_code'])
   or (v-array['ticket_id','status','error_code'])<>'{}'::jsonb or v->>'ticket_id' is null
   or v->>'status' is null or v->>'status' not in ('ok','error','pending')
   or ((v->>'status'='error')<>(v->>'error_code' is not null))
   or (v->>'error_code' is not null and v->>'error_code' not in ('DeviceNotRegistered','MessageTooBig','MessageRateExceeded','MismatchSenderId','InvalidCredentials','ProviderError')) then
   raise exception 'PUSH_INVALID_RECEIPTS' using errcode='22023';
  end if;
  select * into v_row from private.push_receipts where ticket_id=v->>'ticket_id' for update;
  if not found or v_row.status<>'pending' then continue; end if;
  if v_row.created_at<=v_now-interval '24 hours' then
   update private.push_receipts set status='expired',token=null,registration_id=null,checked_at=v_now where ticket_id=v_row.ticket_id;
  elsif v->>'status'='pending' then
   update private.push_receipts set checked_at=v_now where ticket_id=v_row.ticket_id;
  else
   if v->>'error_code'='DeviceNotRegistered' then
    delete from private.push_devices where token=v_row.token and user_id=v_row.user_id and registration_id=v_row.registration_id;
   end if;
   update private.push_receipts set status=case when v->>'status'='ok' then 'provider_accepted' else 'provider_error' end,
    error_code=v->>'error_code',token=null,registration_id=null,checked_at=v_now where ticket_id=v_row.ticket_id;
  end if;
  v_count := v_count+1;
 end loop;
 return v_count;
end $$;

-- Read-only diagnostics for authenticated dry runs. No recipient identifiers or secret values.
create function public.push_receipt_status() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('pending',(select count(*) from private.push_receipts where status='pending'),
  'due',(select count(*) from private.push_receipts where status='pending' and created_at>now()-interval '24 hours' and created_at<=now()-interval '15 minutes' and (checked_at is null or checked_at<=now()-interval '15 minutes')),
  'expired',(select count(*) from private.push_receipts where status='expired' or (status='pending' and created_at<=now()-interval '24 hours')),
  'provider_accepted_24h',(select count(*) from private.push_receipts where status='provider_accepted' and checked_at>now()-interval '24 hours'),
  'provider_errors_24h',coalesce((select jsonb_object_agg(error_code,n) from (select error_code,count(*) n from private.push_receipts where status='provider_error' and checked_at>now()-interval '24 hours' group by error_code) counts),'{}'::jsonb))
$$;

revoke all on function public.record_push_tickets(jsonb),public.forget_push_registrations(jsonb),public.pending_push_receipts(),public.complete_push_receipts(jsonb),public.push_receipt_status() from public,anon,authenticated,service_role;
grant execute on function public.record_push_tickets(jsonb),public.forget_push_registrations(jsonb),public.pending_push_receipts(),public.complete_push_receipts(jsonb),public.push_receipt_status() to service_role;
commit;

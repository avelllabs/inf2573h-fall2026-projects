-- A short-lived, single-device demonstration capability, provisioned by an operator.
-- Store only SHA-256 digests. The plaintext capability and push token never enter this ledger.
begin;
create table private.demo_push_controls (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  secret_hash text not null unique check (secret_hash ~ '^[0-9a-f]{64}$'),
  target_token_hash text not null check (target_token_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null,
  check (expires_at > created_at and expires_at <= created_at + interval '48 hours')
);
create index demo_push_controls_owner on private.demo_push_controls(user_id);
create table private.demo_push_requests (
  control_id uuid not null references private.demo_push_controls(id) on delete cascade,
  request_id uuid not null,
  registration_id uuid not null,
  status text not null default 'sending' check (status in ('sending','accepted','pending','provider_delivered','failed','unknown')),
  ticket_id text check (ticket_id ~ '^[A-Za-z0-9_-]{1,200}$'),
  error_code text check (error_code in ('DeviceNotRegistered','MessageTooBig','MessageRateExceeded','MismatchSenderId','InvalidCredentials','ProviderError')),
  created_at timestamptz not null default clock_timestamp(),
  last_polled_at timestamptz,
  primary key (control_id, request_id),
  check ((status = 'failed') = (error_code is not null)),
  check (status not in ('accepted','pending','provider_delivered') or ticket_id is not null)
);
alter table private.demo_push_controls enable row level security;
alter table private.demo_push_requests enable row level security;
revoke all on private.demo_push_controls, private.demo_push_requests from public, anon, authenticated, service_role;

create function private.demo_push_request(p_control_id uuid, p_secret_hash text, p_request_id uuid, p_action text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c private.demo_push_controls%rowtype; r private.demo_push_requests%rowtype;
  d private.push_devices%rowtype; stamp timestamptz; should_poll boolean := false;
begin
  if p_control_id is null or p_request_id is null or p_action is null or p_action not in ('send','status') then
    raise exception 'DEMO_INVALID_REQUEST';
  end if;
  -- Match the existing registration/cleanup lock order. A rotating UUID is read only
  -- after the target's owner and token digest have matched under this lock.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('push-devices',0));
  select * into c from private.demo_push_controls where id=p_control_id for update;
  if not found or p_secret_hash is null or c.secret_hash <> p_secret_hash then raise exception 'DEMO_UNAUTHORIZED'; end if;
  stamp := clock_timestamp();
  if c.expires_at <= stamp or not exists (
    select 1 from auth.users u where u.id=c.user_id and not coalesce((to_jsonb(u)->>'is_anonymous')::boolean,false)
  ) then raise exception 'DEMO_UNAVAILABLE'; end if;
  select * into r from private.demo_push_requests where control_id=c.id and request_id=p_request_id;
  if found then
    -- Expired provider receipts are unknowable; an old in-flight claim never resends.
    if r.status in ('accepted','pending') and r.created_at <= stamp - interval '24 hours' then
      update private.demo_push_requests set status='unknown' where control_id=c.id and request_id=p_request_id returning * into r;
    end if;
    if p_action='status' and r.status in ('accepted','pending') and
       (r.last_polled_at is null or r.last_polled_at <= stamp - interval '5 seconds') then
      should_poll := true;
      update private.demo_push_requests set last_polled_at=stamp where control_id=c.id and request_id=p_request_id;
    end if;
    return jsonb_build_object('control_id',c.id,'request_id',r.request_id,'send',false,'poll',should_poll,
      'status',case when r.status='sending' and r.created_at <= stamp-interval '25 seconds' then 'unknown' else r.status end,
      'ticket_id',r.ticket_id,'error_code',r.error_code,'expires_at',c.expires_at);
  end if;
  if p_action='status' then raise exception 'DEMO_REQUEST_NOT_FOUND'; end if;
  select * into d from private.push_devices where user_id=c.user_id
    and pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(token,'UTF8')),'hex')=c.target_token_hash
    and (weekly_recap or comeback);
  if not found then raise exception 'DEMO_UNAVAILABLE'; end if;
  if exists(select 1 from private.demo_push_requests where control_id=c.id and created_at > stamp-interval '60 seconds')
     or (select count(*) from private.demo_push_requests where control_id=c.id and created_at > stamp-interval '24 hours') >= 20 then
    raise exception 'DEMO_RATE_LIMIT';
  end if;
  insert into private.demo_push_requests(control_id,request_id,registration_id,created_at)
    values(c.id,p_request_id,d.registration_id,stamp);
  return jsonb_build_object('control_id',c.id,'request_id',p_request_id,'send',true,'poll',false,'status','sending',
    'user_id',c.user_id,'registration_id',d.registration_id,'token',d.token,'expires_at',c.expires_at,'error_code',null);
end $$;

create function private.complete_demo_push(p_control_id uuid,p_request_id uuid,p_stage text,p_status text,p_ticket_id text,p_error_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c private.demo_push_controls%rowtype; r private.demo_push_requests%rowtype;
begin
  if p_stage is null or p_status is null or p_stage not in ('ticket','receipt') or
     (p_stage='ticket' and p_status not in ('accepted','failed','unknown')) or
     (p_stage='receipt' and p_status not in ('pending','provider_delivered','failed')) or
     ((p_status='failed') <> (p_error_code is not null)) or
     (p_error_code is not null and p_error_code not in ('DeviceNotRegistered','MessageTooBig','MessageRateExceeded','MismatchSenderId','InvalidCredentials','ProviderError')) or
     (p_ticket_id is not null and p_ticket_id !~ '^[A-Za-z0-9_-]{1,200}$') or
     (p_status in ('accepted','pending','provider_delivered') and p_ticket_id is null) or
     (p_stage='ticket' and p_status<>'accepted' and p_ticket_id is not null) then raise exception 'DEMO_INVALID_REQUEST'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('push-devices',0));
  select * into c from private.demo_push_controls where id=p_control_id for update;
  if not found then raise exception 'DEMO_UNAVAILABLE'; end if;
  select * into r from private.demo_push_requests where control_id=c.id and request_id=p_request_id for update;
  if not found then raise exception 'DEMO_REQUEST_NOT_FOUND'; end if;
  if p_stage='receipt' and (p_ticket_id is null or p_ticket_id is distinct from r.ticket_id) then raise exception 'DEMO_INVALID_REQUEST'; end if;
  if (p_stage='ticket' and r.status='sending') or (p_stage='receipt' and r.status in ('accepted','pending')) then
    update private.demo_push_requests set status=p_status,ticket_id=p_ticket_id,error_code=p_error_code
      where control_id=c.id and request_id=p_request_id returning * into r;
    if p_error_code='DeviceNotRegistered' then
      delete from private.push_devices where user_id=c.user_id and registration_id=r.registration_id
        and pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(token,'UTF8')),'hex')=c.target_token_hash;
    end if;
  end if;
  return jsonb_build_object('control_id',c.id,'request_id',r.request_id,'status',r.status,'error_code',r.error_code);
end $$;

-- Supabase's exposed schema supplies invoker wrappers; neither RPC is callable by clients.
create function public.demo_push_request(p_control_id uuid,p_secret_hash text,p_request_id uuid,p_action text)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.demo_push_request(p_control_id,p_secret_hash,p_request_id,p_action);
$$;
create function public.complete_demo_push(p_control_id uuid,p_request_id uuid,p_stage text,p_status text,p_ticket_id text,p_error_code text)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.complete_demo_push(p_control_id,p_request_id,p_stage,p_status,p_ticket_id,p_error_code);
$$;
revoke all on function private.demo_push_request(uuid,text,uuid,text), public.demo_push_request(uuid,text,uuid,text),
  private.complete_demo_push(uuid,uuid,text,text,text,text), public.complete_demo_push(uuid,uuid,text,text,text,text)
  from public, anon, authenticated;
grant execute on function private.demo_push_request(uuid,text,uuid,text), public.demo_push_request(uuid,text,uuid,text),
  private.complete_demo_push(uuid,uuid,text,text,text,text), public.complete_demo_push(uuid,uuid,text,text,text,text)
  to service_role;
commit;

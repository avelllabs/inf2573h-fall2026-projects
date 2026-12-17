begin;
-- Server push for reminders. Only device tokens, choices and delivery receipts are stored:
-- no message text, health data or plan content. Clients never read these tables directly.
create table private.push_devices (
 token text primary key check(token ~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{8,200}\]$'),
 user_id uuid not null references auth.users(id) on delete cascade,
 platform text not null check(platform in ('ios','android')),
 timezone text not null default 'UTC' check(length(timezone) between 1 and 64),
 weekly_recap boolean not null default true,
 comeback boolean not null default true,
 last_seen_at timestamptz not null default now(),
 created_at timestamptz not null default now()
);
create index push_devices_owner on private.push_devices(user_id,last_seen_at desc);
create table private.push_deliveries (
 user_id uuid not null references auth.users(id) on delete cascade,
 local_date date not null,
 kind text not null check(kind in ('weekly_recap','comeback')),
 sent_at timestamptz not null default now(),
 -- One claimed attempt per person per local day, whatever the kind; not proof of device delivery.
 primary key(user_id,local_date)
);
create index push_deliveries_owner_sent on private.push_deliveries(user_id,sent_at desc);
-- The hourly cron job sends this value; the function checks it before doing anything.
create table private.push_cron_secret (
 id boolean primary key default true check(id),
 secret text not null default replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','')
);
insert into private.push_cron_secret default values;
alter table private.push_devices enable row level security;
alter table private.push_deliveries enable row level security;
alter table private.push_cron_secret enable row level security;
revoke all on private.push_devices,private.push_deliveries,private.push_cron_secret from public,anon,authenticated,service_role;

create function private.valid_timezone(p_timezone text) returns text language sql stable security invoker set search_path='' as $$
 select case when p_timezone is not null and length(p_timezone) between 1 and 64
  and exists(select 1 from pg_catalog.pg_timezone_names where name=p_timezone) then p_timezone else 'UTC' end
$$;

-- Signed-in device registration. A token moves to the account now signed in on that phone.
create function public.register_push_device(p_token text,p_platform text,p_timezone text,p_weekly_recap boolean,p_comeback boolean)
returns void language plpgsql security definer set search_path='' as $$
declare v_user uuid := auth.uid();
begin
 if v_user is null or coalesce((nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'is_anonymous')::boolean,false) then raise exception 'Sign in required' using errcode='42501'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('push-devices',0));
 if p_token is null or p_token !~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{8,200}\]$' or p_platform is null or p_platform not in ('ios','android')
  or p_weekly_recap is null or p_comeback is null then raise exception 'PUSH_INVALID_DEVICE' using errcode='22023'; end if;
 insert into private.push_devices(token,user_id,platform,timezone,weekly_recap,comeback,last_seen_at)
 values(p_token,v_user,p_platform,private.valid_timezone(p_timezone),p_weekly_recap,p_comeback,now())
 on conflict(token) do update set user_id=excluded.user_id,platform=excluded.platform,timezone=excluded.timezone,
  weekly_recap=excluded.weekly_recap,comeback=excluded.comeback,last_seen_at=excluded.last_seen_at;
 -- Keep the ten most recent devices per account.
 delete from private.push_devices where user_id=v_user and token in (
  select token from private.push_devices where user_id=v_user order by last_seen_at desc offset 10);
end $$;
create function public.unregister_push_device(p_token text)
returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or coalesce((nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'is_anonymous')::boolean,false) then raise exception 'Sign in required' using errcode='42501'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('push-devices',0));
 delete from private.push_devices where token=p_token and user_id=auth.uid();
end $$;

/*
 Who gets a push this hour. Pushes go out at 18:00-18:59 in the person's time zone (their most
 recently seen device). Comeback: quiet 7-30 days and no comeback since they were last seen.
 Weekly recap: Sunday, seen in the last 14 days. Caps: one per local day, three per 7 days.
*/
create function public.push_nudge_candidates(p_now timestamptz default now())
returns table(user_id uuid,kind text,local_date date,tokens text[]) language sql stable security definer set search_path='' as $$
 with people as (
  select d.user_id,
   (array_agg(d.timezone order by d.last_seen_at desc))[1] as timezone,
   max(d.last_seen_at) as last_seen
  from private.push_devices d group by d.user_id
 ), local as (
  select p.*, (p_now at time zone p.timezone) as local_now from people p
 ), due as (
  select l.user_id, l.local_now::date as local_date,
   case
    when l.last_seen<=p_now-interval '7 days' and l.last_seen>p_now-interval '30 days'
     and not exists(select 1 from private.push_deliveries x where x.user_id=l.user_id and x.kind='comeback' and x.sent_at>l.last_seen)
     and exists(select 1 from private.push_devices d where d.user_id=l.user_id and d.comeback) then 'comeback'
    when extract(isodow from l.local_now)=7 and l.last_seen>p_now-interval '14 days'
     and exists(select 1 from private.push_devices d where d.user_id=l.user_id and d.weekly_recap) then 'weekly_recap'
   end as kind
  from local l where extract(hour from l.local_now)=18
 )
 select due.user_id, due.kind, due.local_date,
  array(select d.token from private.push_devices d where d.user_id=due.user_id
   and case when due.kind='comeback' then d.comeback else d.weekly_recap end order by d.last_seen_at desc)
 from due
 where due.kind is not null
  and not exists(select 1 from private.push_deliveries x where x.user_id=due.user_id and x.local_date=due.local_date)
  and (select count(*) from private.push_deliveries x where x.user_id=due.user_id and x.sent_at>p_now-interval '7 days')<3
 order by due.user_id limit 100
$$;

-- Recheck eligibility/consent and return fresh recipient tokens while serializing registration and claims.
-- Null means no claim. Once submitted to Expo, a queued notification cannot be revoked retroactively.
create function public.claim_push_delivery(p_user_id uuid,p_kind text,p_local_date date,p_now timestamptz default now())
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_rows integer; v_tokens text[];
begin
 if p_user_id is null or p_kind is null or p_kind not in ('weekly_recap','comeback') or p_local_date is null or p_now is null then raise exception 'PUSH_INVALID_CLAIM' using errcode='22023'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('push-devices',0));
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('push:'||p_user_id::text,0));
 select c.tokens into v_tokens from public.push_nudge_candidates(p_now) c where c.user_id=p_user_id and c.kind=p_kind and c.local_date=p_local_date;
 if coalesce(cardinality(v_tokens),0)=0 then return null; end if;
 insert into private.push_deliveries(user_id,local_date,kind,sent_at) values(p_user_id,p_local_date,p_kind,p_now) on conflict do nothing;
 get diagnostics v_rows = row_count;
 if v_rows<>1 then return null; end if;
 return jsonb_build_object('user_id',p_user_id,'kind',p_kind,'local_date',p_local_date,'tokens',v_tokens);
end $$;
-- Tokens Expo reports as no longer registered (app removed or notifications reset).
create function public.forget_push_tokens(p_tokens text[],p_before timestamptz default now())
returns void language sql security definer set search_path='' as $$
 delete from private.push_devices where token=any(coalesce(p_tokens,'{}'::text[])) and last_seen_at<=p_before
$$;
create function public.check_push_cron_secret(p_secret text)
returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(length(p_secret)=64 and p_secret=(select secret from private.push_cron_secret),false)
$$;

revoke all on function private.valid_timezone(text),public.register_push_device(text,text,text,boolean,boolean),public.unregister_push_device(text),
 public.push_nudge_candidates(timestamptz),public.claim_push_delivery(uuid,text,date,timestamptz),public.forget_push_tokens(text[],timestamptz),public.check_push_cron_secret(text) from public,anon,authenticated;
grant execute on function public.register_push_device(text,text,text,boolean,boolean),public.unregister_push_device(text) to authenticated;
do $$ begin
 if exists(select 1 from pg_roles where rolname='service_role') then
  revoke all on function public.register_push_device(text,text,text,boolean,boolean),public.unregister_push_device(text) from service_role;
  grant execute on function public.push_nudge_candidates(timestamptz),public.claim_push_delivery(uuid,text,date,timestamptz),public.forget_push_tokens(text[],timestamptz),public.check_push_cron_secret(text) to service_role;
 end if;
end $$;
commit;

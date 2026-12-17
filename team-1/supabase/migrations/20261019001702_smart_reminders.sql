-- Smart Reminders are an explicit opt-in, independent of legacy daily nudges.
create table public.smart_reminder_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade default auth.uid(),
  enabled boolean not null default false,
  hour integer not null default 17 check (hour between 0 and 23),
  minute integer not null default 0 check (minute between 0 and 59),
  time_zone text not null default 'UTC'
);
alter table public.smart_reminder_preferences enable row level security;
revoke all on public.smart_reminder_preferences from public, anon, authenticated;
grant select, insert, update on public.smart_reminder_preferences to authenticated;
grant all on public.smart_reminder_preferences to service_role;
create policy "smart reminders: read own preferences" on public.smart_reminder_preferences
  for select to authenticated using (user_id = (select auth.uid()));
create policy "smart reminders: create own preferences" on public.smart_reminder_preferences
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "smart reminders: update own preferences" on public.smart_reminder_preferences
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create function private.validate_reminder_time_zone() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = new.time_zone) then
    raise exception 'invalid time zone' using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke all on function private.validate_reminder_time_zone() from public, anon, authenticated;
create trigger validate_reminder_time_zone before insert or update on public.smart_reminder_preferences
  for each row execute function private.validate_reminder_time_zone();

-- A registration belongs to one login session. Revoking that session removes it.
create table public.smart_reminder_devices (
  session_id uuid primary key references auth.sessions(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  expo_push_token text not null unique check (expo_push_token ~ '^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]+\]$' and length(expo_push_token) <= 256),
  updated_at timestamptz not null default now()
);
create index smart_reminder_devices_user_idx on public.smart_reminder_devices(user_id);
alter table public.smart_reminder_devices enable row level security;
revoke all on public.smart_reminder_devices from public, anon, authenticated;
grant select, delete on public.smart_reminder_devices to authenticated;
grant all on public.smart_reminder_devices to service_role;
create policy "smart reminders: read own devices" on public.smart_reminder_devices
  for select to authenticated using (user_id = (select auth.uid()));
create policy "smart reminders: unregister this session" on public.smart_reminder_devices
  for delete to authenticated using (user_id = (select auth.uid()) and session_id = ((select auth.jwt())->>'session_id')::uuid);

-- Registration needs a bounded privilege to validate the server-owned auth session.
create function private.register_smart_reminder_device(expo_push_token text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  sid uuid := (auth.jwt()->>'session_id')::uuid;
begin
  if uid is null or not exists (select 1 from auth.sessions s where s.id = sid and s.user_id = uid
    and (s.not_after is null or s.not_after > now())) then
    raise exception 'valid sign-in session required' using errcode = '42501';
  end if;
  -- A new session on this user's device replaces its old registration, not its other devices.
  delete from public.smart_reminder_devices d
    where d.expo_push_token = register_smart_reminder_device.expo_push_token and d.user_id = uid and d.session_id <> sid;
  insert into public.smart_reminder_devices (session_id, user_id, expo_push_token)
    values (sid, uid, expo_push_token)
    on conflict (session_id) do update set expo_push_token = excluded.expo_push_token, updated_at = now();
end;
$$;
revoke all on function private.register_smart_reminder_device(text) from public, anon;
grant execute on function private.register_smart_reminder_device(text) to authenticated;
create function public.register_smart_reminder_device(expo_push_token text) returns void
language sql security invoker set search_path = '' as $$ select private.register_smart_reminder_device(expo_push_token); $$;
revoke all on function public.register_smart_reminder_device(text) from public, anon;
grant execute on function public.register_smart_reminder_device(text) to authenticated;
create function public.unregister_smart_reminder_device() returns void
language sql security invoker set search_path = '' as $$
  delete from public.smart_reminder_devices where session_id = (auth.jwt()->>'session_id')::uuid and user_id = auth.uid();
$$;
revoke all on function public.unregister_smart_reminder_device() from public, anon;
grant execute on function public.unregister_smart_reminder_device() to authenticated;

-- An expiry edited after today's delivery time waits for the next delivery time.
alter table public.items add column expiry_changed_at timestamptz not null default now();
update public.items set expiry_changed_at = created_at;
create function private.track_reminder_expiry() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.best_by is distinct from old.best_by then new.expiry_changed_at := now();
  else new.expiry_changed_at := old.expiry_changed_at; end if;
  return new;
end;
$$;
revoke all on function private.track_reminder_expiry() from public, anon, authenticated;
create trigger track_reminder_expiry before insert or update on public.items
  for each row execute function private.track_reminder_expiry();

-- One logical alert per user/item/expiry; devices are snapshotted only when it is first queued.
create table private.smart_reminder_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  item_id uuid not null references public.items(id) on delete cascade,
  best_by date not null,
  local_day date not null,
  unique(user_id, item_id, best_by)
);
create table private.smart_reminder_deliveries (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references private.smart_reminder_events(id) on delete cascade,
  session_id uuid references public.smart_reminder_devices(session_id) on delete set null,
  status text not null default 'pending' check (status in ('pending','sending','accepted','provider_delivered','cancelled','error','unknown')),
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  ticket_id text,
  sent_token text,
  unique(event_id, session_id)
);
create index smart_reminder_deliveries_queue_idx on private.smart_reminder_deliveries(status, next_attempt_at);
create index smart_reminder_deliveries_session_idx on private.smart_reminder_deliveries(session_id);
alter table private.smart_reminder_events enable row level security;
alter table private.smart_reminder_deliveries enable row level security;
revoke all on private.smart_reminder_events, private.smart_reminder_deliveries from public, anon, authenticated;
grant usage on schema private, auth to service_role;
grant all on private.smart_reminder_events, private.smart_reminder_deliveries to service_role;
-- Worker RPCs remain invokers. Only the trusted service role may inspect auth-session validity.
grant select on auth.sessions to service_role;

create function public.claim_smart_reminders(run_at timestamptz default now()) returns setof uuid
language plpgsql security invoker set search_path = '' as $$
begin
  -- An interrupted/ambiguous send is never blindly replayed: Expo has no idempotency key.
  update private.smart_reminder_deliveries set status = 'unknown', updated_at = run_at
    where (status = 'sending' and updated_at < run_at - interval '15 minutes')
       or (status = 'accepted' and updated_at < run_at - interval '24 hours');
  with new_events as (
    insert into private.smart_reminder_events (user_id, item_id, best_by, local_day)
    select p.user_id, i.id, i.best_by, clock.day
    from public.smart_reminder_preferences p
    cross join lateral (select (run_at at time zone p.time_zone)::date as day) clock
    join public.items i on i.household_id = public.get_active_household(p.user_id)
    where p.enabled and i.status = 'active' and i.best_by between clock.day and clock.day + 2
      and run_at >= ((clock.day + make_time(p.hour, p.minute, 0)) at time zone p.time_zone)
      and i.expiry_changed_at <= ((clock.day + make_time(p.hour, p.minute, 0)) at time zone p.time_zone)
      and exists (select 1 from public.smart_reminder_devices d join auth.sessions s on s.id = d.session_id
        where d.user_id = p.user_id and (s.not_after is null or s.not_after > run_at))
      and not exists (select 1 from private.smart_reminder_events old
        join private.smart_reminder_deliveries sent on sent.event_id = old.id
        where old.user_id = p.user_id and old.item_id = i.id and old.best_by = i.best_by and sent.status <> 'cancelled')
    order by i.best_by, p.user_id, i.id limit 500
    on conflict (user_id, item_id, best_by) do update set local_day = excluded.local_day
      where not exists (select 1 from private.smart_reminder_deliveries sent
        where sent.event_id = smart_reminder_events.id and sent.status <> 'cancelled')
    returning *
  )
  insert into private.smart_reminder_deliveries (event_id, session_id, next_attempt_at, updated_at)
    select e.id, d.session_id, run_at, run_at from new_events e
    join public.smart_reminder_devices d on d.user_id = e.user_id
    join auth.sessions s on s.id = d.session_id where s.not_after is null or s.not_after > run_at
    on conflict (event_id, session_id) do update set status = 'pending', attempts = 0,
      next_attempt_at = excluded.next_attempt_at, updated_at = excluded.updated_at
      where smart_reminder_deliveries.status = 'cancelled';
  return query
    with claimed as (
      select d.id from private.smart_reminder_deliveries d
      where d.status = 'pending' and d.next_attempt_at <= run_at
      order by d.next_attempt_at, d.id for update skip locked limit 25
    )
    update private.smart_reminder_deliveries d set status = 'sending', attempts = attempts + 1, updated_at = run_at
      from claimed c where d.id = c.id returning d.id;
end;
$$;

create function public.smart_reminder_payload(delivery_id uuid, run_at timestamptz default now())
returns table(expo_push_token text, session_id uuid, item_id uuid, household_id uuid, name text, best_by date, ttl integer)
language sql stable security invoker set search_path = '' as $$
  select device.expo_push_token, device.session_id, i.id, i.household_id, i.name, i.best_by,
    greatest(1, least(3600, extract(epoch from (((e.local_day + 1)::timestamp at time zone p.time_zone) - run_at))::integer))
  from private.smart_reminder_deliveries d
  join private.smart_reminder_events e on e.id = d.event_id
  join public.smart_reminder_preferences p on p.user_id = e.user_id
  join public.smart_reminder_devices device on device.session_id = d.session_id and device.user_id = e.user_id
  join auth.sessions s on s.id = device.session_id and s.user_id = device.user_id
  join public.items i on i.id = e.item_id
  where d.id = delivery_id and d.status = 'sending' and p.enabled
    and (s.not_after is null or s.not_after > run_at)
    and e.local_day = (run_at at time zone p.time_zone)::date
    and run_at >= ((e.local_day + make_time(p.hour, p.minute, 0)) at time zone p.time_zone)
    and i.expiry_changed_at <= ((e.local_day + make_time(p.hour, p.minute, 0)) at time zone p.time_zone)
    and i.status = 'active' and i.best_by = e.best_by
    and i.best_by between e.local_day and e.local_day + 2
    and i.household_id = public.get_active_household(e.user_id);
$$;

create function public.finish_smart_reminder(delivery_id uuid, outcome text, ticket text default null, token text default null, source_ticket text default null, run_at timestamptz default now()) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if outcome not in ('retry','accepted','provider_delivered','cancelled','error','unknown') then raise exception 'invalid outcome'; end if;
  update private.smart_reminder_deliveries d set
    status = case when outcome = 'retry' then case when attempts < 3 then 'pending' else 'error' end else outcome end,
    next_attempt_at = run_at + interval '5 minutes' * power(2, attempts - 1),
    ticket_id = coalesce(ticket, d.ticket_id), sent_token = coalesce(token, d.sent_token), updated_at = run_at
  where d.id = delivery_id and ((d.status = 'sending' and source_ticket is null)
    or (d.status = 'accepted' and d.ticket_id = source_ticket and outcome in ('provider_delivered','error','unknown','retry')));
end;
$$;
create function public.smart_reminder_receipts(run_at timestamptz default now())
returns table(id uuid, ticket_id text, session_id uuid, expo_push_token text)
language sql stable security invoker set search_path = '' as $$
  select d.id, d.ticket_id, d.session_id, d.sent_token from private.smart_reminder_deliveries d
  where d.status = 'accepted' and d.updated_at <= run_at - interval '15 minutes'
  order by d.updated_at limit 100;
$$;
create function public.retire_smart_reminder_device(device_session_id uuid, token text) returns void
language sql security invoker set search_path = '' as $$
  delete from public.smart_reminder_devices where session_id = device_session_id and expo_push_token = token;
$$;

revoke all on function public.claim_smart_reminders(timestamptz), public.smart_reminder_payload(uuid,timestamptz),
  public.finish_smart_reminder(uuid,text,text,text,text,timestamptz), public.smart_reminder_receipts(timestamptz),
  public.retire_smart_reminder_device(uuid,text) from public, anon, authenticated;
grant execute on function public.claim_smart_reminders(timestamptz), public.smart_reminder_payload(uuid,timestamptz),
  public.finish_smart_reminder(uuid,text,text,text,text,timestamptz), public.smart_reminder_receipts(timestamptz),
  public.retire_smart_reminder_device(uuid,text) to service_role;

-- Same secret boundary as the existing scheduled email jobs, with its own header.
select cron.schedule('smart-reminders', '*/5 * * * *', $$
  select net.http_post(
    url := 'https://lekajmqlkxdgiclcrhpy.supabase.co/functions/v1/smart-reminders',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-reminder-secret', (select value from private.app_config where key = 'email_secret')),
    body := '{}'::jsonb
  );
$$);

-- Use the final 20% of each item's set shelf life for all reminder decisions.
-- Dates follow the recipient's local calendar, just like the chosen delivery time.
-- Same-day or reversed date spans qualify only on the recorded best-before day.
create function private.in_smart_reminder_window(added_at timestamptz, best_by date, local_day date, time_zone text)
returns boolean language sql stable security invoker set search_path = '' as $$
  select best_by >= local_day
    and best_by - local_day <= greatest(0, best_by - (added_at at time zone time_zone)::date) * 0.2;
$$;
revoke all on function private.in_smart_reminder_window(timestamptz,date,date,text) from public, anon, authenticated;
grant execute on function private.in_smart_reminder_window(timestamptz,date,date,text) to service_role;

-- Preserve the existing schedule, deduplication, and authorization guards.
create or replace function public.claim_smart_reminders(run_at timestamptz default now()) returns setof uuid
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
    where p.enabled and i.status = 'active' and private.in_smart_reminder_window(i.created_at, i.best_by, clock.day, p.time_zone)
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

create or replace function public.smart_reminder_payload(delivery_id uuid, run_at timestamptz default now())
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
    and private.in_smart_reminder_window(i.created_at, i.best_by, e.local_day, p.time_zone)
    and i.household_id = public.get_active_household(e.user_id);
$$;

create or replace function public.smart_reminder_recipe_payload(delivery_id uuid, run_at timestamptz default now())
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'item', to_jsonb(payload),
    'ingredients', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', i.id, 'name', i.name, 'category', i.category, 'best_by', i.best_by,
        'expiring', private.in_smart_reminder_window(i.created_at, i.best_by, event.local_day, p.time_zone)
      ) order by i.best_by, i.id)
      from public.items i
      where i.household_id = payload.household_id and i.status = 'active'
        and i.best_by >= event.local_day
    ), '[]'::jsonb)
  )
  from public.smart_reminder_payload(delivery_id, run_at) payload
  join private.smart_reminder_deliveries delivery on delivery.id = delivery_id
  join private.smart_reminder_events event on event.id = delivery.event_id
  join public.smart_reminder_preferences p on p.user_id = event.user_id;
$$;

-- Read the validated reminder and its household ingredients in one snapshot.
-- Reuse all existing opt-out, session, membership, date and item-state guards.
create function public.smart_reminder_recipe_payload(delivery_id uuid, run_at timestamptz default now())
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'item', to_jsonb(payload),
    'ingredients', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', i.id, 'name', i.name, 'category', i.category, 'best_by', i.best_by,
        'expiring', i.best_by <= event.local_day + 2
      ) order by i.best_by, i.id)
      from public.items i
      where i.household_id = payload.household_id and i.status = 'active'
        and i.best_by >= event.local_day
    ), '[]'::jsonb)
  )
  from public.smart_reminder_payload(delivery_id, run_at) payload
  join private.smart_reminder_deliveries delivery on delivery.id = delivery_id
  join private.smart_reminder_events event on event.id = delivery.event_id;
$$;
revoke all on function public.smart_reminder_recipe_payload(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.smart_reminder_recipe_payload(uuid, timestamptz) to service_role;

-- FridgePal-wide totals of food used in time (on or before its date), with the caller's own share.
-- Only counts come back; nothing about anyone's fridge is shared.
create or replace function public.global_impact()
returns table (total bigint, this_month bigint, mine bigint, mine_this_month bigint, people bigint)
language sql
stable
security definer
set search_path = public
as $$
  with used as (
    select e.user_id, e.created_at
    from public.item_events e
    where e.kind = 'used' and (e.days_left is null or e.days_left >= 0)
  )
  select
    count(*),
    count(*) filter (where created_at >= date_trunc('month', now())),
    count(*) filter (where user_id = auth.uid()),
    count(*) filter (where user_id = auth.uid() and created_at >= date_trunc('month', now())),
    count(distinct user_id)
  from used
  where auth.uid() is not null;
$$;

revoke all on function public.global_impact() from public;
revoke execute on function public.global_impact() from anon;
grant execute on function public.global_impact() to authenticated;

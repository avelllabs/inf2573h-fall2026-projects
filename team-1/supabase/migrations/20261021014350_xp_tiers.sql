-- XP tiers: food eaten while it's in the use-soon window (2 days or less) is a rescue and earns
-- the most; food eaten earlier is saved; food eaten after its date earns a token amount, so
-- honest logging still beats tossing. Each event also records how many days were left, so
-- "saved" and "rescued" can be counted later.
alter table public.item_events add column days_left integer;

create or replace function public.item_events_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_item public.items%rowtype;
  v_days integer;
begin
  select * into v_item from public.items where id = new.item_id;
  if not found or v_item.household_id <> new.household_id then
    raise exception 'item does not belong to this household';
  end if;
  if v_item.status <> 'active' then
    raise exception 'item already resolved';
  end if;
  if new.kind = 'half' and v_item.amount_left <= 0.5 then
    raise exception 'item already marked half left';
  end if;

  new.user_id := coalesce(auth.uid(), new.user_id);
  v_days := v_item.best_by - current_date;
  new.days_left := v_days;
  new.xp := case new.kind
    when 'used' then case
      when v_days < 0 then 2    -- used late: past its date
      when v_days = 0 then 20   -- rescued on its last day
      when v_days <= 2 then 15  -- rescued from the use-soon window
      else 5                    -- saved: eaten well before its date
    end
    when 'half' then 5
    else 0
  end;
  return new;
end;
$$;

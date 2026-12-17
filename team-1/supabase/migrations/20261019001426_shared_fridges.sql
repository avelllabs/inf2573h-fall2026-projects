-- Keep installed legacy clients consistent with the explicit preference too.
-- This trigger has to update membership rows, which clients cannot update directly.
create function private.mirror_active_household() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.household_members set joined_at = clock_timestamp()
    where household_id = new.active_household_id and user_id = new.user_id;
  return new;
end;
$$;
revoke all on function private.mirror_active_household() from public, anon, authenticated;
create trigger mirror_active_household after insert or update on public.household_preferences
  for each row execute function private.mirror_active_household();

-- A tiny, RLS-protected change signal also covers hard deletes without exposing
-- deleted item payloads. All inventory is fetched canonically after each signal.
create table public.household_inventory_versions (
  household_id uuid primary key references public.households(id) on delete cascade,
  version bigint not null default 1
);
alter table public.household_inventory_versions enable row level security;
revoke all on public.household_inventory_versions from anon, authenticated;
grant select on public.household_inventory_versions to authenticated;
grant all on public.household_inventory_versions to service_role;
create policy "inventory_versions: members read" on public.household_inventory_versions
  for select to authenticated using (private.is_household_member(household_id));
insert into public.household_inventory_versions (household_id) select id from public.households;

create function private.signal_inventory_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op <> 'DELETE' then
    insert into public.household_inventory_versions as v (household_id) values (new.household_id)
      on conflict (household_id) do update set version = v.version + 1;
  end if;
  if tg_op = 'DELETE' or (tg_op = 'UPDATE' and old.household_id <> new.household_id) then
    -- A parent-household cascade may already have removed its signal row.
    update public.household_inventory_versions set version = version + 1 where household_id = old.household_id;
  end if;
  return null;
end;
$$;
revoke all on function private.signal_inventory_change() from public, anon, authenticated;
create trigger signal_inventory_change after insert or update or delete on public.items
  for each row execute function private.signal_inventory_change();

do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
  if not exists (select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'household_inventory_versions') then
    alter publication supabase_realtime add table public.household_inventory_versions;
  end if;
end;
$$;

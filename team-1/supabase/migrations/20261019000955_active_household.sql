-- One active fridge per user. The composite FK also protects direct API writes.
create table public.household_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  active_household_id uuid not null,
  foreign key (active_household_id, user_id)
    references public.household_members(household_id, user_id) on delete cascade
);
create index household_preferences_membership_idx
  on public.household_preferences(active_household_id, user_id);

alter table public.household_preferences enable row level security;
revoke all on public.household_preferences from public, anon, authenticated;
grant select, insert, update on public.household_preferences to authenticated;
grant all on public.household_preferences to service_role;
create policy "household_preferences: read own" on public.household_preferences
  for select to authenticated using (user_id = (select auth.uid()));
create policy "household_preferences: insert own" on public.household_preferences
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "household_preferences: update own" on public.household_preferences
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Preserve the fridge selected by existing clients; the UUID breaks joined_at ties.
insert into public.household_preferences (user_id, active_household_id)
select distinct on (user_id) user_id, household_id
from public.household_members
order by user_id, joined_at desc, household_id;

-- Mobile calls without arguments; trusted server jobs may resolve a specific user.
-- Invoker privileges retain RLS, and users cannot resolve someone else's preference.
create function public.get_active_household(target_user_id uuid default auth.uid()) returns uuid
language plpgsql stable security invoker set search_path = '' as $$
begin
  if current_user <> 'service_role' and target_user_id is distinct from auth.uid() then
    raise exception 'cannot read another user household selection' using errcode = '42501';
  end if;
  return coalesce(
    (select p.active_household_id from public.household_preferences p where p.user_id = target_user_id),
    (select m.household_id from public.household_members m where m.user_id = target_user_id
      order by m.joined_at desc, m.household_id limit 1)
  );
end;
$$;
revoke all on function public.get_active_household(uuid) from public, anon, authenticated;
grant execute on function public.get_active_household(uuid) to authenticated, service_role;

create function public.set_active_household(target_household_id uuid) returns uuid
language plpgsql security invoker set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if not exists (select 1 from public.household_members m
    where m.household_id = target_household_id and m.user_id = auth.uid()) then
    raise exception 'not a household member' using errcode = '42501';
  end if;
  insert into public.household_preferences (user_id, active_household_id)
  values (auth.uid(), target_household_id)
  on conflict (user_id) do update set active_household_id = excluded.active_household_id;
  return target_household_id;
end;
$$;
revoke all on function public.set_active_household(uuid) from public, anon, authenticated;
grant execute on function public.set_active_household(uuid) to authenticated;

-- Keep the existing invitation boundary: this operation needs to find a fridge
-- before the caller is a member. Joining and selecting it happen in one transaction.
create or replace function public.join_household(code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_household uuid;
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  select id into v_household from public.households where invite_code = upper(trim(code));
  if v_household is null then
    raise exception 'invalid invite code';
  end if;
  insert into public.household_members (household_id, user_id)
  values (v_household, auth.uid()) on conflict do nothing;
  insert into public.household_preferences (user_id, active_household_id)
  values (auth.uid(), v_household)
  on conflict (user_id) do update set active_household_id = excluded.active_household_id;
  return v_household;
end;
$$;
revoke execute on function public.join_household(text) from public, anon;
grant execute on function public.join_household(text) to authenticated;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_household uuid;
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', split_part(new.email, '@', 1))
  );
  insert into public.households (name, created_by) values ('My fridge', new.id) returning id into v_household;
  insert into public.household_members (household_id, user_id, role) values (v_household, new.id, 'owner');
  insert into public.household_preferences (user_id, active_household_id) values (new.id, v_household);
  insert into public.user_progress (user_id) values (new.id);
  return new;
end;
$$;

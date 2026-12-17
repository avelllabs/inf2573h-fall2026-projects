-- Types
create type public.food_category as enum ('dairy','cheese','produce','meat','bread','egg','beverage','condiment','leftovers','other');
create type public.item_source as enum ('manual','quick','photo','receipt','barcode');
create type public.item_status as enum ('active','used','tossed','removed');
create type public.event_kind as enum ('used','tossed','half');
create type public.toss_reason as enum ('forgot','too_much','went_off','didnt_like');

-- Tables
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  created_at timestamptz not null default now()
);

create table public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'My fridge' check (length(name) between 1 and 60),
  invite_code text not null unique default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.household_members (
  household_id uuid not null references public.households(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('owner','member')),
  joined_at timestamptz not null default now(),
  primary key (household_id, user_id)
);

create table public.items (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  name text not null check (length(name) between 1 and 80),
  category public.food_category not null default 'other',
  quantity text,
  amount_left numeric(3,2) not null default 1 check (amount_left > 0 and amount_left <= 1),
  best_by date not null,
  source public.item_source not null default 'manual',
  status public.item_status not null default 'active',
  added_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

create table public.item_events (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.items(id) on delete cascade,
  household_id uuid not null references public.households(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind public.event_kind not null,
  toss_reason public.toss_reason,
  xp integer not null default 0,
  created_at timestamptz not null default now(),
  check (kind = 'tossed' or toss_reason is null)
);

create table public.user_progress (
  user_id uuid primary key references auth.users(id) on delete cascade,
  xp integer not null default 0,
  level integer not null default 1,
  streak_days integer not null default 0,
  streak_freezes integer not null default 1,
  last_rescue_date date,
  updated_at timestamptz not null default now()
);

-- Indexes
create index household_members_user_idx on public.household_members (user_id);
create index households_created_by_idx on public.households (created_by);
create index items_household_active_idx on public.items (household_id, best_by) where status = 'active';
create index items_added_by_idx on public.items (added_by);
create index item_events_item_idx on public.item_events (item_id);
create index item_events_user_idx on public.item_events (user_id, created_at desc);
create index item_events_household_idx on public.item_events (household_id, created_at desc);

-- Membership helpers (security definer so policies on household_members don't recurse)
create function public.is_household_member(hid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.household_members m
    where m.household_id = hid and m.user_id = (select auth.uid())
  );
$$;

create function public.shares_household(other uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.household_members a
    join public.household_members b on b.household_id = a.household_id
    where a.user_id = (select auth.uid()) and b.user_id = other
  );
$$;

-- New user: profile, personal household, progress row
create function public.handle_new_user() returns trigger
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
  insert into public.user_progress (user_id) values (new.id);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Events: XP is decided by the server, never the client
create function public.item_events_before_insert() returns trigger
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
  new.xp := case new.kind
    when 'used' then case when v_days <= 0 then 20 when v_days = 1 then 15 when v_days <= 3 then 10 else 5 end
    when 'half' then 5
    else 0
  end;
  return new;
end;
$$;

create function public.item_events_after_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_prog public.user_progress%rowtype;
  v_today date := current_date;
  v_streak integer;
  v_freezes integer;
  v_xp integer;
begin
  update public.items set
    status = case new.kind
      when 'used' then 'used'::public.item_status
      when 'tossed' then 'tossed'::public.item_status
      else status end,
    amount_left = case when new.kind = 'half' then 0.5 else amount_left end,
    resolved_at = case when new.kind in ('used', 'tossed') then now() else resolved_at end
  where id = new.item_id;

  insert into public.user_progress (user_id) values (new.user_id) on conflict (user_id) do nothing;
  select * into v_prog from public.user_progress where user_id = new.user_id for update;

  v_streak := v_prog.streak_days;
  v_freezes := v_prog.streak_freezes;
  if new.kind = 'used' then
    if v_prog.last_rescue_date = v_today then
      null;
    elsif v_prog.last_rescue_date = v_today - 1 then
      v_streak := v_streak + 1;
    elsif v_prog.last_rescue_date = v_today - 2 and v_freezes > 0 then
      v_streak := v_streak + 1;
      v_freezes := v_freezes - 1;
    else
      v_streak := 1;
    end if;
  end if;

  v_xp := v_prog.xp + new.xp;
  update public.user_progress set
    xp = v_xp,
    -- Level n starts at 25*n*(n-1) XP: LV2 50, LV3 150, LV4 300, LV5 500
    level = floor((1 + sqrt(1 + 4 * v_xp / 25.0)) / 2)::integer,
    streak_days = v_streak,
    streak_freezes = v_freezes,
    last_rescue_date = case when new.kind = 'used' then v_today else last_rescue_date end,
    updated_at = now()
  where user_id = new.user_id;
  return null;
end;
$$;

create trigger item_events_before_insert
  before insert on public.item_events
  for each row execute function public.item_events_before_insert();

create trigger item_events_after_insert
  after insert on public.item_events
  for each row execute function public.item_events_after_insert();

-- Join a shared fridge by invite code
create function public.join_household(code text) returns uuid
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
  values (v_household, auth.uid())
  on conflict do nothing;
  return v_household;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.item_events_before_insert() from public, anon, authenticated;
revoke execute on function public.item_events_after_insert() from public, anon, authenticated;
revoke execute on function public.join_household(text) from public, anon;
grant execute on function public.join_household(text) to authenticated;
revoke execute on function public.is_household_member(uuid) from public, anon;
revoke execute on function public.shares_household(uuid) from public, anon;
grant execute on function public.is_household_member(uuid) to authenticated;
grant execute on function public.shares_household(uuid) to authenticated;

-- Row level security
alter table public.profiles enable row level security;
alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.items enable row level security;
alter table public.item_events enable row level security;
alter table public.user_progress enable row level security;

create policy "profiles: read self and housemates" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or public.shares_household(id));
create policy "profiles: update self" on public.profiles
  for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "households: members read" on public.households
  for select to authenticated using (public.is_household_member(id));
create policy "households: members rename" on public.households
  for update to authenticated
  using (public.is_household_member(id)) with check (public.is_household_member(id));

create policy "household_members: members read" on public.household_members
  for select to authenticated using (public.is_household_member(household_id));
create policy "household_members: leave" on public.household_members
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "items: members read" on public.items
  for select to authenticated using (public.is_household_member(household_id));
create policy "items: members add" on public.items
  for insert to authenticated
  with check (public.is_household_member(household_id) and added_by = (select auth.uid()));
create policy "items: members edit" on public.items
  for update to authenticated
  using (public.is_household_member(household_id)) with check (public.is_household_member(household_id));
create policy "items: members delete" on public.items
  for delete to authenticated using (public.is_household_member(household_id));

create policy "item_events: members read" on public.item_events
  for select to authenticated using (public.is_household_member(household_id));
create policy "item_events: members log" on public.item_events
  for insert to authenticated with check (public.is_household_member(household_id));

create policy "user_progress: read self and housemates" on public.user_progress
  for select to authenticated
  using (user_id = (select auth.uid()) or public.shares_household(user_id));

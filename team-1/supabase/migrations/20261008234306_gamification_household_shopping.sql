-- Dibs on a housemate's at-risk item
alter table public.items add column claimed_by uuid references auth.users(id) on delete set null;
create index items_claimed_by_idx on public.items (claimed_by);

-- Equipped fridge skin
alter table public.profiles add column skin text not null default 'classic'
  check (skin in ('classic', 'spooky', 'mint', 'cabin', 'night'));

-- Shared shopping list
create table public.shopping_items (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  name text not null check (length(name) between 1 and 80),
  checked boolean not null default false,
  added_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index shopping_items_household_idx on public.shopping_items (household_id, created_at);
create index shopping_items_added_by_idx on public.shopping_items (added_by);
alter table public.shopping_items enable row level security;
create policy "shopping_items: members read" on public.shopping_items
  for select to authenticated using (private.is_household_member(household_id));
create policy "shopping_items: members add" on public.shopping_items
  for insert to authenticated with check (private.is_household_member(household_id));
create policy "shopping_items: members edit" on public.shopping_items
  for update to authenticated
  using (private.is_household_member(household_id)) with check (private.is_household_member(household_id));
create policy "shopping_items: members delete" on public.shopping_items
  for delete to authenticated using (private.is_household_member(household_id));

-- Quest completions (bonus XP decided server-side, once per quest per day)
create table public.quest_completions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  quest_id text not null check (length(quest_id) between 1 and 60),
  completed_on date not null default current_date,
  xp integer not null default 0,
  created_at timestamptz not null default now(),
  unique (user_id, quest_id, completed_on)
);
alter table public.quest_completions enable row level security;
create policy "quest_completions: read own" on public.quest_completions
  for select to authenticated using (user_id = (select auth.uid()));
create policy "quest_completions: log own" on public.quest_completions
  for insert to authenticated with check (user_id = (select auth.uid()));

-- Plus fake-door waitlist
create table public.plus_waitlist (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  email text not null check (length(email) between 3 and 254),
  plan text not null check (plan in ('month', 'year')),
  created_at timestamptz not null default now()
);
alter table public.plus_waitlist enable row level security;
create policy "plus_waitlist: read own" on public.plus_waitlist
  for select to authenticated using (user_id = (select auth.uid()));
create policy "plus_waitlist: join" on public.plus_waitlist
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "plus_waitlist: update own" on public.plus_waitlist
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- One place that grants XP: recomputes level and gives a streak freeze (max 3) on each level-up
create function private.award_xp(p_user uuid, p_xp integer) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_prog public.user_progress%rowtype;
  v_xp integer;
  v_level integer;
begin
  insert into public.user_progress (user_id) values (p_user) on conflict (user_id) do nothing;
  select * into v_prog from public.user_progress where user_id = p_user for update;
  v_xp := v_prog.xp + p_xp;
  -- Level n starts at 25*n*(n-1) XP: LV2 50, LV3 150, LV4 300, LV5 500
  v_level := floor((1 + sqrt(1 + 4 * v_xp / 25.0)) / 2)::integer;
  update public.user_progress set
    xp = v_xp,
    level = v_level,
    streak_freezes = case when v_level > v_prog.level then least(v_prog.streak_freezes + 1, 3) else v_prog.streak_freezes end,
    updated_at = now()
  where user_id = p_user;
end;
$$;
revoke execute on function private.award_xp(uuid, integer) from public, anon, authenticated;

create or replace function public.item_events_after_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_prog public.user_progress%rowtype;
  v_today date := current_date;
  v_streak integer;
  v_freezes integer;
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

  if new.kind = 'used' then
    select * into v_prog from public.user_progress where user_id = new.user_id for update;
    v_streak := v_prog.streak_days;
    v_freezes := v_prog.streak_freezes;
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
    update public.user_progress set
      streak_days = v_streak,
      streak_freezes = v_freezes,
      last_rescue_date = v_today,
      updated_at = now()
    where user_id = new.user_id;
  end if;

  if new.xp > 0 then
    perform private.award_xp(new.user_id, new.xp);
  end if;
  return null;
end;
$$;

create function public.quest_completions_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.user_id := coalesce(auth.uid(), new.user_id);
  new.completed_on := current_date;
  new.xp := 25;
  return new;
end;
$$;

create function public.quest_completions_after_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.award_xp(new.user_id, new.xp);
  return null;
end;
$$;

create trigger quest_completions_before_insert
  before insert on public.quest_completions
  for each row execute function public.quest_completions_before_insert();
create trigger quest_completions_after_insert
  after insert on public.quest_completions
  for each row execute function public.quest_completions_after_insert();

revoke execute on function public.quest_completions_before_insert() from public, anon, authenticated;
revoke execute on function public.quest_completions_after_insert() from public, anon, authenticated;

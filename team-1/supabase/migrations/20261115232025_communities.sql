-- Communities: groups like a campus or residence that add up the food their members use in time.
-- People only ever see totals; individual events stay private to each household.

create table public.communities (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9]{3,12}$'),
  name text not null,
  created_at timestamptz not null default now()
);

create table public.community_members (
  community_id uuid not null references public.communities(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (community_id, user_id)
);

create index community_members_user_idx on public.community_members (user_id);

alter table public.communities enable row level security;
alter table public.community_members enable row level security;

create policy "Signed-in people can see communities" on public.communities
  for select to authenticated using (true);

create policy "People see their own memberships" on public.community_members
  for select to authenticated using (user_id = auth.uid());

create policy "People can leave a community" on public.community_members
  for delete to authenticated using (user_id = auth.uid());

-- Joining goes through this function so a code is all anyone needs.
create or replace function public.join_community(code text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  target uuid;
begin
  if auth.uid() is null then
    raise exception 'Sign in to join a community';
  end if;
  select c.id into target from public.communities c where c.code = upper(trim(join_community.code));
  if target is null then
    raise exception 'No community with that code';
  end if;
  insert into public.community_members (community_id, user_id) values (target, auth.uid())
    on conflict do nothing;
  return target;
end;
$$;

-- Totals for this calendar month: everyone on FridgePal, plus each community the caller belongs to.
-- "Used in time" means used on or before its date (days_left is null for events logged before it was recorded).
create or replace function public.community_impact()
returns table (scope text, community_id uuid, name text, code text, items_this_month bigint, members bigint)
language sql
stable
security definer
set search_path = public
as $$
  with month_events as (
    select e.user_id
    from public.item_events e
    where e.kind = 'used'
      and (e.days_left is null or e.days_left >= 0)
      and e.created_at >= date_trunc('month', now())
  )
  select 'global'::text, null::uuid, 'Everyone on FridgePal'::text, null::text,
         (select count(*) from month_events),
         (select count(distinct user_id) from month_events)
  union all
  select 'community'::text, c.id, c.name, c.code,
         (select count(*) from month_events me join public.community_members m on m.user_id = me.user_id and m.community_id = c.id),
         (select count(*) from public.community_members m where m.community_id = c.id)
  from public.communities c
  where auth.uid() is not null
    and exists (select 1 from public.community_members m where m.community_id = c.id and m.user_id = auth.uid());
$$;

revoke all on function public.join_community(text) from public;
revoke all on function public.community_impact() from public;
grant execute on function public.join_community(text) to authenticated;
grant execute on function public.community_impact() to authenticated;

insert into public.communities (code, name) values ('UOFT', 'University of Toronto')
  on conflict (code) do nothing;

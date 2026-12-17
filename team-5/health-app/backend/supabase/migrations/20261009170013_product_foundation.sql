begin;
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table public.plans (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 kind text not null check (kind in ('workout','meal')),
 title text not null check (length(btrim(title)) between 1 and 120),
 instructions text not null check (length(btrim(instructions)) between 1 and 10000),
 version integer not null default 1 check (version > 0),
 updated_at timestamptz not null default now()
);
create index plans_owner_updated on public.plans(user_id, updated_at desc);
create table public.plan_versions (
 plan_id uuid not null references public.plans(id) on delete cascade,
 version integer not null,
 user_id uuid not null references auth.users(id) on delete cascade,
 title text not null,
 kind text not null,
 instructions text not null,
 created_at timestamptz not null default now(),
 primary key(plan_id,version)
);
create index plan_versions_owner on public.plan_versions(user_id);
create table public.meals (
 id uuid primary key,
 user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 name text not null check(length(btrim(name)) between 1 and 160),
 kcal numeric not null check(kcal between 0 and 20000),
 protein_g numeric not null check(protein_g between 0 and 2000),
 carbs_g numeric not null check(carbs_g between 0 and 2000),
 fat_g numeric not null check(fat_g between 0 and 2000),
 source text not null default 'manual' check(source in ('manual','photo_confirmed')),
 logged_at timestamptz not null default now()
);
create index meals_owner_logged on public.meals(user_id,logged_at desc);
create table public.activities (
 id uuid primary key,
 user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 name text not null check(length(btrim(name)) between 1 and 160),
 minutes integer not null check(minutes between 1 and 1440),
 logged_at timestamptz not null default now()
);
create index activities_owner_logged on public.activities(user_id,logged_at desc);
create table public.check_ins (
 user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 day date not null default (now() at time zone 'UTC')::date,
 energy integer not null check(energy between 1 and 5),
 primary key(user_id,day)
);
create table public.reward_ledger (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 kind text not null check(kind in ('check_in','activity')),
 day date not null default (now() at time zone 'UTC')::date,
 amount integer not null check(amount > 0),
 created_at timestamptz not null default now(),
 unique(user_id,kind,day)
);

alter table public.plans enable row level security;
alter table public.plan_versions enable row level security;
alter table public.meals enable row level security;
alter table public.activities enable row level security;
alter table public.check_ins enable row level security;
alter table public.reward_ledger enable row level security;

create policy plans_select on public.plans for select to authenticated using(user_id=(select auth.uid()));
create policy plans_insert on public.plans for insert to authenticated with check(user_id=(select auth.uid()));
create policy plans_update on public.plans for update to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
create policy versions_select on public.plan_versions for select to authenticated using(user_id=(select auth.uid()));
create policy meals_select on public.meals for select to authenticated using(user_id=(select auth.uid()));
create policy meals_insert on public.meals for insert to authenticated with check(user_id=(select auth.uid()));
create policy activities_select on public.activities for select to authenticated using(user_id=(select auth.uid()));
create policy activities_insert on public.activities for insert to authenticated with check(user_id=(select auth.uid()));
create policy checkins_select on public.check_ins for select to authenticated using(user_id=(select auth.uid()));
create policy checkins_insert on public.check_ins for insert to authenticated with check(user_id=(select auth.uid()) and day=(now() at time zone 'UTC')::date);
create policy checkins_update on public.check_ins for update to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()) and day=(now() at time zone 'UTC')::date);
create policy rewards_select on public.reward_ledger for select to authenticated using(user_id=(select auth.uid()));

-- The trigger is privileged only to write read-only history, never to edit a user's plan.
create function private.snapshot_plan() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if auth.uid() is null or new.user_id is distinct from auth.uid() then raise exception 'Unauthorized' using errcode='42501'; end if;
 if TG_OP='INSERT' then new.version:=1;
 else
  if new.user_id is distinct from old.user_id or new.id is distinct from old.id then raise exception 'Immutable identity' using errcode='42501'; end if;
  new.version:=old.version+1;
 end if;
 new.updated_at:=now();
 return new;
end $$;
create function private.write_plan_snapshot() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or new.user_id is distinct from auth.uid() then raise exception 'Unauthorized' using errcode='42501'; end if;
 insert into public.plan_versions(plan_id,version,user_id,title,kind,instructions) values(new.id,new.version,new.user_id,new.title,new.kind,new.instructions);
 return new;
end $$;
create trigger plan_version_before before insert or update on public.plans for each row execute function private.snapshot_plan();
create trigger plan_history_after after insert or update on public.plans for each row execute function private.write_plan_snapshot();

create function private.grant_participation_reward() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or new.user_id is distinct from auth.uid() then raise exception 'Unauthorized' using errcode='42501'; end if;
 insert into public.reward_ledger(user_id,kind,amount)
 values(new.user_id,case when TG_TABLE_NAME='check_ins' then 'check_in' else 'activity' end,case when TG_TABLE_NAME='check_ins' then 5 else 10 end)
 on conflict(user_id,kind,day) do nothing;
 return new;
end $$;
create trigger checkin_reward after insert on public.check_ins for each row execute function private.grant_participation_reward();
create trigger activity_reward after insert on public.activities for each row execute function private.grant_participation_reward();
revoke all on all functions in schema private from public,anon,authenticated;

create function public.save_plan(p_id uuid,p_title text,p_kind text,p_instructions text,p_expected_version integer)
returns void language plpgsql security invoker set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Sign in required' using errcode='42501'; end if;
 if p_expected_version=0 then
  insert into public.plans(id,title,kind,instructions) values(p_id,p_title,p_kind,p_instructions) on conflict(id) do nothing;
 else
  update public.plans set title=p_title,kind=p_kind,instructions=p_instructions where id=p_id and user_id=auth.uid() and version=p_expected_version;
 end if;
 if not found then
  -- A retry after a lost response is successful only for the exact resulting revision.
  if exists(select 1 from public.plans where id=p_id and user_id=auth.uid() and version=p_expected_version+1 and title=p_title and kind=p_kind and instructions=p_instructions) then return; end if;
  raise exception 'Plan version conflict; reload before saving' using errcode='40001';
 end if;
end $$;
create function public.log_meal(p_id uuid,p_name text,p_kcal numeric,p_protein_g numeric,p_carbs_g numeric,p_fat_g numeric)
returns void language plpgsql security invoker set search_path='' as $$
begin
 insert into public.meals(id,name,kcal,protein_g,carbs_g,fat_g) values(p_id,p_name,p_kcal,p_protein_g,p_carbs_g,p_fat_g) on conflict(id) do nothing;
 if not found and not exists(select 1 from public.meals where id=p_id and user_id=auth.uid() and name=p_name and kcal=p_kcal and protein_g=p_protein_g and carbs_g=p_carbs_g and fat_g=p_fat_g) then
  raise exception 'This submission ID already exists. Refresh your records before starting a new entry.' using errcode='P0001';
 end if;
end
$$;
create function public.log_activity(p_id uuid,p_name text,p_minutes integer)
returns void language plpgsql security invoker set search_path='' as $$
begin
 insert into public.activities(id,name,minutes) values(p_id,p_name,p_minutes) on conflict(id) do nothing;
 if not found and not exists(select 1 from public.activities where id=p_id and user_id=auth.uid() and name=p_name and minutes=p_minutes) then
  raise exception 'This submission ID already exists. Refresh your records before starting a new entry.' using errcode='P0001';
 end if;
end
$$;
create function public.daily_check_in(p_energy integer)
returns void language sql security invoker set search_path='' as $$
 insert into public.check_ins(energy) values(p_energy) on conflict(user_id,day) do update set energy=excluded.energy;
$$;
create function public.reward_balance() returns bigint language sql stable security invoker set search_path='' as $$
 select coalesce(sum(amount),0)::bigint from public.reward_ledger where user_id=auth.uid();
$$;

revoke all on public.plans,public.plan_versions,public.meals,public.activities,public.check_ins,public.reward_ledger from anon,authenticated;
grant select on public.plans,public.plan_versions,public.meals,public.activities,public.check_ins,public.reward_ledger to authenticated;
grant insert(id,title,kind,instructions) on public.plans to authenticated;
grant update(title,kind,instructions) on public.plans to authenticated;
grant insert(id,name,kcal,protein_g,carbs_g,fat_g) on public.meals to authenticated;
grant insert(id,name,minutes) on public.activities to authenticated;
grant insert(energy) on public.check_ins to authenticated;
grant update(energy) on public.check_ins to authenticated;
revoke all on function public.save_plan(uuid,text,text,text,integer),public.log_meal(uuid,text,numeric,numeric,numeric,numeric),public.log_activity(uuid,text,integer),public.daily_check_in(integer),public.reward_balance() from public,anon,authenticated;
grant execute on function public.save_plan(uuid,text,text,text,integer),public.log_meal(uuid,text,numeric,numeric,numeric,numeric),public.log_activity(uuid,text,integer),public.daily_check_in(integer),public.reward_balance() to authenticated;
commit;

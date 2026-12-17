begin;
-- User-selected preferences. None of these values confer authorization.
create table public.wellness_profiles (
 user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
 goal text check(length(goal)<=2000),
 experience text check(length(experience)<=2000),
 available_minutes integer check(available_minutes between 1 and 1440),
 equipment text check(length(equipment)<=2000),
 diet_preferences text check(length(diet_preferences)<=2000),
 allergies text check(length(allergies)<=2000),
 considerations text check(length(considerations)<=2000),
 plan_period text check(length(plan_period)<=2000),
 assistant_name text check(length(assistant_name)<=80),
 sleep_target_hours numeric check(sleep_target_hours between 0 and 24),
 onboarding_completed_at timestamptz,
 updated_at timestamptz not null default now()
);
create table public.sleep_records (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 local_date date not null check(local_date between date '1900-01-01' and date '2100-12-31'),
 hours numeric not null check(hours between 0 and 24),
 quality integer check(quality between 1 and 5),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(user_id,local_date)
);
create table public.plan_progress (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 plan_id uuid not null,
 plan_version integer not null,
 item_index integer not null check(item_index>=0),
 item_label text not null check(length(item_label) between 1 and 200),
 status text not null check(status in ('done','partial','skipped')),
 local_date date not null check(local_date between date '1900-01-01' and date '2100-12-31'),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 foreign key(plan_id,plan_version) references public.plan_versions(plan_id,version) on delete cascade,
 unique(user_id,plan_id,plan_version,item_index)
);
create index plan_progress_owner_date on public.plan_progress(user_id,local_date);
alter table public.wellness_profiles enable row level security;
alter table public.sleep_records enable row level security;
alter table public.plan_progress enable row level security;
create policy wellness_profile_select on public.wellness_profiles for select to authenticated using(user_id=(select auth.uid()));
create policy wellness_profile_insert on public.wellness_profiles for insert to authenticated with check(user_id=(select auth.uid()));
create policy wellness_profile_update on public.wellness_profiles for update to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
create policy sleep_select on public.sleep_records for select to authenticated using(user_id=(select auth.uid()));
create policy sleep_insert on public.sleep_records for insert to authenticated with check(user_id=(select auth.uid()));
create policy sleep_update on public.sleep_records for update to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
create policy progress_select on public.plan_progress for select to authenticated using(user_id=(select auth.uid()));
create policy progress_insert on public.plan_progress for insert to authenticated with check(user_id=(select auth.uid()));
create policy progress_update on public.plan_progress for update to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
create policy progress_delete on public.plan_progress for delete to authenticated using(
 user_id=(select auth.uid()) and exists(select 1 from public.plans p where p.id=plan_id and p.version=plan_version)
);

-- Invoker triggers enforce the same validation for RPCs and any direct permitted write.
create function private.touch_wellness_record() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if auth.uid() is null or new.user_id is distinct from auth.uid() then raise exception 'Sign in required' using errcode='42501'; end if;
 if TG_OP='UPDATE' and (to_jsonb(new)-'updated_at') is distinct from (to_jsonb(old)-'updated_at') then new.updated_at:=now(); end if;
 return new;
end $$;
create trigger profile_touch before insert or update on public.wellness_profiles for each row execute function private.touch_wellness_record();
create trigger sleep_touch before insert or update on public.sleep_records for each row execute function private.touch_wellness_record();

create function private.validate_plan_progress() returns trigger language plpgsql security invoker set search_path='' as $$
declare
 v_plan public.plans;
 v_snapshot public.plan_versions;
 v_count integer;
begin
 if auth.uid() is null or new.user_id is distinct from auth.uid() then raise exception 'Sign in required' using errcode='42501'; end if;
 select * into v_plan from public.plans where id=new.plan_id and user_id=auth.uid();
 if not found then raise exception 'Plan is unavailable' using errcode='42501'; end if;
 select * into v_snapshot from public.plan_versions where plan_id=new.plan_id and version=new.plan_version and user_id=auth.uid();
 if not found then raise exception 'Plan version is unavailable' using errcode='40001'; end if;
 -- Exact retries retain the original receipt, even if the plan has since changed.
 if TG_OP='UPDATE' and (to_jsonb(new)-'updated_at') is not distinct from (to_jsonb(old)-'updated_at') then return old; end if;
 if v_plan.version<>new.plan_version then raise exception 'Plan changed; refresh before recording progress' using errcode='40001'; end if;
 if v_snapshot.structured_payload is null then
  if new.item_index<>0 then raise exception 'Invalid plan item' using errcode='22023'; end if;
  new.item_label:=v_snapshot.title;
 else
  v_count:=jsonb_array_length(v_snapshot.structured_payload->'items');
  if new.item_index<0 or new.item_index>=v_count then raise exception 'Invalid plan item' using errcode='22023'; end if;
  new.item_label:=v_snapshot.structured_payload->'items'->new.item_index->>'label';
 end if;
 if TG_OP='UPDATE' then new.updated_at:=now(); end if;
 return new;
end $$;
create trigger progress_validate before insert or update on public.plan_progress for each row execute function private.validate_plan_progress();
revoke all on function private.touch_wellness_record(),private.validate_plan_progress() from public,anon,authenticated;

-- JSON patch semantics preserve preferences omitted by a different form/device.
create function public.save_wellness_profile(p_patch jsonb) returns public.wellness_profiles
language plpgsql security invoker set search_path='' as $$
declare v_input public.wellness_profiles; v_result public.wellness_profiles;
begin
 if auth.uid() is null then raise exception 'Sign in required' using errcode='42501'; end if;
 if p_patch is null or jsonb_typeof(p_patch)<>'object' or exists(
  select 1 from jsonb_object_keys(p_patch) k where k not in ('goal','experience','available_minutes','equipment','diet_preferences','allergies','considerations','plan_period','assistant_name','sleep_target_hours','onboarding_completed_at')
 ) then raise exception 'Invalid preference fields' using errcode='22023'; end if;
 select * into v_input from jsonb_populate_record(null::public.wellness_profiles,p_patch);
 insert into public.wellness_profiles(goal,experience,available_minutes,equipment,diet_preferences,allergies,considerations,plan_period,assistant_name,sleep_target_hours,onboarding_completed_at)
 values(v_input.goal,v_input.experience,v_input.available_minutes,v_input.equipment,v_input.diet_preferences,v_input.allergies,v_input.considerations,v_input.plan_period,v_input.assistant_name,v_input.sleep_target_hours,v_input.onboarding_completed_at)
 on conflict(user_id) do update set
 goal=case when p_patch?'goal' then excluded.goal else wellness_profiles.goal end,
 experience=case when p_patch?'experience' then excluded.experience else wellness_profiles.experience end,
 available_minutes=case when p_patch?'available_minutes' then excluded.available_minutes else wellness_profiles.available_minutes end,
 equipment=case when p_patch?'equipment' then excluded.equipment else wellness_profiles.equipment end,
 diet_preferences=case when p_patch?'diet_preferences' then excluded.diet_preferences else wellness_profiles.diet_preferences end,
 allergies=case when p_patch?'allergies' then excluded.allergies else wellness_profiles.allergies end,
 considerations=case when p_patch?'considerations' then excluded.considerations else wellness_profiles.considerations end,
 plan_period=case when p_patch?'plan_period' then excluded.plan_period else wellness_profiles.plan_period end,
 assistant_name=case when p_patch?'assistant_name' then excluded.assistant_name else wellness_profiles.assistant_name end,
 sleep_target_hours=case when p_patch?'sleep_target_hours' then excluded.sleep_target_hours else wellness_profiles.sleep_target_hours end,
 onboarding_completed_at=case when p_patch?'onboarding_completed_at' then excluded.onboarding_completed_at else wellness_profiles.onboarding_completed_at end
 returning * into v_result;
 return v_result;
end $$;
create function public.save_sleep(p_local_date date,p_hours numeric,p_quality integer default null) returns public.sleep_records
language plpgsql security invoker set search_path='' as $$
declare v_result public.sleep_records;
begin
 if auth.uid() is null then raise exception 'Sign in required' using errcode='42501'; end if;
 insert into public.sleep_records(local_date,hours,quality) values(p_local_date,p_hours,p_quality)
 on conflict(user_id,local_date) do update set hours=excluded.hours,quality=excluded.quality returning * into v_result;
 return v_result;
end $$;
create function public.save_plan_progress(p_plan_id uuid,p_plan_version integer,p_item_index integer,p_status text,p_local_date date) returns public.plan_progress
language plpgsql security invoker set search_path='' as $$
declare v_result public.plan_progress;
begin
 if auth.uid() is null then raise exception 'Sign in required' using errcode='42501'; end if;
 select * into v_result from public.plan_progress where user_id=auth.uid() and plan_id=p_plan_id and plan_version=p_plan_version and item_index=p_item_index;
 if found and v_result.status=p_status and v_result.local_date=p_local_date then return v_result; end if;
 insert into public.plan_progress(plan_id,plan_version,item_index,status,local_date) values(p_plan_id,p_plan_version,p_item_index,p_status,p_local_date)
 on conflict(user_id,plan_id,plan_version,item_index) do update set status=excluded.status,local_date=excluded.local_date returning * into v_result;
 return v_result;
end $$;
create function public.clear_plan_progress(p_plan_id uuid,p_plan_version integer,p_item_index integer) returns void
language plpgsql security invoker set search_path='' as $$
declare v_version integer;
begin
 if auth.uid() is null then raise exception 'Sign in required' using errcode='42501'; end if;
 select version into v_version from public.plans where id=p_plan_id and user_id=auth.uid();
 if not found then raise exception 'Plan is unavailable' using errcode='42501'; end if;
 if v_version<>p_plan_version then raise exception 'Plan changed; refresh before clearing progress' using errcode='40001'; end if;
 delete from public.plan_progress where user_id=auth.uid() and plan_id=p_plan_id and plan_version=p_plan_version and item_index=p_item_index;
end $$;

revoke all on public.wellness_profiles,public.sleep_records,public.plan_progress from public,anon,authenticated;
grant select on public.wellness_profiles,public.sleep_records,public.plan_progress to authenticated;
grant insert(goal,experience,available_minutes,equipment,diet_preferences,allergies,considerations,plan_period,assistant_name,sleep_target_hours,onboarding_completed_at),update(goal,experience,available_minutes,equipment,diet_preferences,allergies,considerations,plan_period,assistant_name,sleep_target_hours,onboarding_completed_at) on public.wellness_profiles to authenticated;
grant insert(local_date,hours,quality),update(hours,quality) on public.sleep_records to authenticated;
grant insert(plan_id,plan_version,item_index,status,local_date),update(status,local_date),delete on public.plan_progress to authenticated;
revoke all on function public.save_wellness_profile(jsonb),public.save_sleep(date,numeric,integer),public.save_plan_progress(uuid,integer,integer,text,date),public.clear_plan_progress(uuid,integer,integer) from public,anon,authenticated;
grant execute on function public.save_wellness_profile(jsonb),public.save_sleep(date,numeric,integer),public.save_plan_progress(uuid,integer,integer,text,date),public.clear_plan_progress(uuid,integer,integer) to authenticated;
commit;

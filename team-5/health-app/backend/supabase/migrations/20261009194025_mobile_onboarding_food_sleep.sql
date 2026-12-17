begin;

-- Optional preferences only: these are not actual meal/sleep records or medical targets.
alter table public.wellness_profiles
 add column cuisine_preferences text check(length(cuisine_preferences)<=2000),
 add column meals_per_day integer check(meals_per_day between 1 and 6),
 add column usual_bedtime text check(length(usual_bedtime)=5 and usual_bedtime ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
 add column usual_wake_time text check(length(usual_wake_time)=5 and usual_wake_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');

comment on column public.wellness_profiles.cuisine_preferences is 'Optional newline-separated readable cuisine preferences; null means unknown, not no restrictions.';
comment on column public.wellness_profiles.meals_per_day is 'Self-reported exact usual meal count (1–6), not a recommended target. Null means not supplied.';
comment on column public.wellness_profiles.usual_bedtime is 'Self-reported local civil clock preference, HH:mm; no date, timezone or recorded sleep duration.';
comment on column public.wellness_profiles.usual_wake_time is 'Self-reported local civil clock preference, HH:mm; no date, timezone or recorded sleep duration.';

-- Retain the current ownership policies and restricted grants; do not grant user_id/updated_at writes.
grant insert(cuisine_preferences,meals_per_day,usual_bedtime,usual_wake_time),
 update(cuisine_preferences,meals_per_day,usual_bedtime,usual_wake_time)
 on public.wellness_profiles to authenticated;

create or replace function public.save_wellness_profile(p_patch jsonb) returns public.wellness_profiles
language plpgsql security invoker set search_path='' as $$
declare v_input public.wellness_profiles; v_result public.wellness_profiles;
begin
 if auth.uid() is null then raise exception 'Sign in required' using errcode='42501'; end if;
 if p_patch is null or jsonb_typeof(p_patch)<>'object' or exists(
  select 1 from jsonb_object_keys(p_patch) k where k not in ('goal','experience','available_minutes','equipment','diet_preferences','cuisine_preferences','meals_per_day','allergies','considerations','plan_period','assistant_name','sleep_target_hours','usual_bedtime','usual_wake_time','onboarding_completed_at')
 ) then raise exception 'Invalid preference fields' using errcode='22023'; end if;
 -- Check the new JSON types before conversion, including fractions that PostgreSQL may otherwise round.
 if exists(select 1 from jsonb_each(p_patch) e where e.key in ('cuisine_preferences','usual_bedtime','usual_wake_time') and jsonb_typeof(e.value) not in ('string','null')) then
  raise exception 'Invalid preference value type' using errcode='22023';
 end if;
 if p_patch?'meals_per_day' and jsonb_typeof(p_patch->'meals_per_day')<>'null' then
  if jsonb_typeof(p_patch->'meals_per_day')<>'number' then raise exception 'Meal count must be a whole number' using errcode='22023'; end if;
  if (p_patch->>'meals_per_day')::numeric<>trunc((p_patch->>'meals_per_day')::numeric) then raise exception 'Meal count must be a whole number' using errcode='22023'; end if;
 end if;
 select * into v_input from jsonb_populate_record(null::public.wellness_profiles,p_patch);
 insert into public.wellness_profiles(goal,experience,available_minutes,equipment,diet_preferences,cuisine_preferences,meals_per_day,allergies,considerations,plan_period,assistant_name,sleep_target_hours,usual_bedtime,usual_wake_time,onboarding_completed_at)
 values(v_input.goal,v_input.experience,v_input.available_minutes,v_input.equipment,v_input.diet_preferences,v_input.cuisine_preferences,v_input.meals_per_day,v_input.allergies,v_input.considerations,v_input.plan_period,v_input.assistant_name,v_input.sleep_target_hours,v_input.usual_bedtime,v_input.usual_wake_time,v_input.onboarding_completed_at)
 on conflict(user_id) do update set
 goal=case when p_patch?'goal' then excluded.goal else wellness_profiles.goal end,
 experience=case when p_patch?'experience' then excluded.experience else wellness_profiles.experience end,
 available_minutes=case when p_patch?'available_minutes' then excluded.available_minutes else wellness_profiles.available_minutes end,
 equipment=case when p_patch?'equipment' then excluded.equipment else wellness_profiles.equipment end,
 diet_preferences=case when p_patch?'diet_preferences' then excluded.diet_preferences else wellness_profiles.diet_preferences end,
 cuisine_preferences=case when p_patch?'cuisine_preferences' then excluded.cuisine_preferences else wellness_profiles.cuisine_preferences end,
 meals_per_day=case when p_patch?'meals_per_day' then excluded.meals_per_day else wellness_profiles.meals_per_day end,
 allergies=case when p_patch?'allergies' then excluded.allergies else wellness_profiles.allergies end,
 considerations=case when p_patch?'considerations' then excluded.considerations else wellness_profiles.considerations end,
 plan_period=case when p_patch?'plan_period' then excluded.plan_period else wellness_profiles.plan_period end,
 assistant_name=case when p_patch?'assistant_name' then excluded.assistant_name else wellness_profiles.assistant_name end,
 sleep_target_hours=case when p_patch?'sleep_target_hours' then excluded.sleep_target_hours else wellness_profiles.sleep_target_hours end,
 usual_bedtime=case when p_patch?'usual_bedtime' then excluded.usual_bedtime else wellness_profiles.usual_bedtime end,
 usual_wake_time=case when p_patch?'usual_wake_time' then excluded.usual_wake_time else wellness_profiles.usual_wake_time end,
 onboarding_completed_at=case when p_patch?'onboarding_completed_at' then excluded.onboarding_completed_at else wellness_profiles.onboarding_completed_at end
 returning * into v_result;
 return v_result;
end $$;

revoke all on function public.save_wellness_profile(jsonb) from public,anon;
grant execute on function public.save_wellness_profile(jsonb) to authenticated;
commit;

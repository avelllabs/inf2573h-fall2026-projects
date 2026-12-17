begin;

-- Templates and actual facts are deliberately separate. Only checked RPCs mutate either.
create table public.workout_routines (
 id uuid primary key,
 user_id uuid not null references auth.users(id) on delete cascade,
 title text not null check(length(btrim(title)) between 1 and 120),
 note text not null check(length(note)<=2000),
 version integer not null check(version>0),
 exercises jsonb not null,
 deleted_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index workout_routines_owner_updated on public.workout_routines(user_id,updated_at desc);
create table public.workout_routine_versions (
 routine_id uuid not null references public.workout_routines(id) on delete cascade,
 version integer not null check(version>0),
 user_id uuid not null references auth.users(id) on delete cascade,
 title text not null,
 note text not null,
 exercises jsonb not null,
 created_at timestamptz not null default now(),
 primary key(routine_id,version)
);
create index workout_routine_versions_owner on public.workout_routine_versions(user_id);
create table public.workout_sessions (
 id uuid primary key,
 user_id uuid not null references auth.users(id) on delete cascade,
 routine_id uuid,
 routine_version integer,
 plan_id uuid,
 plan_version integer,
 title text not null check(length(btrim(title)) between 1 and 120),
 note text not null check(length(note)<=2000),
 started_at timestamptz not null,
 finished_at timestamptz not null,
 active_seconds integer not null check(active_seconds between 1 and 14400),
 body_mass_kg numeric check(body_mass_kg between 20 and 400 and round(body_mass_kg,2)=body_mass_kg),
 energy_reference_confirmed boolean not null,
 exercises jsonb not null,
 summary jsonb not null,
 activity_id uuid not null unique references public.activities(id),
 created_at timestamptz not null default now(),
 foreign key(routine_id,routine_version) references public.workout_routine_versions(routine_id,version),
 foreign key(plan_id,plan_version) references public.plan_versions(plan_id,version),
 check((routine_id is null)=(routine_version is null)),
 check((plan_id is null)=(plan_version is null)),
 check(activity_id=id),
 -- Recovery may follow several paused days; elapsed activity remains independently capped at four hours.
 check(finished_at>=started_at and finished_at-started_at<=interval '30 days')
);
create index workout_sessions_owner_finished on public.workout_sessions(user_id,finished_at desc);
create index workout_sessions_routine_version on public.workout_sessions(routine_id,routine_version) where routine_id is not null;
create index workout_sessions_plan_version on public.workout_sessions(plan_id,plan_version) where plan_id is not null;

alter table public.workout_routines enable row level security;
alter table public.workout_routine_versions enable row level security;
alter table public.workout_sessions enable row level security;
revoke all on public.workout_routines,public.workout_routine_versions,public.workout_sessions from public,anon,authenticated,service_role;
grant select on public.workout_routines,public.workout_routine_versions,public.workout_sessions to authenticated;
create policy workout_routines_owned on public.workout_routines for select to authenticated using(user_id=(select auth.uid()) and not coalesce((nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'is_anonymous')::boolean,false));
create policy workout_routine_versions_owned on public.workout_routine_versions for select to authenticated using(user_id=(select auth.uid()) and not coalesce((nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'is_anonymous')::boolean,false));
create policy workout_sessions_owned on public.workout_sessions for select to authenticated using(user_id=(select auth.uid()) and not coalesce((nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'is_anonymous')::boolean,false));

-- Workout-energy-v1 scenarios are additive; the published exercise release stays immutable.
-- Compendium 2024, conditioning-exercise codes 02054 and 02050, checked 2026-10-12.
-- These are session-level population proxies applied to tracked movement; rest is excluded.
create function private.workout_energy_reference(p_exercise jsonb)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare entry jsonb; metadata jsonb; reference jsonb; weighted boolean; loaded boolean;
begin
 select e.entry,r.metadata into entry,metadata from public.exercise_catalog_entries e join public.exercise_catalog_releases r on r.version=e.catalog_version where e.id=p_exercise->>'exerciseId' and e.catalog_version=p_exercise->>'catalogVersion';
 if not found then return null; end if;
 if entry->'energyReferenceIds' ? (p_exercise->>'energyReferenceId') then
  select ref into reference from jsonb_array_elements(metadata->'energyReferences') ref where ref->>'id'=p_exercise->>'energyReferenceId';
  return reference;
 end if;
 if entry->>'trainingMode'<>'strength' or jsonb_typeof(p_exercise->'sets') is distinct from 'array' then return null; end if;
 select exists(select 1 from jsonb_array_elements(metadata->'equipment') item where entry->'equipmentIds' ? (item->>'id') and item->>'category' in ('free_weight','cable','machine')) into weighted;
 select count(*)>0 and bool_and(s->'reps'<>'null'::jsonb and s->'durationSeconds'='null'::jsonb) and bool_or((s->>'weightKg')::numeric>0) into loaded from jsonb_array_elements(p_exercise->'sets') s;
 if not weighted or not coalesce(loaded,false) then return null; end if;
 if p_exercise->>'energyReferenceId'='workout_v1_resistance_varied' and not exists(select 1 from jsonb_array_elements(p_exercise->'sets') s where (s->>'reps')::integer not between 8 and 15) then
  return jsonb_build_object('id','workout_v1_resistance_varied','sourceId','compendium_conditioning','activityCode','02054','met',3.5,'scope','activity_session','population','adults_19_59','estimateNotMeasurement',true,'sourceUrl','https://pacompendium.com/conditioning-exercise/','referenceVersion','workout-energy-v1');
 end if;
 if p_exercise->>'energyReferenceId'='workout_v1_resistance_vigorous' then
  return jsonb_build_object('id','workout_v1_resistance_vigorous','sourceId','compendium_conditioning','activityCode','02050','met',6,'scope','activity_session','population','adults_19_59','estimateNotMeasurement',true,'sourceUrl','https://pacompendium.com/conditioning-exercise/','referenceVersion','workout-energy-v1');
 end if;
 return null;
end $$;

create function private.valid_workout_exercises(p_value jsonb,p_routine boolean)
returns boolean language plpgsql stable security invoker set search_path='' as $$
declare e jsonb; s jsonb; entry jsonb; k text; n numeric; ids text[]:=array[]::text[]; set_ids text[];
begin
 if p_value is null or jsonb_typeof(p_value)<>'array' or length(p_value::text)>160000 then return false; end if;
 if jsonb_array_length(p_value) not between 1 and 30 then return false; end if;
 for e in select value from jsonb_array_elements(p_value) loop
  if jsonb_typeof(e)<>'object' then return false; end if;
  if (select count(*) from jsonb_object_keys(e))<>9 or not(e ?& array['id','exerciseId','catalogVersion','name','trainingMode','note','activeSeconds','energyReferenceId','sets']) then return false; end if;
  if jsonb_typeof(e->'id')<>'string' or (e->>'id')!~'^[A-Za-z0-9_-]{1,80}$' or e->>'id'=any(ids) then return false; end if;
  ids:=array_append(ids,e->>'id');
  if jsonb_typeof(e->'name')<>'string' or length(e->>'name')>160 or length(btrim(e->>'name'))<1 or jsonb_typeof(e->'note')<>'string' or length(e->>'note')>1000 then return false; end if;
  if jsonb_typeof(e->'trainingMode')<>'string' or e->>'trainingMode' not in ('strength','cardio','mobility','mixed') then return false; end if;
  if jsonb_typeof(e->'activeSeconds')<>'number' then return false; end if;
  n:=(e->>'activeSeconds')::numeric;
  if n not between 0 and 14400 or trunc(n)<>n or (p_routine and n<>0) then return false; end if;
  if e->'exerciseId'='null'::jsonb then
   if e->'catalogVersion'<>'null'::jsonb or e->'energyReferenceId'<>'null'::jsonb then return false; end if;
  else
   if jsonb_typeof(e->'exerciseId')<>'string' or jsonb_typeof(e->'catalogVersion')<>'string' then return false; end if;
   select x.entry into entry from public.exercise_catalog_entries x where x.id=e->>'exerciseId' and x.catalog_version=e->>'catalogVersion';
   if not found or entry->>'trainingMode'<>e->>'trainingMode' then return false; end if;
   if e->'energyReferenceId'<>'null'::jsonb and jsonb_typeof(e->'energyReferenceId')<>'string' then return false; end if;
  end if;
  if jsonb_typeof(e->'sets')<>'array' then return false; end if;
  if jsonb_array_length(e->'sets') not between 1 and 20 then return false; end if;
  set_ids:=array[]::text[];
  for s in select value from jsonb_array_elements(e->'sets') loop
   if jsonb_typeof(s)<>'object' then return false; end if;
   if (select count(*) from jsonb_object_keys(s))<>7 or not(s ?& array['id','kind','reps','weightKg','durationSeconds','restSeconds','completed']) then return false; end if;
   if jsonb_typeof(s->'id')<>'string' or (s->>'id')!~'^[A-Za-z0-9_-]{1,80}$' or s->>'id'=any(set_ids) then return false; end if;
   set_ids:=array_append(set_ids,s->>'id');
   if jsonb_typeof(s->'kind')<>'string' or s->>'kind' not in ('warmup','working') or jsonb_typeof(s->'completed')<>'boolean' or (p_routine and (s->>'completed')::boolean) then return false; end if;
   if (s->'reps'='null'::jsonb)=(s->'durationSeconds'='null'::jsonb) then return false; end if;
   foreach k in array array['reps','weightKg','durationSeconds','restSeconds'] loop
    if s->k='null'::jsonb then
     if k='restSeconds' then return false; end if;
    else
     if jsonb_typeof(s->k)<>'number' then return false; end if;
     n:=(s->>k)::numeric;
     if k='weightKg' then
      if n not between 0 and 500 or round(n,2)<>n or s->'reps'='null'::jsonb then return false; end if;
     else
      if trunc(n)<>n or (k='reps' and n not between 1 and 100) or (k='durationSeconds' and n not between 1 and 14400) or (k='restSeconds' and n not between 0 and 600) then return false; end if;
     end if;
    end if;
   end loop;
  end loop;
  if e->'energyReferenceId'<>'null'::jsonb and private.workout_energy_reference(e) is null then return false; end if;
 end loop;
 return true;
end $$;

create function private.workout_summary(p_exercises jsonb,p_mass numeric,p_confirmed boolean)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare e jsonb; s jsonb; reference jsonb; count_sets integer:=0; count_work integer:=0; count_warm integer:=0; count_ex integer:=0; movement integer:=0; cardio integer:=0; timed integer:=0; volume numeric:=0; kcal numeric:=0; missing_reference boolean:=false; all_done boolean; refs jsonb:='[]'::jsonb; status text;
begin
 for e in select value from jsonb_array_elements(p_exercises) loop
  all_done:=true;
  movement:=movement+(e->>'activeSeconds')::integer;
  if e->>'trainingMode'='cardio' then cardio:=cardio+(e->>'activeSeconds')::integer; end if;
  for s in select value from jsonb_array_elements(e->'sets') loop
   if (s->>'completed')::boolean then
    count_sets:=count_sets+1;
    if s->>'kind'='working' then count_work:=count_work+1; volume:=volume+coalesce((s->>'reps')::numeric*(s->>'weightKg')::numeric,0);
    else count_warm:=count_warm+1; end if;
    timed:=timed+coalesce((s->>'durationSeconds')::integer,0);
   else all_done:=false; end if;
  end loop;
  if all_done then count_ex:=count_ex+1; end if;
  if (e->>'activeSeconds')::integer>0 then
   reference:=private.workout_energy_reference(e);
   if reference is null then missing_reference:=true;
   else
    refs:=refs||jsonb_build_array(jsonb_build_object('exerciseRowId',e->>'id','referenceId',reference->>'id','sourceId',reference->>'sourceId','met',(reference->>'met')::numeric,'seconds',(e->>'activeSeconds')::integer));
    kcal:=kcal+(reference->>'met')::numeric*coalesce(p_mass,0)*(e->>'activeSeconds')::integer/3600;
   end if;
  end if;
 end loop;
 status:=case when movement=0 then 'no_movement' when p_mass is null then 'missing_body_mass' when not p_confirmed then 'unconfirmed_reference' when missing_reference then 'missing_reference' else 'estimated' end;
 return jsonb_build_object('completedSets',count_sets,'completedWorkingSets',count_work,'completedWarmupSets',count_warm,'completedExercises',count_ex,'totalExercises',jsonb_array_length(p_exercises),'workingVolumeKg',round(volume,2),'movementSeconds',movement,'cardioSeconds',cardio,'timedSetSeconds',timed,'kcal',case when status='estimated' then round(kcal,1) else null end,'energyStatus',status,'energyMethod','gross_met_body_mass_movement_seconds','energyReferences',refs);
end $$;

-- Private DEFINER implementations are needed to write immutable snapshots and the linked activity atomically.
-- Public wrappers remain INVOKER; every private operation verifies real user ownership first.
create function private.save_workout_routine(p_id uuid,p_title text,p_note text,p_exercises jsonb,p_expected_version integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); receipt public.workout_routines;
begin
 if uid is null or coalesce((nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'is_anonymous')::boolean,false) then raise exception 'Sign in required' using errcode='42501'; end if;
 if p_id is null or p_expected_version is null or p_expected_version not between 0 and 2147483646 or p_title is null or length(p_title)>120 or length(btrim(p_title))<1 or p_note is null or length(p_note)>2000 or not private.valid_workout_exercises(p_exercises,true) then raise exception 'Invalid workout routine' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended('form-workout:'||uid::text,0));
 select * into receipt from public.workout_routines where id=p_id;
 if found then
  if receipt.user_id=uid and receipt.deleted_at is null and receipt.version=p_expected_version+1 and receipt.title=p_title and receipt.note=p_note and receipt.exercises=p_exercises then return to_jsonb(receipt); end if;
  if receipt.user_id<>uid or receipt.deleted_at is not null or receipt.version<>p_expected_version then raise exception 'Routine version conflict; reload before saving' using errcode='40001'; end if;
  update public.workout_routines set title=p_title,note=p_note,exercises=p_exercises,version=version+1,updated_at=now() where id=p_id returning * into receipt;
 else
  if p_expected_version<>0 then raise exception 'Routine version conflict; reload before saving' using errcode='40001'; end if;
  insert into public.workout_routines(id,user_id,title,note,version,exercises) values(p_id,uid,p_title,p_note,1,p_exercises) returning * into receipt;
 end if;
 insert into public.workout_routine_versions(routine_id,version,user_id,title,note,exercises) values(receipt.id,receipt.version,uid,receipt.title,receipt.note,receipt.exercises);
 return to_jsonb(receipt);
end $$;
create function public.save_workout_routine(p_id uuid,p_title text,p_note text,p_exercises jsonb,p_expected_version integer)
returns jsonb language sql security invoker set search_path='' as $$ select private.save_workout_routine(p_id,p_title,p_note,p_exercises,p_expected_version) $$;

create function private.delete_workout_routine(p_id uuid,p_expected_version integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); receipt public.workout_routines;
begin
 if uid is null or coalesce((nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'is_anonymous')::boolean,false) then raise exception 'Sign in required' using errcode='42501'; end if;
 if p_id is null or p_expected_version is null or p_expected_version<1 then raise exception 'Invalid routine version' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended('form-workout:'||uid::text,0));
 select * into receipt from public.workout_routines where id=p_id and user_id=uid;
 if not found or receipt.version<>p_expected_version then raise exception 'Routine version conflict; reload before deleting' using errcode='40001'; end if;
 if receipt.deleted_at is null then update public.workout_routines set deleted_at=now(),updated_at=now() where id=p_id returning * into receipt; end if;
 return to_jsonb(receipt);
end $$;
create function public.delete_workout_routine(p_id uuid,p_expected_version integer)
returns jsonb language sql security invoker set search_path='' as $$ select private.delete_workout_routine(p_id,p_expected_version) $$;

create function private.finish_workout_session(p_id uuid,p_routine_id uuid,p_routine_version integer,p_plan_id uuid,p_plan_version integer,p_title text,p_note text,p_started_at timestamptz,p_finished_at timestamptz,p_active_seconds integer,p_body_mass_kg numeric,p_energy_reference_confirmed boolean,p_exercises jsonb,p_confirmed boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); receipt public.workout_sessions; facts jsonb;
begin
 if uid is null or coalesce((nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'is_anonymous')::boolean,false) then raise exception 'Sign in required' using errcode='42501'; end if;
 if p_confirmed is distinct from true then raise exception 'Explicit finish confirmation required' using errcode='22023'; end if;
 if p_id is null or p_title is null or length(p_title)>120 or length(btrim(p_title))<1 or p_note is null or length(p_note)>2000
 or (p_routine_id is null)<>(p_routine_version is null) or (p_plan_id is null)<>(p_plan_version is null)
 or p_started_at is null or p_finished_at is null or not isfinite(p_started_at) or not isfinite(p_finished_at) or p_finished_at<p_started_at or p_finished_at-p_started_at>interval '30 days' or p_finished_at>now()+interval '5 minutes'
 or p_active_seconds is null or p_active_seconds not between 1 and 14400 or p_active_seconds>ceil(extract(epoch from p_finished_at-p_started_at))
 or (p_body_mass_kg is not null and (p_body_mass_kg not between 20 and 400 or round(p_body_mass_kg,2)<>p_body_mass_kg))
 or p_energy_reference_confirmed is null or not private.valid_workout_exercises(p_exercises,false) then raise exception 'Invalid workout session' using errcode='22023'; end if;
 facts:=private.workout_summary(p_exercises,p_body_mass_kg,p_energy_reference_confirmed);
 if (facts->>'completedSets')::integer<1 or (facts->>'movementSeconds')::integer>p_active_seconds then raise exception 'Complete a set and check the session timers' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended('form-workout:'||uid::text,0));
 select * into receipt from public.workout_sessions where id=p_id;
 if found then
  if receipt.user_id=uid and receipt.routine_id is not distinct from p_routine_id and receipt.routine_version is not distinct from p_routine_version and receipt.plan_id is not distinct from p_plan_id and receipt.plan_version is not distinct from p_plan_version
   and receipt.title=p_title and receipt.note=p_note and receipt.started_at=p_started_at and receipt.finished_at=p_finished_at and receipt.active_seconds=p_active_seconds and receipt.body_mass_kg is not distinct from p_body_mass_kg and receipt.energy_reference_confirmed=p_energy_reference_confirmed and receipt.exercises=p_exercises then return to_jsonb(receipt); end if;
  raise exception 'Workout submission conflict' using errcode='40001';
 end if;
 if p_routine_id is not null and not exists(select 1 from public.workout_routine_versions where routine_id=p_routine_id and version=p_routine_version and user_id=uid) then raise exception 'Routine version unavailable' using errcode='42501'; end if;
 if p_plan_id is not null and not exists(select 1 from public.plan_versions where plan_id=p_plan_id and version=p_plan_version and user_id=uid and kind='workout') then raise exception 'Workout plan version unavailable' using errcode='42501'; end if;
 if exists(select 1 from public.activities where id=p_id) then raise exception 'Workout activity identity already in use' using errcode='40001'; end if;
 insert into public.activities(id,user_id,name,minutes,logged_at) values(p_id,uid,p_title,greatest(1,ceil(p_active_seconds::numeric/60)::integer),p_finished_at);
 insert into public.workout_sessions(id,user_id,routine_id,routine_version,plan_id,plan_version,title,note,started_at,finished_at,active_seconds,body_mass_kg,energy_reference_confirmed,exercises,summary,activity_id)
 values(p_id,uid,p_routine_id,p_routine_version,p_plan_id,p_plan_version,p_title,p_note,p_started_at,p_finished_at,p_active_seconds,p_body_mass_kg,p_energy_reference_confirmed,p_exercises,facts,p_id) returning * into receipt;
 return to_jsonb(receipt);
end $$;
create function public.finish_workout_session(p_id uuid,p_routine_id uuid,p_routine_version integer,p_plan_id uuid,p_plan_version integer,p_title text,p_note text,p_started_at timestamptz,p_finished_at timestamptz,p_active_seconds integer,p_body_mass_kg numeric,p_energy_reference_confirmed boolean,p_exercises jsonb,p_confirmed boolean)
returns jsonb language sql security invoker set search_path='' as $$ select private.finish_workout_session(p_id,p_routine_id,p_routine_version,p_plan_id,p_plan_version,p_title,p_note,p_started_at,p_finished_at,p_active_seconds,p_body_mass_kg,p_energy_reference_confirmed,p_exercises,p_confirmed) $$;

revoke all on function private.workout_energy_reference(jsonb),private.valid_workout_exercises(jsonb,boolean),private.workout_summary(jsonb,numeric,boolean) from public,anon,authenticated,service_role;
revoke all on function private.save_workout_routine(uuid,text,text,jsonb,integer),public.save_workout_routine(uuid,text,text,jsonb,integer),private.delete_workout_routine(uuid,integer),public.delete_workout_routine(uuid,integer),private.finish_workout_session(uuid,uuid,integer,uuid,integer,text,text,timestamptz,timestamptz,integer,numeric,boolean,jsonb,boolean),public.finish_workout_session(uuid,uuid,integer,uuid,integer,text,text,timestamptz,timestamptz,integer,numeric,boolean,jsonb,boolean) from public,anon,authenticated,service_role;
grant usage on schema private to authenticated;
grant execute on function private.save_workout_routine(uuid,text,text,jsonb,integer),public.save_workout_routine(uuid,text,text,jsonb,integer) to authenticated;
grant execute on function private.delete_workout_routine(uuid,integer),public.delete_workout_routine(uuid,integer),private.finish_workout_session(uuid,uuid,integer,uuid,integer,text,text,timestamptz,timestamptz,integer,numeric,boolean,jsonb,boolean),public.finish_workout_session(uuid,uuid,integer,uuid,integer,text,text,timestamptz,timestamptz,integer,numeric,boolean,jsonb,boolean) to authenticated;

commit;

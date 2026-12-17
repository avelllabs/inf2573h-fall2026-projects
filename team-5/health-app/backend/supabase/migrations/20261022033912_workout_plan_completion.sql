begin;

-- Optional source links on new sessions. Old clients and historical sessions keep their contract.
alter table public.workout_sessions
 add column plan_item_map jsonb,
 add column plan_local_date date,
 add column plan_progress_sync text check(plan_progress_sync in ('updated','source_changed','no_completed_items'));

create function private.finish_workout_session_with_progress(
 p_id uuid,p_routine_id uuid,p_routine_version integer,p_plan_id uuid,p_plan_version integer,
 p_title text,p_note text,p_started_at timestamptz,p_finished_at timestamptz,p_active_seconds integer,
 p_body_mass_kg numeric,p_energy_reference_confirmed boolean,p_exercises jsonb,p_confirmed boolean,
 p_plan_item_map jsonb,p_plan_local_date date)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 uid uuid:=auth.uid(); existing public.workout_sessions; current_plan public.plans; source_plan public.plan_versions;
 result jsonb; link record; move jsonb; item jsonb; v_item_index integer; done_count integer; set_count integer;
 sync_state text:='no_completed_items'; source_name text;
begin
 if uid is null or coalesce((nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'is_anonymous')::boolean,false) then
  raise exception 'Sign in required' using errcode='42501';
 end if;
 if p_plan_id is null or p_plan_version is null or p_plan_item_map is null or jsonb_typeof(p_plan_item_map)<>'object'
  or p_plan_local_date is null or p_plan_local_date not between date '1900-01-01' and date '2100-12-31'
  or not private.valid_workout_exercises(p_exercises,false) then raise exception 'Invalid workout plan links' using errcode='22023'; end if;
 if (select count(*) from jsonb_each(p_plan_item_map)) not between 1 and 30
  or (select count(*) from jsonb_each(p_plan_item_map))<>(select count(distinct value) from jsonb_each(p_plan_item_map)) then
  raise exception 'Invalid workout plan links' using errcode='22023';
 end if;
 -- Same plan lock as plan saves, before the workout lock. A stale source can save actual work but cannot mark a newer plan.
 perform pg_advisory_xact_lock(hashtextextended('form-plan:'||uid::text,0));
 perform pg_advisory_xact_lock(hashtextextended('form-workout:'||uid::text,0));
 select * into existing from public.workout_sessions where id=p_id;
 if found and (existing.user_id<>uid or existing.plan_item_map is distinct from p_plan_item_map or existing.plan_local_date is distinct from p_plan_local_date) then
  raise exception 'Workout submission conflict' using errcode='40001';
 end if;
 select * into source_plan from public.plan_versions where plan_id=p_plan_id and version=p_plan_version and user_id=uid and kind='workout';
 if not found then raise exception 'Workout plan version unavailable' using errcode='42501'; end if;
 if source_plan.structured_payload is null then raise exception 'Workout plan has no linked items' using errcode='22023'; end if;
 for link in select key,value from jsonb_each(p_plan_item_map) loop
  if jsonb_typeof(link.value)<>'number' or link.value::text !~ '^[0-9]{1,2}$' then raise exception 'Invalid workout item index' using errcode='22023'; end if;
  v_item_index:=(link.value::text)::integer;
  if v_item_index>=jsonb_array_length(source_plan.structured_payload->'items') then raise exception 'Invalid workout item index' using errcode='22023'; end if;
  item:=source_plan.structured_payload->'items'->v_item_index;
  -- Match the client's 160 UTF-16-unit name limit without splitting a supplementary character.
  -- PostgreSQL left(text,160) alone counts code points and disagrees at emoji boundaries.
  if (item->'exercise'->>'exercise_id') is null then
   select coalesce(string_agg(character,'' order by ordinal),'') into source_name from (
    select character,ordinal,sum(case when ascii(character)>65535 then 2 else 1 end) over(order by ordinal) units
    from regexp_split_to_table(item->>'label','') with ordinality as chars(character,ordinal)
   ) bounded where units<=160;
  end if;
  select value into move from jsonb_array_elements(p_exercises) where value->>'id'=link.key;
  if move is null or ((item->'exercise'->>'exercise_id') is not null and
    (move->>'exerciseId' is distinct from item->'exercise'->>'exercise_id' or move->>'catalogVersion' is distinct from item->'exercise'->>'catalog_version'))
   or ((item->'exercise'->>'exercise_id') is null and (move->>'exerciseId' is not null or move->>'name' is distinct from source_name)) then
   raise exception 'Workout movement does not match its source item' using errcode='22023';
  end if;
 end loop;
 -- The original validator and immutable receipt check remain authoritative for all session facts.
 result:=private.finish_workout_session(p_id,p_routine_id,p_routine_version,p_plan_id,p_plan_version,p_title,p_note,p_started_at,p_finished_at,p_active_seconds,p_body_mass_kg,p_energy_reference_confirmed,p_exercises,p_confirmed);
 if existing.id is not null then return result; end if;
 select * into current_plan from public.plans where id=p_plan_id and user_id=uid for update;
 if current_plan.version<>p_plan_version or current_plan.deleted_at is not null then sync_state:='source_changed';
 else
  for link in select key,value from jsonb_each(p_plan_item_map) loop
   select value into move from jsonb_array_elements(p_exercises) where value->>'id'=link.key;
   select count(*),count(*) filter(where (value->>'completed')::boolean) into set_count,done_count from jsonb_array_elements(move->'sets');
   if done_count=0 then continue; end if;
   v_item_index:=(link.value::text)::integer;
   insert into public.plan_progress(user_id,plan_id,plan_version,item_index,status,local_date)
    values(uid,p_plan_id,p_plan_version,v_item_index,case when done_count=set_count then 'done' else 'partial' end,p_plan_local_date)
    on conflict(user_id,plan_id,plan_version,item_index) do update set
      status=case when public.plan_progress.status='done' then 'done' else excluded.status end,
      local_date=case when public.plan_progress.status='done' then public.plan_progress.local_date else excluded.local_date end;
   sync_state:='updated';
  end loop;
 end if;
 update public.workout_sessions set plan_item_map=p_plan_item_map,plan_local_date=p_plan_local_date,plan_progress_sync=sync_state where id=p_id returning to_jsonb(workout_sessions.*) into result;
 return result;
end $$;

create function public.finish_workout_session_with_progress(
 p_id uuid,p_routine_id uuid,p_routine_version integer,p_plan_id uuid,p_plan_version integer,
 p_title text,p_note text,p_started_at timestamptz,p_finished_at timestamptz,p_active_seconds integer,
 p_body_mass_kg numeric,p_energy_reference_confirmed boolean,p_exercises jsonb,p_confirmed boolean,
 p_plan_item_map jsonb,p_plan_local_date date)
returns jsonb language sql security invoker set search_path='' as $$
 select private.finish_workout_session_with_progress(p_id,p_routine_id,p_routine_version,p_plan_id,p_plan_version,p_title,p_note,p_started_at,p_finished_at,p_active_seconds,p_body_mass_kg,p_energy_reference_confirmed,p_exercises,p_confirmed,p_plan_item_map,p_plan_local_date)
$$;
revoke all on function private.finish_workout_session_with_progress(uuid,uuid,integer,uuid,integer,text,text,timestamptz,timestamptz,integer,numeric,boolean,jsonb,boolean,jsonb,date),public.finish_workout_session_with_progress(uuid,uuid,integer,uuid,integer,text,text,timestamptz,timestamptz,integer,numeric,boolean,jsonb,boolean,jsonb,date) from public,anon,authenticated,service_role;
grant execute on function private.finish_workout_session_with_progress(uuid,uuid,integer,uuid,integer,text,text,timestamptz,timestamptz,integer,numeric,boolean,jsonb,boolean,jsonb,date),public.finish_workout_session_with_progress(uuid,uuid,integer,uuid,integer,text,text,timestamptz,timestamptz,integer,numeric,boolean,jsonb,boolean,jsonb,date) to authenticated;
commit;

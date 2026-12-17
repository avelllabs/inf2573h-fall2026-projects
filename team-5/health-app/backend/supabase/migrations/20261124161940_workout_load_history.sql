begin;

-- Prescription capabilities are separate from immutable catalog equipment requirements.
create function private.workout_load_equipment(p_id text,p_version text,p_equipment jsonb)
returns jsonb language sql immutable security invoker set search_path='' as $$
 select (case when p_equipment ? 'barbell' then p_equipment-'weight_plates' else p_equipment end)
  || case when p_id='reverse_lunge' and p_version='2026-10-09.1' then '["dumbbells"]'::jsonb else '[]'::jsonb end
$$;
revoke all on function private.workout_load_equipment(text,text,jsonb) from public,anon,authenticated,service_role;

-- Optional metadata only: never reinterpret or rewrite historical JSON snapshots.
create function private.valid_workout_load(p_load jsonb,p_weight jsonb,p_version text,p_equipment jsonb)
returns boolean language plpgsql stable security invoker set search_path='' as $$
declare equipment jsonb; basis text; source text; n numeric;
begin
 if p_load is null or p_load='null'::jsonb then return true; end if;
 if jsonb_typeof(p_load) is distinct from 'object' then return false; end if;
 if (select count(*) from jsonb_object_keys(p_load))<>6 or not(p_load ?& array['basis','source','equipmentId','equipmentInstance','historySessionId','guidance']) then return false; end if;
 basis:=p_load->>'basis'; source:=p_load->>'source';
 if jsonb_typeof(p_load->'basis') is distinct from 'string' or basis not in ('per_dumbbell','total_external','machine_stack')
  or jsonb_typeof(p_load->'source') is distinct from 'string' or source not in ('user','completed_history','coach_estimate','minimum_setting','clarification') then return false; end if;
 if jsonb_typeof(p_load->'equipmentId') is distinct from 'string' or not coalesce(p_equipment ? (p_load->>'equipmentId'),false) then return false; end if;
 select e into equipment from public.exercise_catalog_releases r cross join lateral jsonb_array_elements(r.metadata->'equipment') e
  where r.version=p_version and e->>'id'=p_load->>'equipmentId';
 if equipment is null or equipment->>'category' not in ('free_weight','cable','machine') then return false; end if;
 if basis='per_dumbbell' and equipment->>'id'<>'dumbbells' then return false; end if;
 if (basis='machine_stack') is distinct from (equipment->>'category' in ('cable','machine')) then return false; end if;
 if p_load->'equipmentInstance'<>'null'::jsonb and (jsonb_typeof(p_load->'equipmentInstance') is distinct from 'string' or length(btrim(p_load->>'equipmentInstance'))<1 or length(p_load->>'equipmentInstance')>120) then return false; end if;
 if jsonb_typeof(p_load->'guidance') is distinct from 'string' or length(btrim(p_load->>'guidance'))<1 or length(p_load->>'guidance')>600 then return false; end if;
 if source='completed_history' then
  if jsonb_typeof(p_load->'historySessionId') is distinct from 'string' or (p_load->>'historySessionId')!~*'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return false; end if;
 elsif p_load->'historySessionId'<>'null'::jsonb then return false; end if;
 if source in ('minimum_setting','clarification') then return p_weight='null'::jsonb; end if;
 if jsonb_typeof(p_weight) is distinct from 'number' then return false; end if;
 n:=(p_weight#>>'{}')::numeric;
 return n between 0 and 500 and round(n,2)=n;
end $$;
revoke all on function private.valid_workout_load(jsonb,jsonb,text,jsonb) from public,anon,authenticated,service_role;

alter function private.valid_exercise_prescription(jsonb) rename to valid_exercise_prescription_before_load;
create function private.valid_exercise_prescription(p_value jsonb)
returns boolean language plpgsql stable security invoker set search_path='' as $$
declare equipment jsonb;
begin
 if not private.valid_exercise_prescription_before_load(p_value-'load') then return false; end if;
 select entry->'equipmentIds' into equipment from public.exercise_catalog_entries
  where id=p_value->>'exercise_id' and catalog_version=p_value->>'catalog_version';
 return private.valid_workout_load(p_value->'load',p_value->'load_kg',p_value->>'catalog_version',
  private.workout_load_equipment(p_value->>'exercise_id',p_value->>'catalog_version',equipment));
end $$;
revoke all on function private.valid_exercise_prescription(jsonb) from public,anon,authenticated,service_role;

alter function private.valid_workout_exercises(jsonb,boolean) rename to valid_workout_exercises_before_load;
create function private.valid_workout_exercises(p_value jsonb,p_routine boolean)
returns boolean language plpgsql stable security invoker set search_path='' as $$
declare stripped jsonb; e jsonb; s jsonb; equipment jsonb;
begin
 if p_value is null or jsonb_typeof(p_value) is distinct from 'array' or length(p_value::text)>160000 then return false; end if;
 -- Preserve the existing complete structural/bounds validator after removing only the optional field.
 for e in select value from jsonb_array_elements(p_value) loop
  if jsonb_typeof(e) is distinct from 'object' or jsonb_typeof(e->'sets') is distinct from 'array' then return false; end if;
  for s in select value from jsonb_array_elements(e->'sets') loop
   if jsonb_typeof(s) is distinct from 'object' then return false; end if;
  end loop;
 end loop;
 select coalesce(jsonb_agg(jsonb_set(movement.value,'{sets}',(select coalesce(jsonb_agg(set_row.value-'load'),'[]'::jsonb) from jsonb_array_elements(movement.value->'sets') set_row))),'[]'::jsonb)
  into stripped from jsonb_array_elements(p_value) movement;
 if not private.valid_workout_exercises_before_load(stripped,p_routine) then return false; end if;
 for e in select value from jsonb_array_elements(p_value) loop
  select entry->'equipmentIds' into equipment from public.exercise_catalog_entries
   where id=e->>'exerciseId' and catalog_version=e->>'catalogVersion';
  for s in select value from jsonb_array_elements(e->'sets') loop
   if not private.valid_workout_load(s->'load',s->'weightKg',e->>'catalogVersion',
    private.workout_load_equipment(e->>'exerciseId',e->>'catalogVersion',equipment)) then return false; end if;
  end loop;
 end loop;
 return true;
end $$;
revoke all on function private.valid_workout_exercises(jsonb,boolean) from public,anon,authenticated,service_role;

-- Session facts are immutable; insertion is the only client history mutation. Existing SELECT RLS
-- and (user_id,finished_at desc) index support the bounded user-token query without new grants.
-- Take context BEFORE plan/workout locks to match Coach acceptance and avoid lock inversions.
do $patch$
declare definition text; needle text; signature text;
begin
 foreach signature in array array[
  'private.finish_workout_session(uuid,uuid,integer,uuid,integer,text,text,timestamptz,timestamptz,integer,numeric,boolean,jsonb,boolean)',
  'private.finish_workout_session_with_progress(uuid,uuid,integer,uuid,integer,text,text,timestamptz,timestamptz,integer,numeric,boolean,jsonb,boolean,jsonb,date)'
 ] loop
  definition:=pg_get_functiondef(signature::regprocedure);
  needle:=case when signature like '%with_progress%' then 'perform pg_advisory_xact_lock(hashtextextended(''form-plan:''||uid::text,0));'
    else 'perform pg_advisory_xact_lock(hashtextextended(''form-workout:''||uid::text,0));' end;
  if position(needle in definition)=0 then raise exception 'Workout context lock anchor unavailable'; end if;
  execute replace(definition,needle,'perform pg_advisory_xact_lock(hashtextextended(''form-coach-context:''||uid::text,0));'||chr(10)||' '||needle);
 end loop;
end $patch$;
create trigger workout_history_coach_context after insert on public.workout_sessions
 for each row execute function private.invalidate_coach_context();

commit;

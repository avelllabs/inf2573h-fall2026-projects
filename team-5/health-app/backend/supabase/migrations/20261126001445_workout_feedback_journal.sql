begin;

-- Optional session feedback never backfills legacy facts or becomes a routine target.
alter function private.valid_workout_exercises(jsonb,boolean) rename to valid_workout_exercises_before_feedback;
create function private.valid_workout_exercises(p_value jsonb,p_routine boolean)
returns boolean language plpgsql stable security invoker set search_path='' as $$
declare e jsonb; s jsonb; stripped jsonb;
begin
 if p_value is null or jsonb_typeof(p_value) is distinct from 'array' or length(p_value::text)>160000 then return false; end if;
 for e in select value from jsonb_array_elements(p_value) loop
  if jsonb_typeof(e) is distinct from 'object' or jsonb_typeof(e->'sets') is distinct from 'array' then return false; end if;
  for s in select value from jsonb_array_elements(e->'sets') loop
   if jsonb_typeof(s) is distinct from 'object' then return false; end if;
   if s ? 'feedback' and s->'feedback'<>'null'::jsonb then
    if p_routine or jsonb_typeof(s->'feedback') is distinct from 'string' or s->>'feedback' not in ('too_light','about_right','too_heavy','pain') then return false; end if;
   end if;
  end loop;
 end loop;
 select coalesce(jsonb_agg(jsonb_set(movement.value,'{sets}',(select coalesce(jsonb_agg(set_row.value-'feedback'),'[]'::jsonb) from jsonb_array_elements(movement.value->'sets') set_row))),'[]'::jsonb)
  into stripped from jsonb_array_elements(p_value) movement;
 return private.valid_workout_exercises_before_feedback(stripped,p_routine);
end $$;
revoke all on function private.valid_workout_exercises(jsonb,boolean),private.valid_workout_exercises_before_feedback(jsonb,boolean) from public,anon,authenticated,service_role;

-- This immutable owner journal can record a stopped first set before any session is saved.
-- It asserts a self-report, never completed work, a measured load, or a clinical diagnosis.
create table public.workout_feedback (
 event_id uuid primary key,
 user_id uuid not null references auth.users(id) on delete cascade,
 session_id uuid not null,
 exercise_row_id text not null check(exercise_row_id ~ '^[A-Za-z0-9_-]{1,80}$'),
 set_id text not null check(set_id ~ '^[A-Za-z0-9_-]{1,80}$'),
 exercise_id text check(exercise_id ~ '^[a-z0-9_]{1,100}$'),
 catalog_version text check(length(btrim(catalog_version)) between 1 and 40),
 feedback text not null check(feedback in ('too_light','about_right','too_heavy','pain')),
 created_at timestamptz not null default clock_timestamp(),
 check((exercise_id is null)=(catalog_version is null)),
 foreign key(catalog_version,exercise_id) references public.exercise_catalog_entries(catalog_version,id)
);
create index workout_feedback_owner_created on public.workout_feedback(user_id,created_at desc,event_id);
alter table public.workout_feedback enable row level security;
revoke all on public.workout_feedback from public,anon,authenticated,service_role;
grant select on public.workout_feedback to authenticated;
create policy workout_feedback_owned on public.workout_feedback for select to authenticated
 using(user_id=(select auth.uid()) and not coalesce((nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'is_anonymous')::boolean,false));

create function private.workout_feedback_receipt(p_row public.workout_feedback)
returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('eventId',p_row.event_id,'userId',p_row.user_id,'sessionId',p_row.session_id,
  'exerciseRowId',p_row.exercise_row_id,'setId',p_row.set_id,'exerciseId',p_row.exercise_id,
  'catalogVersion',p_row.catalog_version,'feedback',p_row.feedback,'createdAt',p_row.created_at)
$$;
revoke all on function private.workout_feedback_receipt(public.workout_feedback) from public,anon,authenticated,service_role;

create function private.record_workout_feedback(p_event_id uuid,p_session_id uuid,p_exercise_row_id text,p_set_id text,p_exercise_id text,p_catalog_version text,p_feedback text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); receipt public.workout_feedback; session_owner uuid; current_day timestamptz;
begin
 if uid is null or coalesce((nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'is_anonymous')::boolean,false) then raise exception 'Sign in required' using errcode='42501'; end if;
 if p_event_id is null or p_session_id is null or p_exercise_row_id is null or p_exercise_row_id!~'^[A-Za-z0-9_-]{1,80}$'
  or p_set_id is null or p_set_id!~'^[A-Za-z0-9_-]{1,80}$' or p_feedback is null or p_feedback not in ('too_light','about_right','too_heavy','pain')
  or (p_exercise_id is null)<>(p_catalog_version is null)
  or (p_exercise_id is not null and (p_exercise_id!~'^[a-z0-9_]{1,100}$' or length(btrim(p_catalog_version)) not between 1 and 40)) then
  raise exception 'Invalid workout feedback' using errcode='22023';
 end if;
 -- Serialize with Coach before any feedback insertion; exact retries make no new context revision.
 perform pg_advisory_xact_lock(hashtextextended('form-coach-context:'||uid::text,0));
 select * into receipt from public.workout_feedback where event_id=p_event_id;
 if found then
  if receipt.user_id=uid and receipt.session_id=p_session_id and receipt.exercise_row_id=p_exercise_row_id and receipt.set_id=p_set_id
   and receipt.exercise_id is not distinct from p_exercise_id and receipt.catalog_version is not distinct from p_catalog_version and receipt.feedback=p_feedback then
   return private.workout_feedback_receipt(receipt);
  end if;
  raise exception 'Feedback submission conflict' using errcode='40001';
 end if;
 if p_exercise_id is not null and not exists(select 1 from public.exercise_catalog_entries where id=p_exercise_id and catalog_version=p_catalog_version) then
  raise exception 'Exercise reference unavailable' using errcode='22023';
 end if;
 -- An offline report may arrive after its unfinished row was removed or replaced and the session
 -- saved. Keep the original report; IDs here never certify a completed set or its later weight.
 select user_id into session_owner from public.workout_sessions where id=p_session_id;
 if found then
  if session_owner<>uid then raise exception 'Workout session unavailable' using errcode='42501'; end if;
 end if;
 current_day:=date_trunc('day',clock_timestamp() at time zone 'UTC') at time zone 'UTC';
 if (select count(*) from public.workout_feedback where user_id=uid and created_at>=current_day)>=2000 then
  raise exception 'Daily feedback limit reached' using errcode='22023';
 end if;
 insert into public.workout_feedback(event_id,user_id,session_id,exercise_row_id,set_id,exercise_id,catalog_version,feedback)
 values(p_event_id,uid,p_session_id,p_exercise_row_id,p_set_id,p_exercise_id,p_catalog_version,p_feedback)
 on conflict(event_id) do nothing returning * into receipt;
 if not found then raise exception 'Feedback submission conflict' using errcode='40001'; end if;
 return private.workout_feedback_receipt(receipt);
end $$;
create function public.record_workout_feedback(p_event_id uuid,p_session_id uuid,p_exercise_row_id text,p_set_id text,p_exercise_id text,p_catalog_version text,p_feedback text)
returns jsonb language sql security invoker set search_path='' as $$
 select private.record_workout_feedback(p_event_id,p_session_id,p_exercise_row_id,p_set_id,p_exercise_id,p_catalog_version,p_feedback)
$$;
revoke all on function private.record_workout_feedback(uuid,uuid,text,text,text,text,text),public.record_workout_feedback(uuid,uuid,text,text,text,text,text) from public,anon,authenticated,service_role;
grant execute on function private.record_workout_feedback(uuid,uuid,text,text,text,text,text),public.record_workout_feedback(uuid,uuid,text,text,text,text,text) to authenticated;
create trigger workout_feedback_coach_context after insert on public.workout_feedback
 for each row execute function private.invalidate_coach_context();

commit;

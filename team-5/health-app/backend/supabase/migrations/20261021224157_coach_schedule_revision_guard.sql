begin;

-- Legacy releases kept date overrides outside the plan snapshot. Read those exact
-- owner/version/item dates for review without rewriting any historical records.
create function private.effective_plan_structure(p_id uuid,p_version integer,p_structure jsonb)
returns jsonb language sql stable security invoker set search_path='' as $$
 select case when p_structure is null then null else jsonb_set(p_structure,'{items}',
  coalesce((select jsonb_agg(case when s.local_date is null then i.item
    else jsonb_set(i.item,'{day}',to_jsonb(s.local_date::text)) end order by i.ordinal)
   from jsonb_array_elements(p_structure->'items') with ordinality i(item,ordinal)
   left join public.plan_item_schedule s on s.plan_id=p_id and s.plan_version=p_version
    and s.item_index=i.ordinal-1 and s.user_id=auth.uid()),'[]'::jsonb)) end
$$;
revoke all on function private.effective_plan_structure(uuid,integer,jsonb) from public,anon,authenticated,service_role;

-- Calendar edits now participate in the same revision and lock as manual/AI plan
-- edits. A draft generated before a date edit can no longer overwrite that edit.
create or replace function private.save_plan_schedule(p_id uuid,p_expected_version integer,p_dates jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare
 v_user uuid:=auth.uid(); v_plan public.plans%rowtype; v_before public.plan_versions%rowtype;
 v_structure jsonb; v_items jsonb:='[]'::jsonb; v_date jsonb; v_local date; v_index integer:=0;
begin
 if v_user is null then raise exception 'Sign in required' using errcode='42501'; end if;
 if p_id is null or p_expected_version is null or p_expected_version not between 1 and 2147483646
    or p_dates is null or jsonb_typeof(p_dates)<>'array' then raise exception 'Invalid schedule' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended('form-plan:'||v_user::text,0));
 select * into v_plan from public.plans where id=p_id and user_id=v_user and deleted_at is null for update;
 if not found or v_plan.version not in (p_expected_version,p_expected_version+1) then
  raise exception 'Plan version conflict; reload before scheduling' using errcode='40001';
 end if;
 select * into v_before from public.plan_versions where plan_id=p_id and user_id=v_user and version=p_expected_version;
 if not found or v_before.structured_payload is null then raise exception 'Invalid schedule' using errcode='22023'; end if;
 if jsonb_array_length(p_dates)<>jsonb_array_length(v_before.structured_payload->'items') then
  raise exception 'Schedule every item' using errcode='22023';
 end if;
 for v_date in select value from jsonb_array_elements(p_dates) loop
  if jsonb_typeof(v_date)<>'string' or length(v_date #>> '{}')<>10 or (v_date #>> '{}') !~ '^\d{4}-\d{2}-\d{2}$' then
   raise exception 'Invalid date' using errcode='22023';
  end if;
  begin v_local:=(v_date #>> '{}')::date;
  exception when datetime_field_overflow or invalid_datetime_format then raise exception 'Invalid date' using errcode='22023'; end;
  if v_local not between date '1900-01-01' and date '2100-12-31' then raise exception 'Invalid date' using errcode='22023'; end if;
  v_items:=v_items||jsonb_build_array(jsonb_set(v_before.structured_payload->'items'->v_index,'{day}',to_jsonb(v_local::text)));
  v_index:=v_index+1;
 end loop;
 v_structure:=jsonb_set(v_before.structured_payload,'{items}',v_items);
 if v_plan.version=p_expected_version then
  -- A no-op on an already canonical snapshot needs no new revision. Legacy
  -- overrides that differ still need a revision to retire their current effect.
  if v_plan.structured_payload=v_structure and private.effective_plan_structure(p_id,v_plan.version,v_plan.structured_payload)=v_structure then return; end if;
  update public.plans set structured_payload=v_structure where id=p_id and user_id=v_user and version=p_expected_version;
 elsif v_plan.title is distinct from v_before.title or v_plan.kind is distinct from v_before.kind
    or v_plan.instructions is distinct from v_before.instructions or v_plan.structured_payload is distinct from v_structure then
  raise exception 'Plan version conflict; reload before scheduling' using errcode='40001';
 end if;
 -- Exact response-loss retries return here without creating another revision.
 -- Historical schedule/progress rows remain attached to their original version.
end $$;

-- Keep existing confirmation semantics and privileges; only the trusted before
-- comparison becomes aware of pre-migration calendar overrides. Fail closed if
-- the deployed function is no longer the reviewed definition.
do $patch$
declare definition text; needle text;
begin
 definition:=pg_get_functiondef('public.accept_coach_proposal(uuid)'::regprocedure);
 needle:='coalesce(v_plan.structured_payload,''null''::jsonb)';
 if position(needle in definition)=0 then raise exception 'Coach schedule comparison anchor unavailable'; end if;
 definition:=replace(definition,needle,'coalesce(private.effective_plan_structure(v_plan.id,v_plan.version,v_plan.structured_payload),''null''::jsonb)');
 execute definition;
end $patch$;
commit;

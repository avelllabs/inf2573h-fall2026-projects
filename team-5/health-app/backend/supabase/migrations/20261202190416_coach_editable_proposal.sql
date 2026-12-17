begin;

alter table public.coach_turns add column current_draft jsonb;

-- No new table writes are exposed. Identity fields are copied from the owned proposal.
-- Definer access is limited to the existing private validator; this helper reads/writes no tables.
-- Only the service reservation and authenticated owner-checked acceptance wrapper may call it.
create function private.rebuild_coach_edits(p_source jsonb,p_edits jsonb) returns jsonb
language plpgsql immutable security definer set search_path='' as $$
declare original jsonb; edited jsonb; result jsonb:='[]'::jsonb;
begin
 if jsonb_typeof(p_edits) is distinct from 'array' or jsonb_array_length(p_edits)<>jsonb_array_length(p_source)
    or jsonb_array_length(p_edits) not between 1 and 4 or length(p_edits::text)>100000 then
  raise exception 'Invalid edited changes' using errcode='22023';
 end if;
 for original in select value from jsonb_array_elements(p_source) loop
  select value into edited from jsonb_array_elements(p_edits) where value->>'plan_id'=original->>'plan_id';
  if edited is null or (select count(*) from jsonb_array_elements(p_edits) where value->>'plan_id'=original->>'plan_id')<>1
    or (edited-array['plan_id','title','instructions','structured_payload'])<>'{}'::jsonb
    or not (edited ?& array['plan_id','title','instructions','structured_payload']) then
   raise exception 'Invalid edited identity' using errcode='22023';
  end if;
  if original->>'kind'='meal' and edited is distinct from jsonb_build_object('plan_id',original->'plan_id','title',original->'title','instructions',original->'instructions','structured_payload',original->'structured_payload') then
   raise exception 'Meal changes are read only in this editor' using errcode='22023';
  end if;
  result:=result||jsonb_build_array(original||edited);
 end loop;
 if not private.valid_coach_changes(result) then raise exception 'Invalid edited structure' using errcode='22023'; end if;
 return result;
end $$;
revoke all on function private.rebuild_coach_edits(jsonb,jsonb) from public,anon,authenticated;
grant execute on function private.rebuild_coach_edits(jsonb,jsonb) to service_role;

create function private.accept_edited_coach_proposal(p_id uuid,p_source_changes jsonb,p_changes jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare owner_id uuid:=auth.uid(); source public.coach_proposals%rowtype; rebuilt jsonb;
begin
 if owner_id is null or coalesce((nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'is_anonymous')::boolean,false) then raise exception 'Sign in required' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended('form-coach-context:'||owner_id::text,0));
 perform pg_advisory_xact_lock(hashtextextended('form-plan:'||owner_id::text,0));
 select * into source from public.coach_proposals where id=p_id and user_id=owner_id for update;
 if not found then raise exception 'Proposal unavailable' using errcode='42501'; end if;
 rebuilt:=private.rebuild_coach_edits(source.changes,p_changes);
 if source.status='accepted' then
  if rebuilt is distinct from source.changes then raise exception 'Saved receipt has different changes' using errcode='40001'; end if;
  return to_jsonb(source);
 end if;
 if source.status<>'pending' or source.changes is distinct from p_source_changes then raise exception 'Draft changed; review again' using errcode='40001'; end if;
 update public.coach_proposals set changes=rebuilt where id=p_id and user_id=owner_id;
 -- All original ownership, snapshot, schedule, context and plan-version guards still run.
 perform public.accept_coach_proposal(p_id);
 select * into source from public.coach_proposals where id=p_id and user_id=owner_id;
 return to_jsonb(source);
end $$;
create function public.accept_edited_coach_proposal(p_id uuid,p_source_changes jsonb,p_changes jsonb) returns jsonb
language sql security invoker set search_path='' as $$ select private.accept_edited_coach_proposal(p_id,p_source_changes,p_changes) $$;
revoke all on function private.accept_edited_coach_proposal(uuid,jsonb,jsonb),public.accept_edited_coach_proposal(uuid,jsonb,jsonb) from public,anon,authenticated;
grant execute on function private.accept_edited_coach_proposal(uuid,jsonb,jsonb),public.accept_edited_coach_proposal(uuid,jsonb,jsonb) to authenticated;

-- Service-only wrapper binds all inference inputs to a stable request ID, including on replay.
create function public.reserve_coach_turn_v2(p_id uuid,p_user_id uuid,p_message text,p_focus_plan_id uuid default null,p_current_draft jsonb default null) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare receipt jsonb; source public.coach_proposals%rowtype; stored jsonb;
begin
 perform pg_advisory_xact_lock(hashtextextended('form-coach-context:'||p_user_id::text,0));
 receipt:=public.reserve_coach_turn(p_id,p_user_id,p_message,p_focus_plan_id);
 if not (receipt->>'created')::boolean then
  select current_draft into stored from public.coach_turns where id=p_id and user_id=p_user_id;
  if stored is distinct from p_current_draft then raise exception 'COACH_REQUEST_CONFLICT' using errcode='P0001'; end if;
  return receipt;
 end if;
 if p_current_draft is not null then
  if jsonb_typeof(p_current_draft)<>'object' or (p_current_draft-array['proposal_id','changes'])<>'{}'::jsonb or not(p_current_draft ?& array['proposal_id','changes']) then raise exception 'Invalid current draft' using errcode='22023'; end if;
  select * into source from public.coach_proposals where id=(p_current_draft->>'proposal_id')::uuid and user_id=p_user_id;
  if not found or source.status='accepted' then raise exception 'Owned draft unavailable' using errcode='42501'; end if;
  perform private.rebuild_coach_edits(source.changes,p_current_draft->'changes');
  update public.coach_turns set current_draft=p_current_draft where id=p_id and user_id=p_user_id;
 end if;
 return receipt;
end $$;
revoke all on function public.reserve_coach_turn_v2(uuid,uuid,text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.reserve_coach_turn_v2(uuid,uuid,text,uuid,jsonb) to service_role;

commit;

begin;

-- A monotonic revision, not a health-data copy. Every new reserved message and
-- relevant profile change invalidates earlier review context, even if inference
-- fails or a profile value is later reverted. Exact request replays do not insert.
create table private.coach_context_revisions (
 user_id uuid primary key references auth.users(id) on delete cascade,
 revision bigint not null check(revision>0)
);
alter table private.coach_context_revisions enable row level security;
revoke all on private.coach_context_revisions from public,anon,authenticated,service_role;
alter table public.coach_turns add column context_revision bigint check(context_revision>=0);

-- Old pending drafts have no provable context receipt. Accepted history stays
-- unchanged; pre-migration in-flight work fails the completion check below.
update public.coach_proposals set status='rejected',decided_at=now() where status='pending';

create function private.stamp_coach_context() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 perform pg_advisory_xact_lock(hashtextextended('form-coach-context:'||new.user_id::text,0));
 insert into private.coach_context_revisions(user_id,revision) values(new.user_id,1)
 on conflict(user_id) do update set revision=coach_context_revisions.revision+1
 returning revision into new.context_revision;
 -- Keep the earlier pending payload available for adjustment context. Its
 -- revision already prevents confirmation, including after failure or expiry.
 return new;
end $$;
revoke all on function private.stamp_coach_context() from public,anon,authenticated,service_role;
create trigger coach_context_stamp before insert on public.coach_turns
 for each row execute function private.stamp_coach_context();

create function private.invalidate_coach_context() returns trigger
language plpgsql security definer set search_path='' as $$
declare v_user uuid;
begin
 -- Display name / completion marker / bookkeeping do not change recommendations.
 -- AFTER triggers see the actual INSERT or UPDATE of an upsert, avoiding a false
 -- revision from its attempted INSERT when the resulting UPDATE is a no-op.
 if TG_OP='UPDATE' and (to_jsonb(new)-array['assistant_name','onboarding_completed_at','updated_at'])
    is not distinct from (to_jsonb(old)-array['assistant_name','onboarding_completed_at','updated_at']) then return new; end if;
 v_user:=case when TG_OP='DELETE' then old.user_id else new.user_id end;
 -- Account deletion already cascades all coach records; do not recreate its key.
 if not exists(select 1 from auth.users where id=v_user) then return old; end if;
 perform pg_advisory_xact_lock(hashtextextended('form-coach-context:'||v_user::text,0));
 insert into private.coach_context_revisions(user_id,revision) values(v_user,1)
 on conflict(user_id) do update set revision=coach_context_revisions.revision+1;
 update public.coach_proposals set status='rejected',decided_at=now() where user_id=v_user and status='pending';
 if TG_OP='DELETE' then return old; end if;
 return new;
end $$;
revoke all on function private.invalidate_coach_context() from public,anon,authenticated,service_role;
create trigger profile_coach_context after insert or update or delete on public.wellness_profiles
 for each row execute function private.invalidate_coach_context();
create trigger nutrition_target_coach_context after insert or update or delete on public.nutrition_targets
 for each row execute function private.invalidate_coach_context();

-- Keep signatures, ownership, grants and the existing version/schedule checks.
-- Every coach RPC takes the context lock BEFORE its previous owner/global lock.
-- Profile triggers never lock plans or turn rows. Thus a profile update may wait
-- for an acceptance, but acceptance never waits for the profile row it holds.
do $patch$
declare definition text; needle text; replacement text;
begin
 definition:=pg_get_functiondef('public.reserve_coach_turn(uuid,uuid,text,uuid)'::regprocedure);
 needle:='perform pg_advisory_xact_lock(hashtextextended(''form-coach-global'',0));';
 if position(needle in definition)=0 then raise exception 'Coach reserve lock anchor unavailable'; end if;
 replacement:='perform pg_advisory_xact_lock(hashtextextended(''form-coach-context:''||p_user_id::text,0));'||chr(10)||' '||needle;
 execute replace(definition,needle,replacement);

 definition:=pg_get_functiondef('public.complete_coach_turn(uuid,uuid,text,jsonb,uuid)'::regprocedure);
 needle:='perform pg_advisory_xact_lock(hashtextextended(''form-coach:'' || p_user_id::text,0));';
 if position(needle in definition)=0 then raise exception 'Coach complete lock anchor unavailable'; end if;
 definition:=replace(definition,needle,'perform pg_advisory_xact_lock(hashtextextended(''form-coach-context:''||p_user_id::text,0));'||chr(10)||' '||needle);
 needle:='if v_turn.status<>''processing'' then raise exception ''COACH_TURN_NOT_PROCESSING'' using errcode=''P0001''; end if;';
 if position(needle in definition)=0 then raise exception 'Coach complete status anchor unavailable'; end if;
 definition:=replace(definition,needle,needle||chr(10)||$guard$
 if v_turn.context_revision is distinct from coalesce((select revision from private.coach_context_revisions where user_id=p_user_id),0) then
  raise exception 'COACH_CONTEXT_CHANGED' using errcode='P0001';
 end if;
$guard$);
 needle:='  update public.coach_proposals set status=''rejected'',decided_at=now() where user_id=p_user_id and status=''pending'';';
 if position(needle in definition)=0 then raise exception 'Coach supersession anchor unavailable'; end if;
 definition:=replace(definition,needle,'');
 needle:=' if p_proposal is not null and p_proposal<>''null''::jsonb then';
 if position(needle in definition)=0 then raise exception 'Coach proposal branch anchor unavailable'; end if;
 -- A successful later reply always makes the old draft stale, even a safety
 -- question/refusal with no replacement. Invalid completion rolls this back.
 definition:=replace(definition,needle,' update public.coach_proposals set status=''rejected'',decided_at=now() where user_id=p_user_id and status=''pending'';'||chr(10)||needle);
 execute definition;

 definition:=pg_get_functiondef('public.accept_coach_proposal(uuid)'::regprocedure);
 needle:='perform pg_advisory_xact_lock(hashtextextended(''form-plan:'' || v_user::text,0));';
 if position(needle in definition)=0 then raise exception 'Coach accept lock anchor unavailable'; end if;
 definition:=replace(definition,needle,'perform pg_advisory_xact_lock(hashtextextended(''form-coach-context:''||v_user::text,0));'||chr(10)||' '||needle);
 needle:='if v_proposal.status=''accepted'' then return v_proposal.results; end if;';
 if position(needle in definition)=0 then raise exception 'Coach accepted replay anchor unavailable'; end if;
 definition:=replace(definition,needle,needle||chr(10)||$guard$
 if (select context_revision from public.coach_turns where id=v_proposal.turn_id and user_id=v_user)
    is distinct from coalesce((select revision from private.coach_context_revisions where user_id=v_user),0) then
  raise exception 'Your personal context changed; ask for a fresh draft before confirming' using errcode='40001';
 end if;
 if exists(select 1 from public.coach_turns where user_id=v_user and status='processing'
    and created_at>clock_timestamp()-interval '90 seconds') then
  raise exception 'A later message is being reviewed; wait for the reply and refresh this draft' using errcode='40001';
 end if;
$guard$);
 execute definition;
end $patch$;
commit;

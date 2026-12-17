begin;

create table public.coach_sessions (
 id uuid primary key,
 user_id uuid not null references auth.users(id) on delete cascade,
 title text not null check(length(btrim(title)) between 1 and 120),
 is_legacy boolean not null default false,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 deleted_at timestamptz,
 unique(id,user_id)
);
create index coach_sessions_owner_updated on public.coach_sessions(user_id,updated_at desc) where deleted_at is null;
create unique index coach_sessions_active_legacy on public.coach_sessions(user_id) where is_legacy and deleted_at is null;
alter table public.coach_sessions enable row level security;
create policy coach_sessions_select on public.coach_sessions for select to authenticated
 using(user_id=(select auth.uid()) and deleted_at is null);
revoke all on public.coach_sessions from public,anon,authenticated;
grant select on public.coach_sessions to authenticated;
grant select,insert,update on public.coach_sessions to service_role;

alter table public.coach_turns add column session_id uuid;
alter table public.coach_turns add column deleted_at timestamptz;
alter table public.coach_proposals add column session_id uuid;
alter table public.coach_turns add constraint coach_turn_session_owner
 foreign key(session_id,user_id) references public.coach_sessions(id,user_id);
alter table public.coach_proposals add constraint coach_proposal_session_owner
 foreign key(session_id,user_id) references public.coach_sessions(id,user_id);
create index coach_turns_session_created on public.coach_turns(user_id,session_id,created_at desc) where deleted_at is null;
create index coach_proposals_session_created on public.coach_proposals(user_id,session_id,created_at desc);

-- Preserve every existing conversation and proposal; no user content is discarded on migration.
insert into public.coach_sessions(id,user_id,title,is_legacy,created_at,updated_at)
 select gen_random_uuid(),user_id,'Earlier conversation',true,min(created_at),max(created_at)
 from public.coach_turns group by user_id;
update public.coach_turns t set session_id=s.id from public.coach_sessions s where s.user_id=t.user_id and s.is_legacy;
update public.coach_proposals p set session_id=t.session_id from public.coach_turns t where t.id=p.turn_id and t.user_id=p.user_id;
alter policy coach_turns_select on public.coach_turns using(user_id=(select auth.uid()) and deleted_at is null);

-- Also covers old Edge workers during the additive migration/function rollout window.
-- The transaction-local selection is set only by the service reservation below.
create function private.assign_coach_turn_session() returns trigger
language plpgsql security invoker set search_path='' as $$
declare selected uuid;
begin
 if new.session_id is not null then return new; end if;
 perform pg_advisory_xact_lock(hashtextextended('form-coach-context:'||new.user_id::text,0));
 selected:=nullif(current_setting('forme.coach_session_id',true),'')::uuid;
 if selected is not null then
  if not exists(select 1 from public.coach_sessions where id=selected and user_id=new.user_id and deleted_at is null) then
   raise exception 'COACH_SESSION_DELETED' using errcode='P0001';
  end if;
 else
  select id into selected from public.coach_sessions where user_id=new.user_id and is_legacy and deleted_at is null;
  if selected is null then
   insert into public.coach_sessions(id,user_id,title,is_legacy,created_at,updated_at)
    values(gen_random_uuid(),new.user_id,'Earlier conversation',true,new.created_at,new.created_at) returning id into selected;
  end if;
 end if;
 new.session_id:=selected;
 update public.coach_sessions set updated_at=greatest(updated_at,new.created_at) where id=selected and user_id=new.user_id;
 return new;
end $$;
revoke all on function private.assign_coach_turn_session() from public,anon,authenticated,service_role;
create trigger coach_turn_session before insert on public.coach_turns
 for each row execute function private.assign_coach_turn_session();

create function private.stamp_coach_proposal_session() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 select session_id into new.session_id from public.coach_turns where id=new.turn_id and user_id=new.user_id;
 return new;
end $$;
revoke all on function private.stamp_coach_proposal_session() from public,anon,authenticated,service_role;
create trigger coach_proposal_session before insert on public.coach_proposals
 for each row execute function private.stamp_coach_proposal_session();

-- Service-only: all inference inputs, owner and conversation are bound to an immutable request ID.
create function public.reserve_coach_turn_v3(p_id uuid,p_user_id uuid,p_message text,p_focus_plan_id uuid default null,p_current_draft jsonb default null,p_session_id uuid default null) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare selected public.coach_sessions%rowtype; receipt jsonb; turn public.coach_turns%rowtype;
begin
 if p_user_id is null then raise exception 'Owner required' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended('form-coach-context:'||p_user_id::text,0));
 if p_session_id is null then
  select * into selected from public.coach_sessions where user_id=p_user_id and is_legacy and deleted_at is null;
  if not found then
   insert into public.coach_sessions(id,user_id,title,is_legacy) values(gen_random_uuid(),p_user_id,'Earlier conversation',true) returning * into selected;
  end if;
 else
  select * into selected from public.coach_sessions where id=p_session_id;
  if not found then
   insert into public.coach_sessions(id,user_id,title) values(p_session_id,p_user_id,left(btrim(p_message),80)) returning * into selected;
  elsif selected.user_id<>p_user_id then raise exception 'Conversation unavailable' using errcode='42501';
  elsif selected.deleted_at is not null then raise exception 'COACH_SESSION_DELETED' using errcode='P0001'; end if;
 end if;
 if p_current_draft is not null and not exists(select 1 from public.coach_proposals where id=(p_current_draft->>'proposal_id')::uuid and user_id=p_user_id and session_id=selected.id) then
  raise exception 'Draft belongs to another conversation' using errcode='42501';
 end if;
 perform set_config('forme.coach_session_id',selected.id::text,true);
 receipt:=public.reserve_coach_turn_v2(p_id,p_user_id,p_message,p_focus_plan_id,p_current_draft);
 perform set_config('forme.coach_session_id','',true);
 select * into turn from public.coach_turns where id=p_id and user_id=p_user_id;
 if not (receipt->>'created')::boolean and turn.session_id is distinct from selected.id then
  raise exception 'COACH_REQUEST_CONFLICT' using errcode='P0001';
 end if;
 if (receipt->>'created')::boolean then
  update public.coach_turns set session_id=selected.id where id=p_id and user_id=p_user_id returning * into turn;
  update public.coach_sessions set updated_at=turn.created_at where id=selected.id and user_id=p_user_id;
 end if;
 return jsonb_build_object('turn',to_jsonb(turn),'created',(receipt->>'created')::boolean);
end $$;
revoke all on function public.reserve_coach_turn_v3(uuid,uuid,text,uuid,jsonb,uuid) from public,anon,authenticated;
grant execute on function public.reserve_coach_turn_v3(uuid,uuid,text,uuid,jsonb,uuid) to service_role;

-- Erase content, retaining only quota/idempotency tombstones. Existing saved plans are independent.
create function private.delete_coach_session(p_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare owner_id uuid:=auth.uid(); selected public.coach_sessions%rowtype;
begin
 if owner_id is null then raise exception 'Sign in required' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended('form-coach-context:'||owner_id::text,0));
 select * into selected from public.coach_sessions where id=p_id and user_id=owner_id for update;
 if not found then raise exception 'Conversation unavailable' using errcode='42501'; end if;
 if selected.deleted_at is not null then return jsonb_build_object('id',p_id,'deleted',true); end if;
 update public.coach_turns set user_message='[Deleted conversation]',assistant_message=null,current_draft=null,
  focus_plan_id=null,proposal_id=null,status='failed',error_code='CONVERSATION_DELETED',deleted_at=now(),updated_at=now()
  where session_id=p_id and user_id=owner_id;
 delete from public.coach_proposals where session_id=p_id and user_id=owner_id;
 update public.coach_sessions set title='Deleted conversation',deleted_at=now(),updated_at=now() where id=p_id and user_id=owner_id;
 insert into private.coach_context_revisions(user_id,revision) values(owner_id,1)
  on conflict(user_id) do update set revision=coach_context_revisions.revision+1;
 update public.coach_proposals set status='rejected',decided_at=now() where user_id=owner_id and status='pending';
 return jsonb_build_object('id',p_id,'deleted',true);
end $$;
revoke all on function private.delete_coach_session(uuid) from public,anon,authenticated,service_role;
grant execute on function private.delete_coach_session(uuid) to authenticated;
create function public.delete_coach_session(p_id uuid) returns jsonb language sql security invoker set search_path=''
 as $$ select private.delete_coach_session(p_id) $$;
revoke all on function public.delete_coach_session(uuid) from public,anon,authenticated,service_role;
grant execute on function public.delete_coach_session(uuid) to authenticated;
commit;

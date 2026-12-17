begin;

-- AI output is a proposal until its owner explicitly accepts it.
alter table public.plans add column structured_payload jsonb;
alter table public.plan_versions add column structured_payload jsonb;

create table public.coach_turns (
 id uuid primary key,
 user_id uuid not null references auth.users(id) on delete cascade,
 focus_plan_id uuid references public.plans(id),
 user_message text not null check (length(btrim(user_message)) between 1 and 4000),
 assistant_message text check (length(assistant_message) <= 12000),
 status text not null default 'processing' check (status in ('processing','completed','failed')),
 proposal_id uuid,
 error_code text check (length(error_code) <= 120),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(id,user_id)
);
create index coach_turns_owner_created on public.coach_turns(user_id,created_at desc);
create index coach_turns_created on public.coach_turns(created_at desc);

create table public.coach_proposals (
 id uuid primary key,
 user_id uuid not null references auth.users(id) on delete cascade,
 turn_id uuid not null unique,
 summary text not null check (length(btrim(summary)) between 1 and 1000),
 rationale text not null check (length(btrim(rationale)) between 1 and 2000),
 scope text not null check (length(btrim(scope)) between 1 and 1000),
 changes jsonb not null check (jsonb_typeof(changes) = 'array' and jsonb_array_length(changes) between 1 and 4),
 status text not null default 'pending' check (status in ('pending','accepted','rejected')),
 results jsonb,
 created_at timestamptz not null default now(),
 decided_at timestamptz,
 foreign key (turn_id,user_id) references public.coach_turns(id,user_id) on delete cascade,
 unique(id,user_id,turn_id),
 check ((status = 'pending' and results is null and decided_at is null)
     or (status = 'rejected' and results is null and decided_at is not null)
     or (status = 'accepted' and results is not null and jsonb_typeof(results) = 'array' and decided_at is not null))
);
create index coach_proposals_owner_created on public.coach_proposals(user_id,created_at desc);
-- A turn can only point to its own proposal, owned by that same user.
alter table public.coach_turns add constraint coach_turn_proposal_owner
 foreign key (proposal_id,user_id,id) references public.coach_proposals(id,user_id,turn_id);

alter table public.coach_turns enable row level security;
alter table public.coach_proposals enable row level security;
create policy coach_turns_select on public.coach_turns for select to authenticated using (user_id=(select auth.uid()));
create policy coach_proposals_select on public.coach_proposals for select to authenticated using (user_id=(select auth.uid()));
revoke all on public.coach_turns,public.coach_proposals from public,anon,authenticated;
grant select on public.coach_turns,public.coach_proposals to authenticated;

create function private.valid_coach_structure(p_value jsonb)
returns boolean language plpgsql immutable security invoker set search_path='' as $$
declare
 v_item jsonb;
 v_field text;
begin
 if p_value is null or jsonb_typeof(p_value) is distinct from 'object'
    or p_value->'schema_version' is distinct from '1'::jsonb then return false; end if;
 foreach v_field in array array['period','time_commitment','expectations'] loop
  if jsonb_typeof(p_value->v_field) is distinct from 'string'
     or length(btrim(p_value->>v_field)) not between 1 and
       (case when v_field='expectations' then 1000 else 240 end) then return false; end if;
 end loop;
 if jsonb_typeof(p_value->'items') is distinct from 'array' then return false; end if;
 if jsonb_array_length(p_value->'items') not between 1 and 30 then return false; end if;
 for v_item in select value from jsonb_array_elements(p_value->'items') loop
  if jsonb_typeof(v_item) is distinct from 'object' then return false; end if;
  foreach v_field in array array['label','day','details'] loop
   if jsonb_typeof(v_item->v_field) is distinct from 'string'
      or length(btrim(v_item->>v_field)) not between 1 and
        (case when v_field='details' then 2000 else 160 end) then return false; end if;
  end loop;
  if not (v_item ? 'minutes') then return false; end if;
  if v_item->'minutes' <> 'null'::jsonb then
   if jsonb_typeof(v_item->'minutes') is distinct from 'number' then return false; end if;
   if (v_item->>'minutes')::numeric not between 0 and 240 then return false; end if;
  end if;
 end loop;
 return true;
end $$;

create function private.valid_coach_changes(p_changes jsonb)
returns boolean language plpgsql immutable security invoker set search_path='' as $$
declare
 v_change jsonb;
 v_id uuid;
 v_seen uuid[] := array[]::uuid[];
 v_expected integer;
begin
 if p_changes is null or jsonb_typeof(p_changes) is distinct from 'array' then return false; end if;
 if jsonb_array_length(p_changes) not between 1 and 4 then return false; end if;
 for v_change in select value from jsonb_array_elements(p_changes) loop
  if jsonb_typeof(v_change) is distinct from 'object'
     or jsonb_typeof(v_change->'plan_id') is distinct from 'string'
     or jsonb_typeof(v_change->'expected_version') is distinct from 'number'
     or (v_change->>'expected_version') !~ '^(0|[1-9][0-9]{0,9})$'
     or jsonb_typeof(v_change->'title') is distinct from 'string'
     or length(btrim(v_change->>'title')) not between 1 and 120
     or jsonb_typeof(v_change->'kind') is distinct from 'string'
     or v_change->>'kind' not in ('workout','meal')
     or jsonb_typeof(v_change->'instructions') is distinct from 'string'
     or length(btrim(v_change->>'instructions')) not between 1 and 10000
     or not private.valid_coach_structure(v_change->'structured_payload')
     or not (v_change ? 'before') then return false; end if;
  begin
   v_id := (v_change->>'plan_id')::uuid;
   v_expected := (v_change->>'expected_version')::integer;
  exception when invalid_text_representation or numeric_value_out_of_range then return false;
  end;
  if v_id = any(v_seen) or v_expected > 2147483646 then return false; end if;
  v_seen := array_append(v_seen,v_id);
  if (v_expected=0 and v_change->'before' <> 'null'::jsonb)
     or (v_expected>0 and jsonb_typeof(v_change->'before') is distinct from 'object') then return false; end if;
 end loop;
 return true;
end $$;
revoke all on function private.valid_coach_structure(jsonb),private.valid_coach_changes(jsonb) from public,anon,authenticated;

create or replace function private.write_plan_snapshot()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or new.user_id is distinct from auth.uid() then raise exception 'Unauthorized' using errcode='42501'; end if;
 insert into public.plan_versions(plan_id,version,user_id,title,kind,instructions,structured_payload)
 values(new.id,new.version,new.user_id,new.title,new.kind,new.instructions,new.structured_payload);
 return new;
end $$;

-- All user plan writes now pass through RPCs with owner and expected-version checks.
-- Definer access is narrowly needed after withdrawing direct table mutation privileges.
revoke insert,update on public.plans from public,anon,authenticated;
revoke insert(id,title,kind,instructions),update(title,kind,instructions) on public.plans from authenticated;
create or replace function public.save_plan(p_id uuid,p_title text,p_kind text,p_instructions text,p_expected_version integer)
returns void language plpgsql security definer set search_path='' as $$
declare v_user uuid := auth.uid();
begin
 if v_user is null then raise exception 'Sign in required' using errcode='42501'; end if;
 if p_expected_version is null or p_expected_version not between 0 and 2147483646 then
  raise exception 'Invalid expected version' using errcode='22023';
 end if;
 perform pg_advisory_xact_lock(hashtextextended('form-plan:' || v_user::text,0));
 if p_expected_version=0 then
  insert into public.plans(id,user_id,title,kind,instructions,structured_payload)
  values(p_id,v_user,p_title,p_kind,p_instructions,null) on conflict(id) do nothing;
 else
  update public.plans set title=p_title,kind=p_kind,instructions=p_instructions,structured_payload=null
  where id=p_id and user_id=v_user and version=p_expected_version;
 end if;
 if not found then
  if exists(select 1 from public.plans where id=p_id and user_id=v_user and version=p_expected_version+1
            and title=p_title and kind=p_kind and instructions=p_instructions and structured_payload is null) then return; end if;
  raise exception 'Plan version conflict; reload before saving' using errcode='40001';
 end if;
end $$;

create function public.accept_coach_proposal(p_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 v_user uuid := auth.uid();
 v_proposal public.coach_proposals%rowtype;
 v_change jsonb;
 v_plan public.plans%rowtype;
 v_id uuid;
 v_expected integer;
 v_version integer;
 v_results jsonb := '[]'::jsonb;
begin
 if v_user is null then raise exception 'Sign in required' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended('form-plan:' || v_user::text,0));
 select * into v_proposal from public.coach_proposals where id=p_id and user_id=v_user for update;
 if not found then raise exception 'Proposal is unavailable' using errcode='42501'; end if;
 if v_proposal.status='accepted' then return v_proposal.results; end if;
 if v_proposal.status='rejected' then raise exception 'Proposal was rejected' using errcode='P0001'; end if;
 if not private.valid_coach_changes(v_proposal.changes) then raise exception 'Invalid proposal structure' using errcode='22023'; end if;

 for v_change in select value from jsonb_array_elements(v_proposal.changes) loop
  v_id := (v_change->>'plan_id')::uuid;
  v_expected := (v_change->>'expected_version')::integer;
  if v_expected=0 then
   insert into public.plans(id,user_id,title,kind,instructions,structured_payload)
   values(v_id,v_user,v_change->>'title',v_change->>'kind',v_change->>'instructions',v_change->'structured_payload')
   on conflict(id) do nothing returning version into v_version;
   if not found then raise exception 'Plan version conflict; reload before accepting' using errcode='40001'; end if;
  else
   select * into v_plan from public.plans where id=v_id and user_id=v_user for update;
   if not found or v_plan.version<>v_expected then
    raise exception 'Plan version conflict; reload before accepting' using errcode='40001';
   end if;
   -- The reviewed "before" card must be the exact original plan content.
   if (v_change->'before'->>'id') is distinct from v_id::text
      or (v_change->'before'->'version') is distinct from to_jsonb(v_expected)
      or (v_change->'before'->>'title') is distinct from v_plan.title
      or (v_change->'before'->>'kind') is distinct from v_plan.kind
      or (v_change->'before'->>'instructions') is distinct from v_plan.instructions
      or (v_change->'before'->'structured_payload') is distinct from coalesce(v_plan.structured_payload,'null'::jsonb) then
    raise exception 'Proposal no longer matches the reviewed plan' using errcode='40001';
   end if;
   update public.plans set title=v_change->>'title',kind=v_change->>'kind',
    instructions=v_change->>'instructions',structured_payload=v_change->'structured_payload'
   where id=v_id and user_id=v_user and version=v_expected returning version into v_version;
   if not found then raise exception 'Plan version conflict; reload before accepting' using errcode='40001'; end if;
  end if;
  v_results := v_results || jsonb_build_array(jsonb_build_object('plan_id',v_id,'version',v_version));
 end loop;
 update public.coach_proposals set status='accepted',results=v_results,decided_at=now() where id=p_id and user_id=v_user;
 return v_results;
end $$;

create function public.reject_coach_proposal(p_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare
 v_user uuid := auth.uid();
 v_status text;
begin
 if v_user is null then raise exception 'Sign in required' using errcode='42501'; end if;
 select status into v_status from public.coach_proposals where id=p_id and user_id=v_user for update;
 if not found then raise exception 'Proposal is unavailable' using errcode='42501'; end if;
 if v_status='accepted' then raise exception 'An accepted proposal cannot be rejected' using errcode='P0001'; end if;
 if v_status='rejected' then return; end if;
 update public.coach_proposals set status='rejected',decided_at=now() where id=p_id and user_id=v_user;
end $$;

create function public.reserve_coach_turn(p_id uuid,p_user_id uuid,p_message text,p_focus_plan_id uuid default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 v_turn public.coach_turns%rowtype;
 v_now timestamptz := clock_timestamp();
 v_day timestamptz := date_trunc('day',v_now at time zone 'UTC') at time zone 'UTC';
begin
 if p_id is null or p_user_id is null or p_message is null or length(btrim(p_message)) not between 1 and 4000 then
  raise exception 'Invalid coach request' using errcode='22023';
 end if;
 perform pg_advisory_xact_lock(hashtextextended('form-coach-global',0));
 perform pg_advisory_xact_lock(hashtextextended('form-coach:' || p_user_id::text,0));
 v_now := clock_timestamp();
 v_day := date_trunc('day',v_now at time zone 'UTC') at time zone 'UTC';
 select * into v_turn from public.coach_turns where id=p_id;
 if found then
  if v_turn.user_id<>p_user_id or v_turn.user_message<>p_message or v_turn.focus_plan_id is distinct from p_focus_plan_id then
   raise exception 'COACH_REQUEST_CONFLICT' using errcode='P0001';
  end if;
  if v_turn.status='processing' and v_turn.created_at <= v_now-interval '90 seconds' then
   update public.coach_turns set status='failed',error_code='TURN_TIMEOUT',updated_at=v_now
   where id=p_id returning * into v_turn;
  end if;
  return jsonb_build_object('turn',to_jsonb(v_turn),'created',false);
 end if;
 if p_focus_plan_id is not null and not exists(select 1 from public.plans where id=p_focus_plan_id and user_id=p_user_id) then
  raise exception 'Focus plan is unavailable' using errcode='42501';
 end if;
 update public.coach_turns set status='failed',error_code='TURN_TIMEOUT',updated_at=v_now
 where user_id=p_user_id and status='processing' and created_at<=v_now-interval '90 seconds';
 if exists(select 1 from public.coach_turns where user_id=p_user_id and status='processing') then
  raise exception 'COACH_BUSY' using errcode='P0001';
 end if;
 if (select count(*) from public.coach_turns where created_at>=v_day and created_at<v_day+interval '1 day') >=200 then
  raise exception 'COACH_RATE_LIMIT_GLOBAL' using errcode='P0001';
 end if;
 if (select count(*) from public.coach_turns where user_id=p_user_id and created_at>=v_day and created_at<v_day+interval '1 day') >=40 then
  raise exception 'COACH_RATE_LIMIT_DAY' using errcode='P0001';
 end if;
 if (select count(*) from public.coach_turns where user_id=p_user_id and created_at>=v_now-interval '1 minute') >=5 then
  raise exception 'COACH_RATE_LIMIT_MINUTE' using errcode='P0001';
 end if;
 insert into public.coach_turns(id,user_id,user_message,focus_plan_id) values(p_id,p_user_id,p_message,p_focus_plan_id) returning * into v_turn;
 return jsonb_build_object('turn',to_jsonb(v_turn),'created',true);
end $$;

-- Completion and proposal persistence are one transaction; users cannot call it.
create function public.complete_coach_turn(p_id uuid,p_user_id uuid,p_reply text,p_proposal jsonb default null,p_source_proposal_id uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 v_turn public.coach_turns%rowtype;
 v_proposal public.coach_proposals%rowtype;
 v_proposal_id uuid;
begin
 if p_id is null or p_user_id is null then raise exception 'Invalid coach request' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended('form-coach:' || p_user_id::text,0));
 select * into v_turn from public.coach_turns where id=p_id and user_id=p_user_id for update;
 if not found then raise exception 'Coach turn is unavailable' using errcode='42501'; end if;
 if v_turn.status='completed' then
  if v_turn.proposal_id is not null then
   select * into v_proposal from public.coach_proposals where id=v_turn.proposal_id and user_id=p_user_id;
  end if;
  return jsonb_build_object('turn',to_jsonb(v_turn),'proposal',case when v_proposal.id is null then 'null'::jsonb else to_jsonb(v_proposal) end);
 end if;
 if v_turn.status<>'processing' then raise exception 'COACH_TURN_NOT_PROCESSING' using errcode='P0001'; end if;
 if p_source_proposal_id is not null then
  perform 1 from public.coach_proposals
   where id=p_source_proposal_id and user_id=p_user_id and status='pending' for update;
  if not found then raise exception 'COACH_CONTEXT_CHANGED' using errcode='P0001'; end if;
 end if;
 if p_reply is null or length(btrim(p_reply)) not between 1 and 12000 then
  raise exception 'Invalid coach reply' using errcode='22023';
 end if;
 if p_proposal is not null and p_proposal<>'null'::jsonb then
  if jsonb_typeof(p_proposal) is distinct from 'object'
     or jsonb_typeof(p_proposal->'id') is distinct from 'string'
     or jsonb_typeof(p_proposal->'summary') is distinct from 'string'
     or jsonb_typeof(p_proposal->'rationale') is distinct from 'string'
     or jsonb_typeof(p_proposal->'scope') is distinct from 'string'
     or not private.valid_coach_changes(p_proposal->'changes') then
   raise exception 'Invalid proposal structure' using errcode='22023';
  end if;
  begin v_proposal_id := (p_proposal->>'id')::uuid;
  exception when invalid_text_representation then raise exception 'Invalid proposal ID' using errcode='22023';
  end;
  update public.coach_proposals set status='rejected',decided_at=now() where user_id=p_user_id and status='pending';
  insert into public.coach_proposals(id,user_id,turn_id,summary,rationale,scope,changes)
  values(v_proposal_id,p_user_id,p_id,p_proposal->>'summary',p_proposal->>'rationale',p_proposal->>'scope',p_proposal->'changes')
  returning * into v_proposal;
 end if;
 update public.coach_turns set status='completed',assistant_message=p_reply,proposal_id=v_proposal_id,error_code=null,updated_at=now()
 where id=p_id and user_id=p_user_id returning * into v_turn;
 return jsonb_build_object('turn',to_jsonb(v_turn),'proposal',case when v_proposal.id is null then 'null'::jsonb else to_jsonb(v_proposal) end);
end $$;

revoke all on function public.save_plan(uuid,text,text,text,integer),public.accept_coach_proposal(uuid),public.reject_coach_proposal(uuid),public.reserve_coach_turn(uuid,uuid,text,uuid),public.complete_coach_turn(uuid,uuid,text,jsonb,uuid) from public,anon,authenticated;
grant execute on function public.save_plan(uuid,text,text,text,integer),public.accept_coach_proposal(uuid),public.reject_coach_proposal(uuid) to authenticated;
-- Supabase supplies this role. The original embedded-auth test shim does not.
do $$ begin
 if exists(select 1 from pg_roles where rolname='service_role') then
  grant select on public.plans to service_role;
  grant select,insert,update on public.coach_turns,public.coach_proposals to service_role;
  grant execute on function public.reserve_coach_turn(uuid,uuid,text,uuid),public.complete_coach_turn(uuid,uuid,text,jsonb,uuid) to service_role;
  revoke execute on function private.valid_coach_structure(jsonb),private.valid_coach_changes(jsonb) from service_role;
 end if;
end $$;
commit;


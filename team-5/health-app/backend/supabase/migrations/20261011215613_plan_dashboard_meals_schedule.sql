begin;

-- Soft removal keeps journal receipts and immutable versions. The normal RLS read
-- path (including the existing coach) no longer returns removed plans.
alter table public.plans add column deleted_at timestamptz;
alter policy plans_select on public.plans using(user_id=(select auth.uid()) and deleted_at is null);
create function private.guard_removed_plan() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if old.deleted_at is not null then raise exception 'Plan removed; reload before saving' using errcode='40001'; end if;
 return new;
end $$;
revoke all on function private.guard_removed_plan() from public,anon,authenticated;
create trigger plan_removed_guard before update on public.plans for each row execute function private.guard_removed_plan();

create table public.plan_item_schedule (
 plan_id uuid not null,
 plan_version integer not null,
 item_index integer not null check(item_index between 0 and 29),
 user_id uuid not null references auth.users(id) on delete cascade,
 local_date date not null check(local_date between date '1900-01-01' and date '2100-12-31'),
 primary key(plan_id,plan_version,item_index),
 foreign key(plan_id,plan_version) references public.plan_versions(plan_id,version) on delete cascade
);
alter table public.plan_item_schedule enable row level security;
create policy schedule_owner_read on public.plan_item_schedule for select to authenticated using(user_id=(select auth.uid()));
create index plan_item_schedule_owner_date on public.plan_item_schedule(user_id,local_date);
revoke all on public.plan_item_schedule from public,anon,authenticated;
grant select on public.plan_item_schedule to authenticated;

-- Narrow private implementations retain the existing no-direct-plan-writes boundary.
-- Public wrappers are invoker functions; private implementations verify owner and version.
create function private.save_meal_plan(p_id uuid,p_title text,p_instructions text,p_expected_version integer,p_structure jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare v_user uuid := auth.uid();
begin
 if v_user is null then raise exception 'Sign in required' using errcode='42501'; end if;
 if p_id is null or p_expected_version is null or p_expected_version not between 0 and 2147483646
  or p_title is null or btrim(p_title)='' or length(p_title) not between 1 and 120
  or p_instructions is null or btrim(p_instructions)='' or length(p_instructions) not between 1 and 10000
  or not private.valid_coach_structure(p_structure) then raise exception 'Invalid meal plan' using errcode='22023'; end if;
 if exists(select 1 from jsonb_array_elements(p_structure->'items') item where item ? 'exercise' and item->'exercise' <> 'null'::jsonb) then
  raise exception 'A meal cannot contain exercise prescriptions' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended('form-plan:' || v_user::text,0));
 if p_expected_version=0 then
  insert into public.plans(id,user_id,title,kind,instructions,structured_payload) values(p_id,v_user,p_title,'meal',p_instructions,p_structure) on conflict(id) do nothing;
 else
  update public.plans set title=p_title,instructions=p_instructions,structured_payload=p_structure
  where id=p_id and user_id=v_user and version=p_expected_version and kind='meal' and deleted_at is null;
 end if;
 if not found and not exists(select 1 from public.plans where id=p_id and user_id=v_user and kind='meal' and deleted_at is null
  and version=p_expected_version+1 and title=p_title and instructions=p_instructions and structured_payload=p_structure) then
  raise exception 'Plan version conflict; reload before saving' using errcode='40001'; end if;
end $$;

create function private.remove_plan(p_id uuid,p_expected_version integer)
returns void language plpgsql security definer set search_path='' as $$
declare v_user uuid := auth.uid();
begin
 if v_user is null then raise exception 'Sign in required' using errcode='42501'; end if;
 if p_id is null or p_expected_version is null or p_expected_version < 1 then raise exception 'Invalid plan version' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended('form-plan:' || v_user::text,0));
 update public.plans set deleted_at=now() where id=p_id and user_id=v_user and version=p_expected_version and deleted_at is null;
 if not found and not exists(select 1 from public.plans where id=p_id and user_id=v_user and deleted_at is not null and version=p_expected_version+1) then
  raise exception 'Plan version conflict; reload before deleting' using errcode='40001'; end if;
end $$;

create function private.save_plan_schedule(p_id uuid,p_expected_version integer,p_dates jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare v_user uuid := auth.uid(); v_plan public.plans%rowtype; v_date jsonb; v_index integer := 0; v_local date;
begin
 if v_user is null then raise exception 'Sign in required' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtextextended('form-plan:' || v_user::text,0));
 select * into v_plan from public.plans where id=p_id and user_id=v_user and version=p_expected_version and deleted_at is null for update;
 if not found then raise exception 'Plan version conflict; reload before scheduling' using errcode='40001'; end if;
 if p_dates is null or jsonb_typeof(p_dates) <> 'array' or v_plan.structured_payload is null then raise exception 'Invalid schedule' using errcode='22023'; end if;
 if jsonb_array_length(p_dates) <> jsonb_array_length(v_plan.structured_payload->'items') then raise exception 'Schedule every item' using errcode='22023'; end if;
 delete from public.plan_item_schedule where plan_id=p_id and plan_version=p_expected_version;
 for v_date in select value from jsonb_array_elements(p_dates) loop
  if jsonb_typeof(v_date) <> 'string' or (v_date #>> '{}') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Invalid date' using errcode='22023'; end if;
  begin v_local := (v_date #>> '{}')::date;
  exception when datetime_field_overflow or invalid_datetime_format then raise exception 'Invalid date' using errcode='22023'; end;
  if v_local not between date '1900-01-01' and date '2100-12-31' then raise exception 'Invalid date' using errcode='22023'; end if;
  insert into public.plan_item_schedule values(p_id,p_expected_version,v_index,v_user,v_local);
  v_index := v_index + 1;
 end loop;
end $$;

grant usage on schema private to authenticated;
revoke all on function private.save_meal_plan(uuid,text,text,integer,jsonb),private.remove_plan(uuid,integer),private.save_plan_schedule(uuid,integer,jsonb) from public,anon,authenticated;
grant execute on function private.save_meal_plan(uuid,text,text,integer,jsonb),private.remove_plan(uuid,integer),private.save_plan_schedule(uuid,integer,jsonb) to authenticated;
create function public.save_meal_plan(p_id uuid,p_title text,p_instructions text,p_expected_version integer,p_structure jsonb) returns void language sql security invoker set search_path='' as $$ select private.save_meal_plan(p_id,p_title,p_instructions,p_expected_version,p_structure) $$;
create function public.remove_plan(p_id uuid,p_expected_version integer) returns void language sql security invoker set search_path='' as $$ select private.remove_plan(p_id,p_expected_version) $$;
create function public.save_plan_schedule(p_id uuid,p_expected_version integer,p_dates jsonb) returns void language sql security invoker set search_path='' as $$ select private.save_plan_schedule(p_id,p_expected_version,p_dates) $$;
revoke all on function public.save_meal_plan(uuid,text,text,integer,jsonb),public.remove_plan(uuid,integer),public.save_plan_schedule(uuid,integer,jsonb) from public,anon,authenticated;
grant execute on function public.save_meal_plan(uuid,text,text,integer,jsonb),public.remove_plan(uuid,integer),public.save_plan_schedule(uuid,integer,jsonb) to authenticated;

-- Preserve existing RPCs, including idempotent retries, while preventing a deletion
-- snapshot with identical content from being mistaken for a successful prior save.
DO $patch$
declare fn regprocedure; source text;
begin
 foreach fn in array array['public.save_plan(uuid,text,text,text,integer)'::regprocedure,'public.save_workout_plan(uuid,text,text,integer,jsonb)'::regprocedure] loop
  source := pg_get_functiondef(fn);
  source := replace(source,'where id=p_id and user_id=v_user and version=p_expected_version','where id=p_id and user_id=v_user and deleted_at is null and version=p_expected_version');
  source := replace(source,'where id=p_id and user_id=v_user and kind=''workout'' and version=p_expected_version+1','where id=p_id and user_id=v_user and deleted_at is null and kind=''workout'' and version=p_expected_version+1');
  execute source;
 end loop;
end $patch$;
commit;

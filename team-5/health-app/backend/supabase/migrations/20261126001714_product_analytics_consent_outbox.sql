begin;

-- Separate opt-in, no profile/health fields. No client can read the opaque export identity.
create table private.product_analytics_consent (
 user_id uuid primary key references auth.users(id) on delete cascade,
 enabled boolean not null default false,
 version integer not null default 1 check(version=1),
 subject_id uuid not null unique default gen_random_uuid(),
 updated_at timestamptz not null default now()
);
create table private.product_analytics_outbox (
 event_id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 dedup_id uuid not null,
 event_name text not null check(event_name in ('form_workout_feedback_saved','form_workout_load_adjustment_confirmed','form_workout_saved')),
 created_at timestamptz not null default now(),
 attempts integer not null default 0 check(attempts between 0 and 5),
 lease_until timestamptz,
 sent_at timestamptz,
 unique(user_id,event_name,dedup_id)
);
create index product_analytics_delivery on private.product_analytics_outbox(user_id,created_at) where sent_at is null;
-- Account deletion leaves only a random export identity for an operator erasure request.
-- No FK/user ID remains after deletion. Exported history is not claimed erased by logout.
create table private.product_analytics_erasure_requests (
 subject_id uuid primary key,
 requested_at timestamptz not null default now(),
 completed_at timestamptz
);
alter table private.product_analytics_consent enable row level security;
alter table private.product_analytics_outbox enable row level security;
alter table private.product_analytics_erasure_requests enable row level security;
revoke all on private.product_analytics_consent,private.product_analytics_outbox,private.product_analytics_erasure_requests from public,anon,authenticated;

create function private.product_analytics_owner() returns uuid language plpgsql stable security definer set search_path='' as $$
declare uid uuid:=auth.uid();
begin
 if uid is null or coalesce((nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'is_anonymous')::boolean,false)
 or not exists(select 1 from auth.users where id=uid) then raise exception 'Sign in required' using errcode='42501'; end if;
 return uid;
end $$;
create function private.get_product_analytics_consent() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare uid uuid:=private.product_analytics_owner(); enabled boolean;
begin
 select c.enabled into enabled from private.product_analytics_consent c where c.user_id=uid;
 return jsonb_build_object('enabled',coalesce(enabled,false),'version',1);
end $$;
create function private.set_product_analytics_consent(p_enabled boolean) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=private.product_analytics_owner();
begin
 if p_enabled is null then raise exception 'Invalid consent'; end if;
 perform pg_advisory_xact_lock(hashtextextended('form-product-analytics:'||uid::text,0));
 insert into private.product_analytics_consent(user_id,enabled) values(uid,p_enabled)
 on conflict(user_id) do update set enabled=excluded.enabled,updated_at=now();
 if not p_enabled then delete from private.product_analytics_outbox where user_id=uid; end if;
 return jsonb_build_object('enabled',p_enabled,'version',1);
end $$;

create function private.enqueue_product_analytics_for(p_user_id uuid,p_dedup_id uuid,p_event_name text) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if p_dedup_id is null or p_event_name not in ('form_workout_feedback_saved','form_workout_load_adjustment_confirmed','form_workout_saved') or p_event_name is null then return false; end if;
 perform pg_advisory_xact_lock(hashtextextended('form-product-analytics:'||p_user_id::text,0));
 if not exists(select 1 from private.product_analytics_consent where user_id=p_user_id and enabled and version=1) then return false; end if;
 delete from private.product_analytics_outbox where user_id=p_user_id and created_at<now()-interval '7 days';
 if (select count(*) from private.product_analytics_outbox where user_id=p_user_id)>=2000 then return false; end if;
 insert into private.product_analytics_outbox(user_id,dedup_id,event_name) values(p_user_id,p_dedup_id,p_event_name) on conflict(user_id,event_name,dedup_id) do nothing;
 return true;
end $$;
create function private.enqueue_product_analytics(p_event_id uuid,p_event_name text) returns boolean language plpgsql security definer set search_path='' as $$
declare uid uuid:=private.product_analytics_owner();
begin
 if p_event_name is distinct from 'form_workout_load_adjustment_confirmed' then raise exception 'Invalid action'; end if;
 return private.enqueue_product_analytics_for(uid,p_event_id,p_event_name);
end $$;
create function private.workout_product_analytics_event() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='workout_feedback' then perform private.enqueue_product_analytics_for(new.user_id,new.event_id,'form_workout_feedback_saved');
 elsif tg_table_name='workout_sessions' then perform private.enqueue_product_analytics_for(new.user_id,new.id,'form_workout_saved'); end if;
 return new;
exception when others then
 -- Analytics failures never undo a confirmed health action; omit payloads/errors from logs.
 raise warning 'Product analytics enqueue failed';
 return new;
end $$;
create trigger workout_feedback_product_analytics after insert on public.workout_feedback for each row execute function private.workout_product_analytics_event();
create trigger workout_session_product_analytics after insert on public.workout_sessions for each row execute function private.workout_product_analytics_event();

create function private.claim_product_analytics(p_user_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 perform pg_advisory_xact_lock(hashtextextended('form-product-analytics:'||p_user_id::text,0));
 delete from private.product_analytics_outbox where user_id=p_user_id and created_at<now()-interval '7 days';
 if not exists(select 1 from private.product_analytics_consent where user_id=p_user_id and enabled and version=1) then
  delete from private.product_analytics_outbox where user_id=p_user_id; return '[]'::jsonb;
 end if;
 with picked as (
  select event_id from private.product_analytics_outbox where user_id=p_user_id and sent_at is null and attempts<5
   and (lease_until is null or lease_until<now()) order by created_at,event_id limit 3 for update skip locked
 ), claimed as (
  update private.product_analytics_outbox o set attempts=attempts+1,lease_until=now()+interval '30 seconds'
  from picked where o.event_id=picked.event_id returning o.event_id,o.user_id,o.event_name,o.created_at
 ) select coalesce(jsonb_agg(jsonb_build_object('event_id',q.event_id,'subject_id',c.subject_id,'event_name',q.event_name,'created_at',q.created_at)),'[]'::jsonb)
 into result from claimed q join private.product_analytics_consent c on c.user_id=q.user_id;
 return result;
end $$;
create function private.authorize_product_analytics(p_user_id uuid,p_event_id uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from private.product_analytics_outbox o join private.product_analytics_consent c using(user_id)
 where o.user_id=p_user_id and o.event_id=p_event_id and c.enabled and c.version=1 and o.sent_at is null and o.attempts<=5
 and o.lease_until>now() and o.created_at>=now()-interval '7 days');
$$;
create function private.finish_product_analytics(p_user_id uuid,p_event_id uuid,p_success boolean) returns void language plpgsql security definer set search_path='' as $$
begin
 update private.product_analytics_outbox set sent_at=case when p_success then now() else null end,
 lease_until=case when p_success then null else now()+interval '1 minute' end
 where user_id=p_user_id and event_id=p_event_id and sent_at is null and lease_until>now();
end $$;
create function private.request_product_analytics_erasure() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into private.product_analytics_erasure_requests(subject_id)
 select subject_id from private.product_analytics_consent where user_id=old.id on conflict do nothing;
 return old;
end $$;
create trigger request_product_analytics_erasure before delete on auth.users for each row execute function private.request_product_analytics_erasure();

create function public.get_product_analytics_consent() returns jsonb language sql security invoker set search_path='' as $$select private.get_product_analytics_consent()$$;
create function public.set_product_analytics_consent(p_enabled boolean) returns jsonb language sql security invoker set search_path='' as $$select private.set_product_analytics_consent(p_enabled)$$;
create function public.enqueue_product_analytics(p_event_id uuid,p_event_name text) returns boolean language sql security invoker set search_path='' as $$select private.enqueue_product_analytics(p_event_id,p_event_name)$$;
create function public.claim_product_analytics(p_user_id uuid) returns jsonb language sql security invoker set search_path='' as $$select private.claim_product_analytics(p_user_id)$$;
create function public.authorize_product_analytics(p_user_id uuid,p_event_id uuid) returns boolean language sql security invoker set search_path='' as $$select private.authorize_product_analytics(p_user_id,p_event_id)$$;
create function public.finish_product_analytics(p_user_id uuid,p_event_id uuid,p_success boolean) returns void language sql security invoker set search_path='' as $$select private.finish_product_analytics(p_user_id,p_event_id,p_success)$$;

revoke all on function private.product_analytics_owner(),private.get_product_analytics_consent(),private.set_product_analytics_consent(boolean),private.enqueue_product_analytics_for(uuid,uuid,text),private.enqueue_product_analytics(uuid,text),private.workout_product_analytics_event(),private.claim_product_analytics(uuid),private.authorize_product_analytics(uuid,uuid),private.finish_product_analytics(uuid,uuid,boolean),private.request_product_analytics_erasure() from public,anon,authenticated,service_role;
revoke all on function public.get_product_analytics_consent(),public.set_product_analytics_consent(boolean),public.enqueue_product_analytics(uuid,text),public.claim_product_analytics(uuid),public.authorize_product_analytics(uuid,uuid),public.finish_product_analytics(uuid,uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function private.get_product_analytics_consent(),private.set_product_analytics_consent(boolean),private.enqueue_product_analytics(uuid,text),public.get_product_analytics_consent(),public.set_product_analytics_consent(boolean),public.enqueue_product_analytics(uuid,text) to authenticated;
grant execute on function private.claim_product_analytics(uuid),private.authorize_product_analytics(uuid,uuid),private.finish_product_analytics(uuid,uuid,boolean),public.claim_product_analytics(uuid),public.authorize_product_analytics(uuid,uuid),public.finish_product_analytics(uuid,uuid,boolean) to service_role;
commit;

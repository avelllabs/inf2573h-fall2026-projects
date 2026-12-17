begin;

-- New consent: permission for v1's three actions never authorizes expanded collection.
create table private.product_metrics_consent (
 user_id uuid primary key references auth.users(id) on delete cascade,
 enabled boolean not null default false,
 updated_at timestamptz not null default now()
);
create table private.product_metrics_events (
 event_id uuid primary key,
 user_id uuid not null references auth.users(id) on delete cascade,
 event_name text not null check(event_name in ('form_app_opened','form_foreground_minute','form_onboarding_completed','form_coach_proposal_accepted','form_workout_feedback_saved','form_workout_load_adjustment_confirmed','form_workout_saved')),
 created_at timestamptz not null default now(),
 minute_key timestamptz,
 unique(user_id,event_name,minute_key)
);
create index product_metrics_owner_time on private.product_metrics_events(user_id,created_at);
create index product_metrics_time on private.product_metrics_events(created_at);
alter table private.product_metrics_consent enable row level security;
alter table private.product_metrics_events enable row level security;
revoke all on private.product_metrics_consent,private.product_metrics_events from public,anon,authenticated;

create function private.get_product_analytics_consent_v2() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare uid uuid:=private.product_analytics_owner(); allowed boolean;
begin
 select enabled into allowed from private.product_metrics_consent where user_id=uid;
 return jsonb_build_object('enabled',coalesce(allowed,false),'version',2);
end $$;
create function private.set_product_analytics_consent_v2(p_enabled boolean) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=private.product_analytics_owner();
begin
 if p_enabled is null then raise exception 'Invalid consent'; end if;
 perform pg_advisory_xact_lock(hashtextextended('form-product-metrics:'||uid::text,0));
 insert into private.product_metrics_consent(user_id,enabled) values(uid,p_enabled)
 on conflict(user_id) do update set enabled=excluded.enabled,updated_at=now();
 if not p_enabled then
  delete from private.product_metrics_events where user_id=uid;
  perform private.set_product_analytics_consent(false);
 end if;
 return jsonb_build_object('enabled',p_enabled,'version',2);
end $$;
create function private.record_product_metric(p_owner uuid,p_id uuid,p_event text) returns boolean language plpgsql security definer set search_path='' as $$
declare existing private.product_metrics_events; minute timestamptz;
begin
 if p_owner is null or p_id is null or p_event is null or p_event not in ('form_app_opened','form_foreground_minute','form_onboarding_completed','form_coach_proposal_accepted','form_workout_feedback_saved','form_workout_load_adjustment_confirmed','form_workout_saved') then raise exception 'Invalid event'; end if;
 perform pg_advisory_xact_lock(hashtextextended('form-product-metrics:'||p_owner::text,0));
 if not exists(select 1 from private.product_metrics_consent where user_id=p_owner and enabled) then return false; end if;
 select * into existing from private.product_metrics_events where event_id=p_id;
 if found then
  if existing.user_id<>p_owner or existing.event_name<>p_event then raise exception 'Event conflict'; end if;
  return true;
 end if;
 if (select count(*) from private.product_metrics_events where user_id=p_owner and created_at>=date_trunc('day',now() at time zone 'UTC') at time zone 'UTC')>=2000 then return false; end if;
 if p_event in ('form_app_opened','form_foreground_minute') then minute:=date_trunc('minute',now()); end if;
 insert into private.product_metrics_events(event_id,user_id,event_name,minute_key) values(p_id,p_owner,p_event,minute) on conflict(user_id,event_name,minute_key) do nothing;
 return true;
end $$;
create function private.record_product_analytics_v2(p_event_id uuid,p_event_name text) returns boolean language plpgsql security definer set search_path='' as $$
declare uid uuid:=private.product_analytics_owner();
begin
 if p_event_name is null or p_event_name not in ('form_app_opened','form_foreground_minute','form_workout_load_adjustment_confirmed') then raise exception 'Invalid client action'; end if;
 return private.record_product_metric(uid,p_event_id,p_event_name);
end $$;
create function private.product_metrics_saved() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='workout_sessions' then perform private.record_product_metric(new.user_id,new.id,'form_workout_saved');
 elsif tg_table_name='workout_feedback' then perform private.record_product_metric(new.user_id,new.event_id,'form_workout_feedback_saved');
 elsif tg_table_name='coach_proposals' then
  if new.status='accepted' and old.status is distinct from 'accepted' then perform private.record_product_metric(new.user_id,new.id,'form_coach_proposal_accepted'); end if;
 elsif tg_table_name='wellness_profiles' then
  if new.onboarding_completed_at is not null then
   if tg_op='INSERT' then perform private.record_product_metric(new.user_id,gen_random_uuid(),'form_onboarding_completed');
   elsif old.onboarding_completed_at is null then perform private.record_product_metric(new.user_id,gen_random_uuid(),'form_onboarding_completed'); end if;
  end if;
 end if;
 return new;
exception when others then return new; -- Analytics never fails a business save; no data in diagnostics.
end $$;
create trigger product_metrics_workout after insert on public.workout_sessions for each row execute function private.product_metrics_saved();
create trigger product_metrics_feedback after insert on public.workout_feedback for each row execute function private.product_metrics_saved();
create trigger product_metrics_accept after update of status on public.coach_proposals for each row execute function private.product_metrics_saved();
create trigger product_metrics_onboarding after insert or update of onboarding_completed_at on public.wellness_profiles for each row execute function private.product_metrics_saved();

create function public.get_product_analytics_consent_v2() returns jsonb language sql security invoker set search_path='' as $$ select private.get_product_analytics_consent_v2() $$;
create function public.set_product_analytics_consent_v2(p_enabled boolean) returns jsonb language sql security invoker set search_path='' as $$ select private.set_product_analytics_consent_v2(p_enabled) $$;
create function public.record_product_analytics_v2(p_event_id uuid,p_event_name text) returns boolean language sql security invoker set search_path='' as $$ select private.record_product_analytics_v2(p_event_id,p_event_name) $$;
revoke all on function private.get_product_analytics_consent_v2(),private.set_product_analytics_consent_v2(boolean),private.record_product_analytics_v2(uuid,text),public.get_product_analytics_consent_v2(),public.set_product_analytics_consent_v2(boolean),public.record_product_analytics_v2(uuid,text) from public,anon;
grant execute on function private.get_product_analytics_consent_v2(),private.set_product_analytics_consent_v2(boolean),private.record_product_analytics_v2(uuid,text),public.get_product_analytics_consent_v2(),public.set_product_analytics_consent_v2(boolean),public.record_product_analytics_v2(uuid,text) to authenticated;
revoke all on function private.record_product_metric(uuid,uuid,text),private.product_metrics_saved() from public,anon,authenticated;

create function private.prune_product_metrics() returns integer language plpgsql security definer set search_path='' as $$
declare removed integer;
begin
 delete from private.product_metrics_events where event_id in (select event_id from private.product_metrics_events where created_at<now()-interval '90 days' order by created_at limit 10000);
 get diagnostics removed=row_count; return removed;
end $$;
revoke all on function private.prune_product_metrics() from public,anon,authenticated;
grant execute on function private.prune_product_metrics() to service_role;
do $$ begin
 if exists(select 1 from pg_extension where extname='pg_cron') then
  perform cron.schedule('forme-product-metrics-retention','17 * * * *','select private.prune_product_metrics()');
 end if;
end $$;
commit;

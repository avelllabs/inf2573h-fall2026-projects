begin;

-- Private 30-day operational metadata. No prompts, health values, provider IDs, media or headers.
create table private.ai_usage_events (
 attempt_id uuid primary key,
 user_id uuid not null references auth.users(id) on delete cascade,
 request_id uuid not null,
 feature text not null check(feature in ('coach','food_photo','chat_image','chat_transcribe','body_advice','nutrition_advice')),
 started_at timestamptz not null,
 recorded_at timestamptz not null default now(),
 model text check(model ~ '^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,99}$'),
 status text not null check(status in ('response_unreadable','provider_completed','provider_incomplete','http_error','network_error','aborted')),
 http_status integer check(http_status between 100 and 599),
 duration_ms integer not null check(duration_ms between 0 and 300000),
 input_tokens bigint check(input_tokens between 0 and 100000000),
 output_tokens bigint check(output_tokens between 0 and 100000000),
 cached_input_tokens bigint check(cached_input_tokens between 0 and 100000000 and cached_input_tokens<=input_tokens),
 cache_write_tokens bigint check(cache_write_tokens between 0 and 100000000 and cache_write_tokens<=input_tokens),
 usage_status text not null check(usage_status in ('complete','partial','missing','invalid')),
 estimated_cost_usd numeric(20,10) check(estimated_cost_usd>=0),
 price_version text check(price_version ~ '^[a-zA-Z0-9._-]{1,80}$'),
 cost_status text not null check(cost_status in ('estimated','usage_missing','price_missing','unsupported_billing')),
 check(usage_status<>'complete' or (input_tokens is not null and output_tokens is not null and cached_input_tokens is not null and cache_write_tokens is not null)),
 check((cost_status='estimated' and estimated_cost_usd is not null and price_version is not null and usage_status='complete' and cache_write_tokens=0 and feature<>'chat_transcribe')
    or (cost_status<>'estimated' and estimated_cost_usd is null and price_version is null))
);
create index ai_usage_events_day on private.ai_usage_events(started_at,feature);
create index ai_usage_events_owner on private.ai_usage_events(user_id,recorded_at);
create index ai_usage_events_retention on private.ai_usage_events(recorded_at);
alter table private.ai_usage_events enable row level security;
revoke all on private.ai_usage_events from public,anon,authenticated,service_role;
grant usage on schema private to service_role;

create function private.record_ai_usage_batch(p_user_id uuid,p_request_id uuid,p_feature text,p_events jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare e jsonb; existing private.ai_usage_events; valid_request boolean:=false;
begin
 perform pg_advisory_xact_lock(hashtextextended('form-ai-usage:'||p_request_id::text,0));
 if p_user_id is null or p_request_id is null or not exists(select 1 from auth.users where id=p_user_id)
   then raise exception 'Invalid usage owner' using errcode='42501'; end if;
 if p_feature='coach' then select exists(select 1 from public.coach_turns where id=p_request_id and user_id=p_user_id) into valid_request;
 elsif p_feature='food_photo' then select exists(select 1 from private.food_photo_requests where id=p_request_id and user_id=p_user_id) into valid_request;
 elsif p_feature in ('chat_image','chat_transcribe') then select exists(select 1 from private.chat_media_requests where id=p_request_id and user_id=p_user_id and action=case when p_feature='chat_image' then 'image' else 'transcribe' end) into valid_request;
 elsif p_feature='body_advice' then select exists(select 1 from private.body_advice_requests where id=p_request_id and user_id=p_user_id) into valid_request;
 elsif p_feature='nutrition_advice' then select exists(select 1 from private.nutrition_advice_requests where id=p_request_id and user_id=p_user_id) into valid_request;
 end if;
 if not valid_request then raise exception 'Usage request owner mismatch' using errcode='42501'; end if;
 if jsonb_typeof(p_events) is distinct from 'array' or jsonb_array_length(p_events) not between 1 and 8 or octet_length(p_events::text)>16000 then raise exception 'Invalid usage batch'; end if;
 for e in select value from jsonb_array_elements(p_events) loop
   if jsonb_typeof(e)<>'object' or (select array_agg(key order by key) from jsonb_object_keys(e) key)
      is distinct from array['attempt_id','cache_write_tokens','cached_input_tokens','cost_status','duration_ms','estimated_cost_usd','http_status','input_tokens','model','output_tokens','price_version','started_at','status','usage_status']::text[]
      then raise exception 'Only usage metadata is accepted'; end if;
   if (e->>'started_at')::timestamptz<now()-interval '1 day' or (e->>'started_at')::timestamptz>now()+interval '1 minute' then raise exception 'Invalid usage time'; end if;
   select * into existing from private.ai_usage_events where attempt_id=(e->>'attempt_id')::uuid;
   if found then
     if existing.user_id<>p_user_id or existing.request_id<>p_request_id or existing.feature<>p_feature or
       (to_jsonb(existing)-array['user_id','request_id','feature','recorded_at','started_at'])<>(e-'started_at') or existing.started_at<>(e->>'started_at')::timestamptz
       then raise exception 'Conflicting usage receipt'; end if;
     continue;
   end if;
   insert into private.ai_usage_events(attempt_id,user_id,request_id,feature,started_at,model,status,http_status,duration_ms,input_tokens,output_tokens,cached_input_tokens,cache_write_tokens,usage_status,estimated_cost_usd,price_version,cost_status)
   values((e->>'attempt_id')::uuid,p_user_id,p_request_id,p_feature,(e->>'started_at')::timestamptz,e->>'model',e->>'status',(e->>'http_status')::integer,(e->>'duration_ms')::integer,(e->>'input_tokens')::bigint,(e->>'output_tokens')::bigint,(e->>'cached_input_tokens')::bigint,(e->>'cache_write_tokens')::bigint,e->>'usage_status',(e->>'estimated_cost_usd')::numeric,e->>'price_version',e->>'cost_status');
 end loop;
end $$;
create function public.record_ai_usage_batch(p_user_id uuid,p_request_id uuid,p_feature text,p_events jsonb)
returns void language sql security invoker set search_path='' as $$select private.record_ai_usage_batch(p_user_id,p_request_id,p_feature,p_events)$$;
revoke all on function private.record_ai_usage_batch(uuid,uuid,text,jsonb),public.record_ai_usage_batch(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function private.record_ai_usage_batch(uuid,uuid,text,jsonb),public.record_ai_usage_batch(uuid,uuid,text,jsonb) to service_role;

-- Aggregation is administrative, not a client-accessible cross-user endpoint. A partial cost is labelled.
create function private.ai_usage_daily(p_days integer default 14) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if p_days is null or p_days not between 1 and 30 then raise exception 'Choose 1 to 30 days'; end if;
 return coalesce((select jsonb_agg(to_jsonb(q) order by q.day,q.feature,q.model) from (
  select (started_at at time zone 'UTC')::date as "day",feature,model,count(*) attempts,count(distinct request_id) requests,
    count(*) filter(where status='provider_completed') provider_completed,
    count(*) filter(where status<>'provider_completed') unsuccessful_or_unknown,
    count(*) filter(where usage_status<>'complete') usage_incomplete_attempts,
    sum(input_tokens) input_tokens_known,sum(output_tokens) output_tokens_known,sum(cached_input_tokens) cached_input_tokens_known,
    round(avg(duration_ms)) avg_attempt_ms,
    sum(estimated_cost_usd) known_estimated_cost_usd,count(*) filter(where cost_status<>'estimated') cost_unknown_attempts,
    array_agg(distinct price_version) filter(where price_version is not null) price_versions
  from private.ai_usage_events where started_at >= (date_trunc('day',now() at time zone 'UTC') at time zone 'UTC') - (p_days-1)*interval '1 day'
  group by 1,2,3
 ) q),'[]'::jsonb);
end $$;
create function public.ai_usage_daily(p_days integer default 14) returns jsonb language sql stable security invoker set search_path='' as $$select private.ai_usage_daily(p_days)$$;
revoke all on function private.ai_usage_daily(integer),public.ai_usage_daily(integer) from public,anon,authenticated;
grant execute on function private.ai_usage_daily(integer),public.ai_usage_daily(integer) to service_role;

create function private.cleanup_ai_usage(p_limit integer default 5000) returns integer language plpgsql security definer set search_path='' as $$
declare removed integer;
begin
 if p_limit is null or p_limit not between 1 and 10000 then raise exception 'Invalid cleanup limit'; end if;
 delete from private.ai_usage_events where attempt_id in(select attempt_id from private.ai_usage_events where recorded_at<now()-interval '30 days' order by recorded_at limit p_limit);
 get diagnostics removed=row_count; return removed;
end $$;
revoke all on function private.cleanup_ai_usage(integer) from public,anon,authenticated;
grant execute on function private.cleanup_ai_usage(integer) to service_role;
do $$begin
 if exists(select 1 from pg_extension where extname='pg_cron') then
   perform cron.schedule('forme-ai-usage-retention','17 * * * *','select private.cleanup_ai_usage(10000)');
 end if;
end $$;
commit;

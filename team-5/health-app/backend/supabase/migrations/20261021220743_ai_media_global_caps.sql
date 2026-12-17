begin;
-- Internal-test cost circuit breakers: 200 photo reads (Snap + Chat) and 500 transcriptions per UTC day.
-- These caps only reduce the previously unbounded cross-account media usage. Existing per-user caps remain:
-- photo 10/rolling 24h; Snap 2/min; Chat 6/min and 60/rolling 24h across both actions. Failures count.
-- Replayed IDs are resolved before caps and never incur a second provider call. The same first global lock
-- serializes both photo endpoints, preventing an account fan-out from racing a combined cap.
create index food_photo_requests_created_at on private.food_photo_requests(created_at);
create index chat_media_requests_action_created_at on private.chat_media_requests(action,created_at);

create or replace function private.reserve_food_photo_request(p_id uuid,p_user_id uuid,p_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare existing private.food_photo_requests;
 v_now timestamptz;
 v_day timestamptz;
begin
 if p_id is null or p_user_id is null or p_hash is null or p_hash !~ '^[0-9a-f]{64}$' or not exists(select 1 from auth.users where id=p_user_id) then raise exception 'PHOTO_INVALID_REQUEST' using errcode='22023'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('form-ai-media-global',0));
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('food-photo:'||p_user_id::text,0));
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-photo:'||p_user_id::text,0));
 v_now := clock_timestamp();
 v_day := date_trunc('day',v_now at time zone 'UTC') at time zone 'UTC';
 select * into existing from private.food_photo_requests where user_id=p_user_id and id=p_id for update;
 if found then
  if existing.request_hash<>p_hash then raise exception 'PHOTO_REQUEST_CONFLICT' using errcode='22023'; end if;
  if existing.status='processing' and existing.created_at<v_now-interval '90 seconds' then
   update private.food_photo_requests set status='failed',updated_at=v_now where user_id=p_user_id and id=p_id;
   existing.status:='failed';
  end if;
  return jsonb_build_object('created',false,'status',existing.status);
 end if;
 if (select count(*) from private.food_photo_requests where created_at>=v_day and created_at<v_day+interval '1 day')
  +(select count(*) from private.chat_media_requests where action='image' and created_at>=v_day and created_at<v_day+interval '1 day')>=200 then
  raise exception 'PHOTO_RATE_LIMIT_GLOBAL' using errcode='P0001';
 end if;
 if (select count(*) from private.food_photo_requests where user_id=p_user_id and created_at>v_now-interval '1 minute')>=2
 or (select count(*) from private.food_photo_requests where user_id=p_user_id and created_at>v_now-interval '24 hours')
  +(select count(*) from private.chat_media_requests where user_id=p_user_id and action='image' and created_at>v_now-interval '24 hours')>=10 then raise exception 'PHOTO_RATE_LIMIT' using errcode='P0001'; end if;
 insert into private.food_photo_requests(user_id,id,request_hash,created_at,updated_at) values(p_user_id,p_id,p_hash,v_now,v_now);
 return jsonb_build_object('created',true,'status','processing');
end $$;

create or replace function private.reserve_chat_media_request(p_id uuid,p_user_id uuid,p_action text,p_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare existing private.chat_media_requests;
 v_now timestamptz;
 v_day timestamptz;
begin
 if p_id is null or p_user_id is null or p_action is null or p_action not in ('transcribe','image') or p_hash is null or p_hash !~ '^[0-9a-f]{64}$' or not exists(select 1 from auth.users where id=p_user_id) then raise exception 'CHAT_MEDIA_INVALID_REQUEST' using errcode='22023';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('form-ai-media-global',0));
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('chat-media:'||p_user_id::text,0));
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-photo:'||p_user_id::text,0));
 v_now := clock_timestamp();
 v_day := date_trunc('day',v_now at time zone 'UTC') at time zone 'UTC';
 select * into existing from private.chat_media_requests where user_id=p_user_id and id=p_id for update;
 if found then
  if existing.request_hash<>p_hash or existing.action<>p_action then raise exception 'CHAT_MEDIA_REQUEST_CONFLICT' using errcode='22023';end if;
  if existing.status='processing' and existing.created_at<v_now-interval '90 seconds' then
   update private.chat_media_requests set status='failed',updated_at=v_now where user_id=p_user_id and id=p_id;
   existing.status:='failed';
  end if;
  return jsonb_build_object('created',false,'status',existing.status);
 end if;
 if (p_action='image' and (select count(*) from private.chat_media_requests where action='image' and created_at>=v_day and created_at<v_day+interval '1 day')
  +(select count(*) from private.food_photo_requests where created_at>=v_day and created_at<v_day+interval '1 day')>=200)
 or (p_action='transcribe' and (select count(*) from private.chat_media_requests where action='transcribe' and created_at>=v_day and created_at<v_day+interval '1 day')>=500) then
  raise exception 'CHAT_MEDIA_RATE_LIMIT_GLOBAL' using errcode='P0001';
 end if;
 if (select count(*) from private.chat_media_requests where user_id=p_user_id and created_at>v_now-interval '1 minute')>=6
 or (select count(*) from private.chat_media_requests where user_id=p_user_id and created_at>v_now-interval '24 hours')>=60
 or (p_action='image' and (select count(*) from private.chat_media_requests where user_id=p_user_id and action='image' and created_at>v_now-interval '24 hours')
  +(select count(*) from private.food_photo_requests where user_id=p_user_id and created_at>v_now-interval '24 hours')>=10) then raise exception 'CHAT_MEDIA_RATE_LIMIT' using errcode='P0001';end if;
 insert into private.chat_media_requests(user_id,id,action,request_hash,created_at,updated_at) values(p_user_id,p_id,p_action,p_hash,v_now,v_now);
 return jsonb_build_object('created',true,'status','processing');
end $$;
-- CREATE OR REPLACE preserves existing service-only EXECUTE grants; no new public access or data columns.
commit;

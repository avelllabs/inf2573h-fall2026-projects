begin;
-- Product caps (2026-10-21): 2,000 coach messages per UTC day across all users (cost circuit breaker, was 200),
-- 50 coach messages per user per UTC day and 10 AI photo reads per user per rolling 24 hours,
-- shared by Snap meal (food-photo) and photo questions in Chat (chat-media image). Failed attempts still count.
-- Functions are replaced in place, so their existing grants stay as they are.
create or replace function public.reserve_coach_turn(p_id uuid,p_user_id uuid,p_message text,p_focus_plan_id uuid default null)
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
 if (select count(*) from public.coach_turns where created_at>=v_day and created_at<v_day+interval '1 day') >=2000 then
  raise exception 'COACH_RATE_LIMIT_GLOBAL' using errcode='P0001';
 end if;
 if (select count(*) from public.coach_turns where user_id=p_user_id and created_at>=v_day and created_at<v_day+interval '1 day') >=50 then
  raise exception 'COACH_RATE_LIMIT_DAY' using errcode='P0001';
 end if;
 if (select count(*) from public.coach_turns where user_id=p_user_id and created_at>=v_now-interval '1 minute') >=5 then
  raise exception 'COACH_RATE_LIMIT_MINUTE' using errcode='P0001';
 end if;
 insert into public.coach_turns(id,user_id,user_message,focus_plan_id) values(p_id,p_user_id,p_message,p_focus_plan_id) returning * into v_turn;
 return jsonb_build_object('turn',to_jsonb(v_turn),'created',true);
end $$;

create or replace function private.reserve_food_photo_request(p_id uuid,p_user_id uuid,p_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare existing private.food_photo_requests;
begin
 if p_id is null or p_user_id is null or p_hash is null or p_hash !~ '^[0-9a-f]{64}$' or not exists(select 1 from auth.users where id=p_user_id) then raise exception 'PHOTO_INVALID_REQUEST' using errcode='22023'; end if;
 -- Shared lock makes quota check + insertion atomic even across edge workers.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('food-photo:'||p_user_id::text,0));
 -- Photo questions in Chat take the same lock, so the shared photo cap cannot be raced.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-photo:'||p_user_id::text,0));
 select * into existing from private.food_photo_requests where user_id=p_user_id and id=p_id for update;
 if found then
  if existing.request_hash<>p_hash then raise exception 'PHOTO_REQUEST_CONFLICT' using errcode='22023'; end if;
  if existing.status='processing' and existing.created_at<now()-interval '90 seconds' then
   update private.food_photo_requests set status='failed',updated_at=now() where user_id=p_user_id and id=p_id;
   existing.status:='failed';
  end if;
  return jsonb_build_object('created',false,'status',existing.status);
 end if;
 if (select count(*) from private.food_photo_requests where user_id=p_user_id and created_at>now()-interval '1 minute')>=2
 or (select count(*) from private.food_photo_requests where user_id=p_user_id and created_at>now()-interval '24 hours')
  +(select count(*) from private.chat_media_requests where user_id=p_user_id and action='image' and created_at>now()-interval '24 hours')>=10 then raise exception 'PHOTO_RATE_LIMIT' using errcode='P0001'; end if;
 insert into private.food_photo_requests(user_id,id,request_hash) values(p_user_id,p_id,p_hash);
 return jsonb_build_object('created',true,'status','processing');
end $$;

create or replace function private.reserve_chat_media_request(p_id uuid,p_user_id uuid,p_action text,p_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare existing private.chat_media_requests;
begin
 if p_id is null or p_user_id is null or p_action is null or p_action not in ('transcribe','image') or p_hash is null or p_hash !~ '^[0-9a-f]{64}$' or not exists(select 1 from auth.users where id=p_user_id) then raise exception 'CHAT_MEDIA_INVALID_REQUEST' using errcode='22023';end if;
 -- Every edge worker for the account shares one transaction lock for both actions.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('chat-media:'||p_user_id::text,0));
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('ai-photo:'||p_user_id::text,0));
 select * into existing from private.chat_media_requests where user_id=p_user_id and id=p_id for update;
 if found then
  if existing.request_hash<>p_hash or existing.action<>p_action then raise exception 'CHAT_MEDIA_REQUEST_CONFLICT' using errcode='22023';end if;
  if existing.status='processing' and existing.created_at<now()-interval '90 seconds' then
   update private.chat_media_requests set status='failed',updated_at=now() where user_id=p_user_id and id=p_id;
   existing.status:='failed';
  end if;
  return jsonb_build_object('created',false,'status',existing.status);
 end if;
 if (select count(*) from private.chat_media_requests where user_id=p_user_id and created_at>now()-interval '1 minute')>=6
 or (select count(*) from private.chat_media_requests where user_id=p_user_id and created_at>now()-interval '24 hours')>=60
 or (p_action='image' and (select count(*) from private.chat_media_requests where user_id=p_user_id and action='image' and created_at>now()-interval '24 hours')
  +(select count(*) from private.food_photo_requests where user_id=p_user_id and created_at>now()-interval '24 hours')>=10) then raise exception 'CHAT_MEDIA_RATE_LIMIT' using errcode='P0001';end if;
 insert into private.chat_media_requests(user_id,id,action,request_hash) values(p_user_id,p_id,p_action,p_hash);
 return jsonb_build_object('created',true,'status','processing');
end $$;
commit;

begin;
-- Only operational request metadata is persisted: no audio, image, question or reply.
create table private.chat_media_requests (
 user_id uuid not null references auth.users(id) on delete cascade,
 id uuid not null,
 action text not null check(action in ('transcribe','image')),
 request_hash text not null check(request_hash ~ '^[0-9a-f]{64}$'),
 status text not null default 'processing' check(status in ('processing','completed','failed')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 primary key(user_id,id)
);
create index chat_media_requests_owner_created on private.chat_media_requests(user_id,created_at desc);
alter table private.chat_media_requests enable row level security;
revoke all on private.chat_media_requests from public,anon,authenticated,service_role;
grant select,insert,update,delete on private.chat_media_requests to service_role;
grant usage on schema private to service_role;

create function private.reserve_chat_media_request(p_id uuid,p_user_id uuid,p_action text,p_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare existing private.chat_media_requests;
begin
 if p_id is null or p_user_id is null or p_action is null or p_action not in ('transcribe','image') or p_hash is null or p_hash !~ '^[0-9a-f]{64}$' or not exists(select 1 from auth.users where id=p_user_id) then raise exception 'CHAT_MEDIA_INVALID_REQUEST' using errcode='22023';end if;
 -- Every edge worker for the account shares one transaction lock for both actions.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('chat-media:'||p_user_id::text,0));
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
 or (p_action='image' and (select count(*) from private.chat_media_requests where user_id=p_user_id and action='image' and created_at>now()-interval '24 hours')>=15) then raise exception 'CHAT_MEDIA_RATE_LIMIT' using errcode='P0001';end if;
 insert into private.chat_media_requests(user_id,id,action,request_hash) values(p_user_id,p_id,p_action,p_hash);
 return jsonb_build_object('created',true,'status','processing');
end $$;
create function public.reserve_chat_media_request(p_id uuid,p_user_id uuid,p_action text,p_hash text)
returns jsonb language sql security invoker set search_path='' as $$ select private.reserve_chat_media_request(p_id,p_user_id,p_action,p_hash) $$;

create function private.complete_chat_media_request(p_id uuid,p_user_id uuid,p_status text)
returns void language plpgsql security definer set search_path='' as $$
declare existing private.chat_media_requests;
begin
 if p_status is null or p_status not in ('completed','failed') then raise exception 'CHAT_MEDIA_INVALID_COMPLETION' using errcode='22023';end if;
 select * into existing from private.chat_media_requests where user_id=p_user_id and id=p_id for update;
 if not found then raise exception 'CHAT_MEDIA_REQUEST_NOT_FOUND' using errcode='22023';end if;
 if existing.status=p_status then return;end if;
 if existing.status<>'processing' then raise exception 'CHAT_MEDIA_REQUEST_FINISHED' using errcode='40001';end if;
 update private.chat_media_requests set status=p_status,updated_at=now() where user_id=p_user_id and id=p_id;
end $$;
create function public.complete_chat_media_request(p_id uuid,p_user_id uuid,p_status text)
returns void language sql security invoker set search_path='' as $$ select private.complete_chat_media_request(p_id,p_user_id,p_status) $$;
revoke all on function private.reserve_chat_media_request(uuid,uuid,text,text),private.complete_chat_media_request(uuid,uuid,text),public.reserve_chat_media_request(uuid,uuid,text,text),public.complete_chat_media_request(uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function private.reserve_chat_media_request(uuid,uuid,text,text),private.complete_chat_media_request(uuid,uuid,text),public.reserve_chat_media_request(uuid,uuid,text,text),public.complete_chat_media_request(uuid,uuid,text) to service_role;
commit;

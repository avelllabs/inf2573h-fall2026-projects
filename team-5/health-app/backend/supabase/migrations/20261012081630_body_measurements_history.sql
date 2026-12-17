begin;
create table public.body_records (
 id uuid primary key,user_id uuid not null references auth.users(id) on delete cascade,
 local_date date not null check(local_date between '1900-01-01' and '2100-12-31'),
 weight_kg numeric check(weight_kg between 10 and 500 and round(weight_kg,2)=weight_kg),
 height_cm numeric check(height_cm between 50 and 250 and round(height_cm,2)=height_cm),
 waist_cm numeric check(waist_cm between 10 and 300 and round(waist_cm,2)=waist_cm),
 hip_cm numeric check(hip_cm between 10 and 300 and round(hip_cm,2)=hip_cm),
 chest_cm numeric check(chest_cm between 10 and 300 and round(chest_cm,2)=chest_cm),
 upper_arm_cm numeric check(upper_arm_cm between 5 and 150 and round(upper_arm_cm,2)=upper_arm_cm),
 thigh_cm numeric check(thigh_cm between 5 and 200 and round(thigh_cm,2)=thigh_cm),
 age_years integer check(age_years between 0 and 120),note text not null check(length(note)<=2000),source text not null check(source in ('manual','chat')),
 bmi numeric generated always as(case when weight_kg is not null and height_cm is not null then round(weight_kg/(height_cm*height_cm)*10000,1) else null end) stored,
 created_at timestamptz not null default now(),deleted_at timestamptz,
 check(num_nonnulls(weight_kg,height_cm,waist_cm,hip_cm,chest_cm,upper_arm_cm,thigh_cm)>0)
);
create index body_records_owner_date on public.body_records(user_id,local_date desc,created_at desc,id) where deleted_at is null;
alter table public.body_records enable row level security;
revoke all on public.body_records from public,anon,authenticated,service_role;
grant select on public.body_records to authenticated;
create policy body_records_owned on public.body_records for select to authenticated using(user_id=(select auth.uid()) and not coalesce((nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'is_anonymous')::boolean,false));
create function private.save_body_record(p_id uuid,p_local_date date,p_weight_kg numeric,p_height_cm numeric,p_waist_cm numeric,p_hip_cm numeric,p_chest_cm numeric,p_upper_arm_cm numeric,p_thigh_cm numeric,p_age_years integer,p_note text,p_source text) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=private.nutrition_user();r public.body_records;
begin
 if p_id is null or p_local_date is null or p_local_date not between '1900-01-01'::date and '2100-12-31'::date or p_note is null or length(p_note)>2000 or p_source is null or p_source not in ('manual','chat') or num_nonnulls(p_weight_kg,p_height_cm,p_waist_cm,p_hip_cm,p_chest_cm,p_upper_arm_cm,p_thigh_cm)=0 then raise exception 'Invalid body record' using errcode='22023';end if;
 if (p_weight_kg is not null and (p_weight_kg not between 10 and 500 or round(p_weight_kg,2)<>p_weight_kg)) or (p_height_cm is not null and (p_height_cm not between 50 and 250 or round(p_height_cm,2)<>p_height_cm)) or (p_waist_cm is not null and (p_waist_cm not between 10 and 300 or round(p_waist_cm,2)<>p_waist_cm)) or (p_hip_cm is not null and (p_hip_cm not between 10 and 300 or round(p_hip_cm,2)<>p_hip_cm)) or (p_chest_cm is not null and (p_chest_cm not between 10 and 300 or round(p_chest_cm,2)<>p_chest_cm)) or (p_upper_arm_cm is not null and (p_upper_arm_cm not between 5 and 150 or round(p_upper_arm_cm,2)<>p_upper_arm_cm)) or (p_thigh_cm is not null and (p_thigh_cm not between 5 and 200 or round(p_thigh_cm,2)<>p_thigh_cm)) or (p_age_years is not null and p_age_years not between 0 and 120) then raise exception 'Invalid body measurement' using errcode='22023';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('body-record:'||p_id::text,0));
 select * into r from public.body_records where id=p_id;
 if found then
  if r.user_id=uid and r.deleted_at is null and r.local_date=p_local_date and r.weight_kg is not distinct from p_weight_kg and r.height_cm is not distinct from p_height_cm and r.waist_cm is not distinct from p_waist_cm and r.hip_cm is not distinct from p_hip_cm and r.chest_cm is not distinct from p_chest_cm and r.upper_arm_cm is not distinct from p_upper_arm_cm and r.thigh_cm is not distinct from p_thigh_cm and r.age_years is not distinct from p_age_years and r.note=p_note and r.source=p_source then return to_jsonb(r);end if;
  raise exception 'Body record submission conflict' using errcode='40001';
 end if;
 insert into public.body_records(id,user_id,local_date,weight_kg,height_cm,waist_cm,hip_cm,chest_cm,upper_arm_cm,thigh_cm,age_years,note,source) values(p_id,uid,p_local_date,p_weight_kg,p_height_cm,p_waist_cm,p_hip_cm,p_chest_cm,p_upper_arm_cm,p_thigh_cm,p_age_years,p_note,p_source) returning * into r;
 return to_jsonb(r);
end $$;
create function private.delete_body_record(p_id uuid) returns void language plpgsql security definer set search_path='' as $$
declare uid uuid:=private.nutrition_user();begin
 update public.body_records set deleted_at=coalesce(deleted_at,now()) where id=p_id and user_id=uid;
 if not found then raise exception 'Body record unavailable' using errcode='42501';end if;
end $$;
create function public.save_body_record(p_id uuid,p_local_date date,p_weight_kg numeric,p_height_cm numeric,p_waist_cm numeric,p_hip_cm numeric,p_chest_cm numeric,p_upper_arm_cm numeric,p_thigh_cm numeric,p_age_years integer,p_note text,p_source text) returns jsonb language sql security invoker set search_path='' as $$ select private.save_body_record(p_id,p_local_date,p_weight_kg,p_height_cm,p_waist_cm,p_hip_cm,p_chest_cm,p_upper_arm_cm,p_thigh_cm,p_age_years,p_note,p_source) $$;
create function public.delete_body_record(p_id uuid) returns void language sql security invoker set search_path='' as $$ select private.delete_body_record(p_id) $$;
revoke all on function private.save_body_record(uuid,date,numeric,numeric,numeric,numeric,numeric,numeric,numeric,integer,text,text),public.save_body_record(uuid,date,numeric,numeric,numeric,numeric,numeric,numeric,numeric,integer,text,text),private.delete_body_record(uuid),public.delete_body_record(uuid) from public,anon,authenticated,service_role;
grant execute on function private.save_body_record(uuid,date,numeric,numeric,numeric,numeric,numeric,numeric,numeric,integer,text,text),public.save_body_record(uuid,date,numeric,numeric,numeric,numeric,numeric,numeric,numeric,integer,text,text),private.delete_body_record(uuid),public.delete_body_record(uuid) to authenticated;
-- Request metadata only: no images, user context, model replies or nutrition results.
create table private.body_advice_requests (
 user_id uuid not null references auth.users(id) on delete cascade,
 id uuid not null,
 request_hash text not null check(request_hash ~ '^[0-9a-f]{64}$'),
 status text not null default 'processing' check(status in ('processing','completed','failed')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 primary key(user_id,id)
);
create index body_advice_requests_owner_created on private.body_advice_requests(user_id,created_at desc);
alter table private.body_advice_requests enable row level security;
revoke all on private.body_advice_requests from public,anon,authenticated;
grant all on private.body_advice_requests to service_role;
grant usage on schema private to service_role;

create function private.reserve_body_advice_request(p_id uuid,p_user_id uuid,p_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare existing private.body_advice_requests;
begin
 if p_id is null or p_user_id is null or p_hash is null or p_hash !~ '^[0-9a-f]{64}$' or not exists(select 1 from auth.users where id=p_user_id) then raise exception 'BODY_INVALID_REQUEST' using errcode='22023'; end if;
 -- Shared lock makes quota check + insertion atomic even across edge workers.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('body-advice:'||p_user_id::text,0));
 select * into existing from private.body_advice_requests where user_id=p_user_id and id=p_id for update;
 if found then
  if existing.request_hash<>p_hash then raise exception 'BODY_REQUEST_CONFLICT' using errcode='22023'; end if;
  if existing.status='processing' and existing.created_at<now()-interval '90 seconds' then
   update private.body_advice_requests set status='failed',updated_at=now() where user_id=p_user_id and id=p_id;
   existing.status:='failed';
  end if;
  return jsonb_build_object('created',false,'status',existing.status);
 end if;
 if (select count(*) from private.body_advice_requests where user_id=p_user_id and created_at>now()-interval '1 minute')>=2
 or (select count(*) from private.body_advice_requests where user_id=p_user_id and created_at>now()-interval '24 hours')>=8 then raise exception 'BODY_RATE_LIMIT' using errcode='P0001'; end if;
 insert into private.body_advice_requests(user_id,id,request_hash) values(p_user_id,p_id,p_hash);
 return jsonb_build_object('created',true,'status','processing');
end $$;
create function public.reserve_body_advice_request(p_id uuid,p_user_id uuid,p_hash text)
returns jsonb language sql security invoker set search_path='' as $$ select private.reserve_body_advice_request(p_id,p_user_id,p_hash) $$;

create function private.complete_body_advice_request(p_id uuid,p_user_id uuid,p_status text)
returns void language plpgsql security definer set search_path='' as $$
declare existing private.body_advice_requests;
begin
 if p_status is null or p_status not in ('completed','failed') then raise exception 'BODY_INVALID_COMPLETION' using errcode='22023'; end if;
 select * into existing from private.body_advice_requests where user_id=p_user_id and id=p_id for update;
 if not found then raise exception 'BODY_REQUEST_NOT_FOUND' using errcode='22023'; end if;
 if existing.status=p_status then return; end if;
 if existing.status<>'processing' then raise exception 'BODY_REQUEST_FINISHED' using errcode='40001'; end if;
 update private.body_advice_requests set status=p_status,updated_at=now() where user_id=p_user_id and id=p_id;
end $$;
create function public.complete_body_advice_request(p_id uuid,p_user_id uuid,p_status text)
returns void language sql security invoker set search_path='' as $$ select private.complete_body_advice_request(p_id,p_user_id,p_status) $$;
revoke all on function private.reserve_body_advice_request(uuid,uuid,text),private.complete_body_advice_request(uuid,uuid,text),public.reserve_body_advice_request(uuid,uuid,text),public.complete_body_advice_request(uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function private.reserve_body_advice_request(uuid,uuid,text),private.complete_body_advice_request(uuid,uuid,text),public.reserve_body_advice_request(uuid,uuid,text),public.complete_body_advice_request(uuid,uuid,text) to service_role;




commit;

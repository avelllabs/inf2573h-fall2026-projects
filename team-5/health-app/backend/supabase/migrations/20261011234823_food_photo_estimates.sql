begin;

-- Request metadata only: no images, user context, model replies or nutrition results.
create table private.food_photo_requests (
 user_id uuid not null references auth.users(id) on delete cascade,
 id uuid not null,
 request_hash text not null check(request_hash ~ '^[0-9a-f]{64}$'),
 status text not null default 'processing' check(status in ('processing','completed','failed')),
 result_kind text check(result_kind in ('estimated','not_food','uncertain')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 primary key(user_id,id),
 check((status='completed' and result_kind is not null) or (status<>'completed' and result_kind is null))
);
create index food_photo_requests_owner_created on private.food_photo_requests(user_id,created_at desc);
alter table private.food_photo_requests enable row level security;
revoke all on private.food_photo_requests from public,anon,authenticated;
grant all on private.food_photo_requests to service_role;
grant usage on schema private to service_role;

create function private.reserve_food_photo_request(p_id uuid,p_user_id uuid,p_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare existing private.food_photo_requests;
begin
 if p_id is null or p_user_id is null or p_hash is null or p_hash !~ '^[0-9a-f]{64}$' or not exists(select 1 from auth.users where id=p_user_id) then raise exception 'PHOTO_INVALID_REQUEST' using errcode='22023'; end if;
 -- Shared lock makes quota check + insertion atomic even across edge workers.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('food-photo:'||p_user_id::text,0));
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
 or (select count(*) from private.food_photo_requests where user_id=p_user_id and created_at>now()-interval '24 hours')>=8 then raise exception 'PHOTO_RATE_LIMIT' using errcode='P0001'; end if;
 insert into private.food_photo_requests(user_id,id,request_hash) values(p_user_id,p_id,p_hash);
 return jsonb_build_object('created',true,'status','processing');
end $$;
create function public.reserve_food_photo_request(p_id uuid,p_user_id uuid,p_hash text)
returns jsonb language sql security invoker set search_path='' as $$ select private.reserve_food_photo_request(p_id,p_user_id,p_hash) $$;

create function private.complete_food_photo_request(p_id uuid,p_user_id uuid,p_status text,p_result_kind text)
returns void language plpgsql security definer set search_path='' as $$
declare existing private.food_photo_requests;
begin
 if p_status is null or p_status not in ('completed','failed') or (p_status='completed' and (p_result_kind is null or p_result_kind not in ('estimated','not_food','uncertain'))) or (p_status='failed' and p_result_kind is not null) then raise exception 'PHOTO_INVALID_COMPLETION' using errcode='22023'; end if;
 select * into existing from private.food_photo_requests where user_id=p_user_id and id=p_id for update;
 if not found then raise exception 'PHOTO_REQUEST_NOT_FOUND' using errcode='22023'; end if;
 if existing.status=p_status and existing.result_kind is not distinct from p_result_kind then return; end if;
 if existing.status<>'processing' then raise exception 'PHOTO_REQUEST_FINISHED' using errcode='40001'; end if;
 update private.food_photo_requests set status=p_status,result_kind=p_result_kind,updated_at=now() where user_id=p_user_id and id=p_id;
end $$;
create function public.complete_food_photo_request(p_id uuid,p_user_id uuid,p_status text,p_result_kind text)
returns void language sql security invoker set search_path='' as $$ select private.complete_food_photo_request(p_id,p_user_id,p_status,p_result_kind) $$;
revoke all on function private.reserve_food_photo_request(uuid,uuid,text),private.complete_food_photo_request(uuid,uuid,text,text),public.reserve_food_photo_request(uuid,uuid,text),public.complete_food_photo_request(uuid,uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function private.reserve_food_photo_request(uuid,uuid,text),private.complete_food_photo_request(uuid,uuid,text,text),public.reserve_food_photo_request(uuid,uuid,text),public.complete_food_photo_request(uuid,uuid,text,text) to service_role;

alter table public.meals
 add column nutrition_source text not null default 'manual' check(nutrition_source in ('manual','photo_estimate')),
 add column estimated_kcal_low numeric,
 add column estimated_kcal_high numeric,
 add column portion_note text,
 add column photo_request_id uuid,
 add constraint meal_photo_provenance check(
  (nutrition_source='manual' and estimated_kcal_low is null and estimated_kcal_high is null and portion_note is null and photo_request_id is null)
  or (nutrition_source='photo_estimate' and source='photo_confirmed' and photo_request_id is not null and estimated_kcal_low is not null and estimated_kcal_high is not null and estimated_kcal_low>=0 and estimated_kcal_high<=20000 and estimated_kcal_low<estimated_kcal_high and portion_note is not null and length(portion_note)<=1000)
 );
create unique index meals_photo_request_once on public.meals(user_id,photo_request_id) where photo_request_id is not null;

-- Privileged only to attach provenance after the existing meal RPC; ownership is checked first.
create function private.log_photo_meal(p_id uuid,p_request_id uuid,p_name text,p_kcal numeric,p_protein_g numeric,p_carbs_g numeric,p_fat_g numeric,p_kcal_low numeric,p_kcal_high numeric,p_portion_note text,p_confirmed boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); request private.food_photo_requests; receipt public.meals;
begin
 if uid is null or coalesce((nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'is_anonymous')::boolean,false) then raise exception 'Sign in required' using errcode='42501'; end if;
 if p_confirmed is distinct from true then raise exception 'Explicit confirmation required' using errcode='22023'; end if;
 if p_id is null or p_request_id is null or p_name is null or length(p_name)>160 or length(btrim(p_name))<1 or p_portion_note is null or length(p_portion_note)>1000
 or p_kcal is null or not(p_kcal between 0 and 20000) or p_protein_g is null or not(p_protein_g between 0 and 2000) or p_carbs_g is null or not(p_carbs_g between 0 and 2000) or p_fat_g is null or not(p_fat_g between 0 and 2000)
 or p_kcal_low is null or p_kcal_high is null or not(p_kcal_low between 0 and 20000) or not(p_kcal_high between 0 and 20000) or p_kcal_low>=p_kcal_high then raise exception 'Invalid confirmed estimate' using errcode='22023'; end if;
 p_name:=btrim(p_name); p_portion_note:=btrim(p_portion_note);
 select * into request from private.food_photo_requests where user_id=uid and id=p_request_id for update;
 if not found or request.status<>'completed' or request.result_kind<>'estimated' then raise exception 'Photo estimate unavailable' using errcode='42501'; end if;
 select * into receipt from public.meals where id=p_id;
 if found then
  if receipt.user_id=uid and receipt.nutrition_source='photo_estimate' and receipt.photo_request_id=p_request_id and receipt.name=p_name and receipt.kcal=p_kcal and receipt.protein_g=p_protein_g and receipt.carbs_g=p_carbs_g and receipt.fat_g=p_fat_g and receipt.estimated_kcal_low=p_kcal_low and receipt.estimated_kcal_high=p_kcal_high and receipt.portion_note=p_portion_note then return to_jsonb(receipt); end if;
  raise exception 'Meal submission conflict' using errcode='40001';
 end if;
 if exists(select 1 from public.meals where user_id=uid and photo_request_id=p_request_id) then raise exception 'Photo estimate already logged' using errcode='40001'; end if;
 perform public.log_meal(p_id,p_name,p_kcal,p_protein_g,p_carbs_g,p_fat_g);
 update public.meals set source='photo_confirmed',nutrition_source='photo_estimate',estimated_kcal_low=p_kcal_low,estimated_kcal_high=p_kcal_high,portion_note=p_portion_note,photo_request_id=p_request_id where id=p_id and user_id=uid returning * into receipt;
 return to_jsonb(receipt);
end $$;
create function public.log_photo_meal(p_id uuid,p_request_id uuid,p_name text,p_kcal numeric,p_protein_g numeric,p_carbs_g numeric,p_fat_g numeric,p_kcal_low numeric,p_kcal_high numeric,p_portion_note text,p_confirmed boolean)
returns jsonb language sql security invoker set search_path='' as $$ select private.log_photo_meal(p_id,p_request_id,p_name,p_kcal,p_protein_g,p_carbs_g,p_fat_g,p_kcal_low,p_kcal_high,p_portion_note,p_confirmed) $$;
revoke all on function private.log_photo_meal(uuid,uuid,text,numeric,numeric,numeric,numeric,numeric,numeric,text,boolean),public.log_photo_meal(uuid,uuid,text,numeric,numeric,numeric,numeric,numeric,numeric,text,boolean) from public,anon,authenticated,service_role;
grant execute on function private.log_photo_meal(uuid,uuid,text,numeric,numeric,numeric,numeric,numeric,numeric,text,boolean),public.log_photo_meal(uuid,uuid,text,numeric,numeric,numeric,numeric,numeric,numeric,text,boolean) to authenticated;
commit;

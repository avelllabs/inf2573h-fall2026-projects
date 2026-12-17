begin;

-- Consent is an owner-controlled preference, never an identity/authorization claim.
-- Strictly parse the deployed text carrier without accepting duplicate/truncated sections.
create function private.health_profile_section(p_raw text) returns jsonb
language plpgsql immutable set search_path='' as $$
declare raw text:=replace(coalesce(p_raw,''),E'\r\n',E'\n');
 start_tag constant text:='--- Forme onboarding v1 ---'; end_tag constant text:='--- End Forme onboarding ---';
 start_at integer; end_at integer; line text; split_at integer; label text; value jsonb; fields jsonb:='{}'; prefix text;
begin
 start_at:=strpos(raw,start_tag); end_at:=strpos(raw,end_tag);
 if start_at=0 and end_at=0 then return jsonb_build_object('valid',true,'prefix',raw,'fields',fields); end if;
 if start_at=0 or end_at=0 or end_at<=start_at
  or strpos(raw,'--- Forme onboarding')<>start_at or strpos(raw,'--- End Forme onboarding')<>end_at
  or strpos(substr(raw,start_at+length(start_tag)),'--- Forme onboarding')>0
  or strpos(substr(raw,end_at+length(end_tag)),'--- End Forme onboarding')>0
  or strpos(substr(raw,start_at+length(start_tag)),start_tag)>0
  or strpos(substr(raw,end_at+length(end_tag)),end_tag)>0
  or substr(raw,start_at+length(start_tag),1)<>E'\n'
  or substr(raw,end_at-1,1)<>E'\n' then
  return jsonb_build_object('valid',false,'raw',raw,'fields','{}'::jsonb);
 end if;
 prefix:=btrim(concat_ws(E'\n',nullif(rtrim(left(raw,start_at-1),E'\n'),''),nullif(ltrim(substr(raw,end_at+length(end_tag)),E'\n'),'')),E'\n');
 foreach line in array string_to_array(substr(raw,start_at+length(start_tag)+1,end_at-start_at-length(start_tag)-2),E'\n') loop
  if line='' then continue; end if;
  split_at:=strpos(line,': '); if split_at<=1 then return jsonb_build_object('valid',false,'raw',raw,'fields','{}'::jsonb); end if;
  label:=left(line,split_at-1);
  if fields?label then return jsonb_build_object('valid',false,'raw',raw,'fields','{}'::jsonb); end if;
  begin value:=substr(line,split_at+2)::jsonb;
  exception when invalid_text_representation then return jsonb_build_object('valid',false,'raw',raw,'fields','{}'::jsonb); end;
  if jsonb_typeof(value)<>'string' then return jsonb_build_object('valid',false,'raw',raw,'fields','{}'::jsonb); end if;
  fields:=fields||jsonb_build_object(label,value);
 end loop;
 return jsonb_build_object('valid',true,'prefix',prefix,'fields',fields);
end $$;

create function private.health_storage_allowed(p_considerations text) returns boolean
language sql immutable set search_path='' as $$
 select coalesce((s->>'valid')::boolean and s->'fields'->>'Terms version'='2026-12-02'
  and s->'fields'->>'Optional health storage'='Yes',false)
 from (select private.health_profile_section(p_considerations) s) parsed;
$$;

-- Compare health-bearing leaves, allowing unchanged legacy facts and removal while off.
create function private.health_value_added(p_old jsonb,p_new jsonb) returns boolean
language plpgsql immutable set search_path='' as $$
declare item record;
begin
 if p_new is null or p_new in ('null'::jsonb,'""'::jsonb,'false'::jsonb) or p_new is not distinct from p_old then return false; end if;
 if jsonb_typeof(p_new)='object' then
  for item in select key,value from jsonb_each(p_new) loop
   if private.health_value_added(p_old->item.key,item.value) then return true; end if;
  end loop;
  return false;
 end if;
 return true;
end $$;

create function private.optional_profile_health(p_profile jsonb) returns jsonb
language plpgsql immutable set search_path='' as $$
declare considerations jsonb:=private.health_profile_section(p_profile->>'considerations');
 experience jsonb:=private.health_profile_section(p_profile->>'experience');
 allergies jsonb:=private.health_profile_section(p_profile->>'allergies');
begin
 if (considerations->>'valid')::boolean then
  considerations:=jsonb_build_object('prefix',considerations->'prefix','fields',(considerations->'fields')-
   array['Terms version','Optional health storage','Optional health AI context','Adult eligibility','Profile use acknowledged']);
 end if;
 if (experience->>'valid')::boolean then
  experience:=jsonb_build_object('fields',(experience->'fields')-
   array['Recent active days per week','Daily movement','Exercise demo presenter (visual preference only)']);
 end if;
 return jsonb_build_object('considerations',considerations,'experience',experience,'allergies',allergies,
  'sleep_target_hours',p_profile->'sleep_target_hours','usual_bedtime',p_profile->'usual_bedtime','usual_wake_time',p_profile->'usual_wake_time');
end $$;

create function private.privacy_owner() returns uuid
language plpgsql stable security definer set search_path='' as $$
declare uid uuid:=auth.uid();
begin
 if uid is null or coalesce((nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'is_anonymous')::boolean,false)
  or not exists(select 1 from auth.users where id=uid) then
  raise exception 'Sign in required' using errcode='42501';
 end if;
 return uid;
end $$;

-- Only identifiers survive physical deletion, so a delayed save cannot resurrect facts.
create table private.deleted_body_records (
 id uuid primary key,user_id uuid not null references auth.users(id) on delete cascade,deleted_at timestamptz not null default now()
);
alter table private.deleted_body_records enable row level security;
revoke all on private.deleted_body_records from public,anon,authenticated,service_role;

create function private.guard_optional_health_write() returns trigger
language plpgsql security definer set search_path='' as $$
declare before_row jsonb:=case when tg_op='UPDATE' then to_jsonb(old) else '{}'::jsonb end;
 after_row jsonb:=to_jsonb(new); profile public.wellness_profiles; added boolean; uid uuid;
begin
 -- Reuse the context lock already acquired by profile and workout operations.
 -- A write that wins the lock finishes before withdrawal; a later write rereads off.
 perform pg_advisory_xact_lock(hashtextextended('form-coach-context:'||new.user_id::text,0));
 if tg_table_name='body_records' and exists(select 1 from private.deleted_body_records where id=(after_row->>'id')::uuid) then
  raise exception 'Body record submission conflict' using errcode='40001';
 end if;
 select * into profile from public.wellness_profiles where user_id=new.user_id;
 if tg_table_name='wellness_profiles' then
  -- The existing patch RPC uses INSERT ON CONFLICT UPDATE. Validate its complete
  -- resulting UPDATE, not the partial attempted INSERT with omitted null fields.
  if tg_op='INSERT' and profile.user_id is not null then return new; end if;
  added:=private.health_value_added(private.optional_profile_health(before_row),private.optional_profile_health(after_row));
  if not added or private.health_storage_allowed(new.considerations) then return new; end if;
 elsif tg_table_name='sleep_records' then
  if tg_op='INSERT' then select to_jsonb(s) into before_row from public.sleep_records s where s.user_id=new.user_id and s.local_date=new.local_date; end if;
  added:=private.health_value_added(jsonb_build_object('hours',before_row->'hours','quality',before_row->'quality'),jsonb_build_object('hours',new.hours,'quality',new.quality));
 elsif tg_table_name='check_ins' then
  if tg_op='INSERT' then select to_jsonb(c) into before_row from public.check_ins c where c.user_id=new.user_id and c.day=new.day; end if;
  added:=private.health_value_added(before_row->'energy',to_jsonb(new.energy));
 elsif tg_table_name='workout_sessions' then
  added:=private.health_value_added(jsonb_build_object('body_mass_kg',before_row->'body_mass_kg','energy_reference_confirmed',before_row->'energy_reference_confirmed'),
   jsonb_build_object('body_mass_kg',new.body_mass_kg,'energy_reference_confirmed',new.energy_reference_confirmed));
 else
  added:=private.health_value_added(before_row-array['id','user_id','created_at','deleted_at','bmi'],after_row-array['id','user_id','created_at','deleted_at','bmi']);
 end if;
 if not coalesce(added,false) then return new; end if;
 uid:=private.privacy_owner();
 if uid is distinct from new.user_id then raise exception 'Sign in required' using errcode='42501'; end if;
 if tg_table_name='wellness_profiles' or not private.health_storage_allowed(profile.considerations) then
  raise exception 'HEALTH_STORAGE_CONSENT_REQUIRED' using errcode='42501',hint='Enable optional health storage in Privacy & data before saving new body or health details.';
 end if;
 return new;
end $$;

create trigger a_health_privacy_guard before insert or update on public.wellness_profiles for each row execute function private.guard_optional_health_write();
create trigger a_health_privacy_guard before insert or update on public.body_records for each row execute function private.guard_optional_health_write();
create trigger a_health_privacy_guard before insert or update on public.sleep_records for each row execute function private.guard_optional_health_write();
create trigger a_health_privacy_guard before insert or update on public.check_ins for each row execute function private.guard_optional_health_write();
create trigger a_health_privacy_guard before insert or update on public.workout_sessions for each row execute function private.guard_optional_health_write();

create or replace function private.delete_body_record(p_id uuid) returns void
language plpgsql security definer set search_path='' as $$
declare uid uuid:=private.privacy_owner();
begin
 perform pg_advisory_xact_lock(hashtextextended('body-record:'||p_id::text,0));
 if exists(select 1 from private.deleted_body_records where id=p_id and user_id=uid) then return; end if;
 if not exists(select 1 from public.body_records where id=p_id and user_id=uid) then raise exception 'Body record unavailable' using errcode='42501'; end if;
 insert into private.deleted_body_records(id,user_id) values(p_id,uid);
 delete from public.body_records where id=p_id and user_id=uid;
end $$;
alter policy body_records_owned on public.body_records using(user_id=(select auth.uid()) and deleted_at is null
 and not coalesce((nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'is_anonymous')::boolean,false));

-- Explicit table/column allowlist: future columns and private operational tables
-- cannot silently enter an export. Each page is owner bound and <= 512 KiB of rows.
create function private.export_account_data(p_cursor jsonb default null,p_limit integer default 100) returns jsonb
language plpgsql security definer set search_path='' as $$
declare uid uuid:=private.privacy_owner(); specs jsonb:='[
 ["wellness_profiles","user_id::text","user_id,goal,experience,available_minutes,equipment,diet_preferences,allergies,considerations,plan_period,assistant_name,sleep_target_hours,onboarding_completed_at,updated_at,cuisine_preferences,meals_per_day,usual_bedtime,usual_wake_time"],
 ["body_records","id::text","id,user_id,local_date,weight_kg,height_cm,waist_cm,hip_cm,chest_cm,upper_arm_cm,thigh_cm,age_years,note,source,bmi,created_at,deleted_at"],
 ["sleep_records","id::text","id,user_id,local_date,hours,quality,created_at,updated_at"],
 ["check_ins","day::text","user_id,day,energy"],
 ["plans","id::text","id,user_id,kind,title,instructions,version,updated_at,structured_payload,deleted_at"],
 ["plan_versions","plan_id::text||'':''||version::text","plan_id,version,user_id,title,kind,instructions,created_at,structured_payload"],
 ["plan_item_schedule","plan_id::text||'':''||plan_version::text||'':''||item_index::text","plan_id,plan_version,item_index,user_id,local_date"],
 ["plan_progress","id::text","id,user_id,plan_id,plan_version,item_index,item_label,status,local_date,created_at,updated_at"],
 ["workout_routines","id::text","id,user_id,title,note,version,exercises,deleted_at,created_at,updated_at"],
 ["workout_routine_versions","routine_id::text||'':''||version::text","routine_id,version,user_id,title,note,exercises,created_at"],
 ["workout_sessions","id::text","id,user_id,routine_id,routine_version,plan_id,plan_version,title,note,started_at,finished_at,active_seconds,body_mass_kg,energy_reference_confirmed,exercises,summary,activity_id,created_at,plan_item_map,plan_local_date,plan_progress_sync"],
 ["workout_feedback","event_id::text","event_id,user_id,session_id,exercise_row_id,set_id,exercise_id,catalog_version,feedback,created_at"],
 ["activities","id::text","id,user_id,name,minutes,logged_at"],
 ["meals","id::text","id,user_id,name,kcal,protein_g,carbs_g,fat_g,source,logged_at,nutrition_source,estimated_kcal_low,estimated_kcal_high,portion_note,photo_request_id"],
 ["food_entries","id::text","id,user_id,local_date,meal_slot,quantity,unit,facts,nutrients,note,created_at,deleted_at"],
 ["custom_foods","id::text","id,user_id,facts,created_at"],
 ["nutrition_targets","user_id::text","user_id,kcal,protein_g,carbs_g,fat_g,source,rationale,version,updated_at"],
 ["nutrition_target_versions","version::text","user_id,version,snapshot,created_at"],
 ["shopping_batches","id::text","id,user_id,source_plan_id,source_plan_version,source_item_index,items,created_at"],
 ["shopping_items","id::text","id,batch_id,item_index,user_id,source_plan_id,source_plan_version,source_item_index,name,amount,unit,state,note,checked,deleted_at,created_at,updated_at"],
 ["coach_turns","id::text","id,user_id,focus_plan_id,user_message,assistant_message,status,proposal_id,error_code,created_at,updated_at,context_revision,current_draft"],
 ["coach_proposals","id::text","id,user_id,turn_id,summary,rationale,scope,changes,status,results,created_at,decided_at"],
 ["reward_ledger","id::text","id,user_id,kind,day,amount,created_at"]
 ]'::jsonb;
 index_no integer:=0; after_key text:=''; spec jsonb; row_data record; records jsonb:='[]'; item jsonb; next_cursor jsonb; more boolean:=false;
 sessions_available boolean:=to_regclass('public.coach_sessions') is not null;
begin
 -- The separately deployed conversation migration follows this migration. Keep
 -- earlier cursor ordinals stable and include only its explicitly reviewed fields.
 if sessions_available then
  specs:=jsonb_set(specs,'{20,2}',to_jsonb((specs->20->>2)||',session_id,deleted_at'));
  specs:=jsonb_set(specs,'{21,2}',to_jsonb((specs->21->>2)||',session_id'));
  specs:=specs||'[["coach_sessions","id::text","id,user_id,title,is_legacy,created_at,updated_at,deleted_at"]]'::jsonb;
 end if;
 if p_limit is null or p_limit not between 1 and 100 then raise exception 'Invalid export page size' using errcode='22023'; end if;
 if p_cursor is not null and p_cursor<>'null'::jsonb then
  if jsonb_typeof(p_cursor)<>'object' or (select count(*) from jsonb_object_keys(p_cursor))<>2
   or jsonb_typeof(p_cursor->'table') is distinct from 'number' or jsonb_typeof(p_cursor->'key') is distinct from 'string'
   or (p_cursor->>'table')!~'^[0-9]+$' or length(p_cursor->>'key')>200 then raise exception 'Invalid export cursor' using errcode='22023'; end if;
  index_no:=(p_cursor->>'table')::integer; after_key:=p_cursor->>'key';
  if index_no<0 or index_no>=jsonb_array_length(specs) then raise exception 'Invalid export cursor' using errcode='22023'; end if;
 end if;
 <<pages>>
 for i in index_no..jsonb_array_length(specs)-1 loop
  spec:=specs->i; next_cursor:=jsonb_build_object('table',i,'key',after_key);
  for row_data in execute format('select %s as export_key,to_jsonb(s) as data from (select %s from public.%I where user_id=$1 %s) s where (%s)>$2 order by (%s) limit $3',
   spec->>1,spec->>2,spec->>0,case when spec->>0='body_records' or (sessions_available and spec->>0 in ('coach_turns','coach_sessions')) then 'and deleted_at is null' else '' end,spec->>1,spec->>1)
   using uid,after_key,p_limit+1 loop
   item:=jsonb_build_object('table',spec->>0,'key',row_data.export_key,'data',row_data.data);
   if jsonb_array_length(records)>=p_limit or octet_length((records||jsonb_build_array(item))::text)>524288 then
    if records='[]'::jsonb then raise exception 'EXPORT_RECORD_TOO_LARGE' using errcode='54000'; end if;
    more:=true; exit pages;
   end if;
   records:=records||jsonb_build_array(item); next_cursor:=jsonb_build_object('table',i,'key',row_data.export_key);
  end loop;
  after_key:='';
 end loop;
 return jsonb_build_object('version',1,'generated_at',clock_timestamp(),'snapshot_consistent',false,'scope','public_business_data',
  'records',records,'next_cursor',case when more then next_cursor else null end,'complete',not more);
end $$;
create function public.export_account_data(p_cursor jsonb default null,p_limit integer default 100) returns jsonb
language sql security invoker set search_path='' as $$select private.export_account_data(p_cursor,p_limit)$$;

create function private.cleanup_product_analytics_outbox(p_limit integer default 1000) returns integer
language plpgsql security definer set search_path='' as $$
declare removed integer;
begin
 if p_limit is null or p_limit not between 1 and 10000 then raise exception 'Invalid cleanup batch size' using errcode='22023'; end if;
 with expired as (select event_id from private.product_analytics_outbox where created_at<now()-interval '7 days'
  order by created_at,event_id limit p_limit for update skip locked), deleted as (
  delete from private.product_analytics_outbox o using expired e where o.event_id=e.event_id returning 1
 ) select count(*)::integer into removed from deleted;
 return removed;
end $$;
create function public.cleanup_product_analytics_outbox(p_limit integer default 1000) returns integer
language sql security invoker set search_path='' as $$select private.cleanup_product_analytics_outbox(p_limit)$$;

revoke all on function private.health_profile_section(text),private.health_storage_allowed(text),private.health_value_added(jsonb,jsonb),private.optional_profile_health(jsonb),private.privacy_owner(),private.guard_optional_health_write(),private.export_account_data(jsonb,integer),public.export_account_data(jsonb,integer),private.cleanup_product_analytics_outbox(integer),public.cleanup_product_analytics_outbox(integer) from public,anon,authenticated,service_role;
grant execute on function private.export_account_data(jsonb,integer),public.export_account_data(jsonb,integer) to authenticated;
grant execute on function private.cleanup_product_analytics_outbox(integer),public.cleanup_product_analytics_outbox(integer) to service_role;

-- Local embedded PostgreSQL need not install Cron. Hosted rollout must verify this
-- named job exists (or schedule the service-only cleanup externally if unavailable).
do $$begin
 if to_regprocedure('cron.schedule(text,text,text)') is not null then
  perform cron.schedule('forme-analytics-outbox-retention','*/15 * * * *','select private.cleanup_product_analytics_outbox(10000)');
 end if;
end $$;
commit;

begin;

create function private.nutrition_user() returns uuid language plpgsql stable security invoker set search_path='' as $$
declare uid uuid:=auth.uid();
begin
 if uid is null or coalesce((nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'is_anonymous')::boolean,false) then raise exception 'Sign in required' using errcode='42501'; end if;
 return uid;
end $$;
revoke all on function private.nutrition_user() from public,anon,authenticated,service_role;

create function private.valid_nutrition_facts(v jsonb) returns boolean language plpgsql immutable security invoker set search_path='' as $$
declare s jsonb; n jsonb; p jsonb; k text; x numeric;
begin
 if v is null or jsonb_typeof(v) is distinct from 'object' or length(v::text)>16000 then return false; end if;
 if (select count(*) from jsonb_object_keys(v))<>10 or not v ?& array['schemaVersion','foodId','name','brand','barcode','serving','state','nutrients','source','notes'] or v->'schemaVersion' is distinct from '1'::jsonb then return false; end if;
 if jsonb_typeof(v->'name') is distinct from 'string' or length(btrim(v->>'name'))<1 or length(v->>'name')>240 or jsonb_typeof(v->'state') is distinct from 'string' or v->>'state' not in ('raw','cooked','as_sold','prepared','unspecified') then return false; end if;
 foreach k in array array['brand','notes'] loop
  if v->k<>'null'::jsonb and (jsonb_typeof(v->k) is distinct from 'string' or length(btrim(v->>k))<1 or length(v->>k)>(case when k='brand' then 160 else 2000 end)) then return false; end if;
 end loop;
 if v->'foodId'<>'null'::jsonb and (jsonb_typeof(v->'foodId') is distinct from 'string' or v->>'foodId' !~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,159}$') then return false; end if;
 if v->'barcode'<>'null'::jsonb and (jsonb_typeof(v->'barcode') is distinct from 'string' or v->>'barcode' !~ '^(\d{8}|\d{12}|\d{13}|\d{14})$') then return false; end if;
 s:=v->'serving';n:=v->'nutrients';p:=v->'source';
 if jsonb_typeof(s) is distinct from 'object' or jsonb_typeof(n) is distinct from 'object' or jsonb_typeof(p) is distinct from 'object' then return false; end if;
 if (select count(*) from jsonb_object_keys(s))<>3 or not s ?& array['amount','unit','household'] or jsonb_typeof(s->'amount') is distinct from 'number' or (s->>'amount')::numeric not between 0.001 and 10000 or jsonb_typeof(s->'unit') is distinct from 'string' or s->>'unit' not in ('g','ml','serving') then return false; end if;
 if s->'household'<>'null'::jsonb and (jsonb_typeof(s->'household') is distinct from 'string' or length(btrim(s->>'household'))<1 or length(s->>'household')>240) then return false; end if;
 if s->>'unit'='serving' and (s->'household'='null'::jsonb or (s->>'amount')::numeric<>1) then return false; end if;
 if (select count(*) from jsonb_object_keys(n))<>13 or not n ?& array['kcal','fatG','saturatedFatG','transFatG','carbsG','fibreG','sugarsG','proteinG','cholesterolMg','sodiumMg','potassiumMg','calciumMg','ironMg'] then return false; end if;
 for k in select jsonb_object_keys(n) loop
  if n->k<>'null'::jsonb then
   if jsonb_typeof(n->k) is distinct from 'number' then return false; end if;
   x:=(n->>k)::numeric;
   if x not between 0 and (case when k='kcal' then 100000 when right(k,2)='Mg' then 10000000 else 10000 end) then return false; end if;
  end if;
 end loop;
 if (select count(*) from jsonb_object_keys(p))<>3 or not p ?& array['kind','reference','retrievedAt'] or jsonb_typeof(p->'kind') is distinct from 'string' or p->>'kind' not in ('cnf','canadian_chain','open_food_facts','user_label','recipe_estimate') or jsonb_typeof(p->'reference') is distinct from 'string' or length(btrim(p->>'reference'))<1 or length(p->>'reference')>1000 then return false; end if;
 if p->'retrievedAt'<>'null'::jsonb then
  if jsonb_typeof(p->'retrievedAt') is distinct from 'string' or length(p->>'retrievedAt')>40 then return false; end if;
  perform (p->>'retrievedAt')::timestamptz;
 end if;
 return true;
exception when others then return false;
end $$;
revoke all on function private.valid_nutrition_facts(jsonb) from public,anon,authenticated,service_role;

create table public.nutrition_targets (
 user_id uuid primary key references auth.users(id) on delete cascade,
 kcal numeric not null check(kcal between 500 and 10000),protein_g numeric not null check(protein_g between 0 and 1000),carbs_g numeric not null check(carbs_g between 0 and 2000),fat_g numeric not null check(fat_g between 0 and 1000),
 source text not null check(source in ('manual','ai')),rationale text not null check(length(rationale)<=2000),version integer not null check(version>0),updated_at timestamptz not null default now(),
 check(abs(protein_g*4+carbs_g*4+fat_g*9-kcal)<=greatest(50,kcal*0.05)),check(round(kcal,2)=kcal and round(protein_g,2)=protein_g and round(carbs_g,2)=carbs_g and round(fat_g,2)=fat_g)
);
create table public.nutrition_target_versions (
 user_id uuid not null references auth.users(id) on delete cascade,version integer not null,snapshot jsonb not null,created_at timestamptz not null default now(),primary key(user_id,version)
);
create table public.custom_foods (
 id uuid primary key,user_id uuid not null references auth.users(id) on delete cascade,facts jsonb not null,created_at timestamptz not null default now()
);
create index custom_foods_owner_created on public.custom_foods(user_id,created_at desc,id);
create table public.food_entries (
 id uuid primary key,user_id uuid not null references auth.users(id) on delete cascade,local_date date not null check(local_date between '1900-01-01' and '2100-12-31'),meal_slot text not null check(meal_slot in ('breakfast','lunch','dinner','snack')),
 quantity numeric not null check(quantity between 0.01 and 10000 and round(quantity,2)=quantity),unit text not null check(unit in ('g','ml','serving')),facts jsonb not null,nutrients jsonb not null,note text not null check(length(note)<=2000),created_at timestamptz not null default now(),deleted_at timestamptz
);
create index food_entries_owner_date on public.food_entries(user_id,local_date,created_at,id) where deleted_at is null;
create table public.shopping_batches (
 id uuid primary key,user_id uuid not null references auth.users(id) on delete cascade,source_plan_id uuid,source_plan_version integer,source_item_index integer,items jsonb not null,created_at timestamptz not null default now(),
 foreign key(source_plan_id,source_plan_version) references public.plan_versions(plan_id,version),check((source_plan_id is null and source_plan_version is null and source_item_index is null) or (source_plan_id is not null and source_plan_version>0 and source_item_index between 0 and 29))
);
create index shopping_batches_owner on public.shopping_batches(user_id);
create index shopping_batches_plan on public.shopping_batches(source_plan_id,source_plan_version) where source_plan_id is not null;
create table public.shopping_items (
 id uuid primary key default gen_random_uuid(),batch_id uuid not null references public.shopping_batches(id) on delete cascade,item_index integer not null,user_id uuid not null references auth.users(id) on delete cascade,
 source_plan_id uuid,source_plan_version integer,source_item_index integer,name text not null check(length(btrim(name)) between 1 and 240),amount numeric not null check(amount between 0.01 and 10000 and round(amount,2)=amount),unit text not null check(unit in ('g','ml','count')),state text not null check(state in ('raw','cooked','as_sold','prepared','unspecified')),note text not null check(length(note)<=2000),checked boolean not null default false,deleted_at timestamptz,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),unique(batch_id,item_index)
);
create index shopping_items_owner_created on public.shopping_items(user_id,created_at,id) where deleted_at is null;

do $$ declare t text;begin
 foreach t in array array['nutrition_targets','nutrition_target_versions','custom_foods','food_entries','shopping_batches','shopping_items'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated,service_role',t);
  execute format('grant select on public.%I to authenticated',t);
  execute format('create policy %I on public.%I for select to authenticated using(user_id=(select auth.uid()) and not coalesce((nullif(current_setting(''request.jwt.claims'',true),'''')::jsonb->>''is_anonymous'')::boolean,false))',t||'_owned',t);
 end loop;
end $$;

create function private.save_nutrition_target(p_kcal numeric,p_protein_g numeric,p_carbs_g numeric,p_fat_g numeric,p_source text,p_rationale text,p_expected_version integer) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=private.nutrition_user();r public.nutrition_targets;
begin
 if p_kcal is null or p_protein_g is null or p_carbs_g is null or p_fat_g is null or p_source is null or p_rationale is null or p_expected_version is null or p_expected_version<0 or p_expected_version>=2147483647 then raise exception 'Invalid nutrition target' using errcode='22023'; end if;
 if p_kcal not between 500 and 10000 or p_protein_g not between 0 and 1000 or p_carbs_g not between 0 and 2000 or p_fat_g not between 0 and 1000 or p_source not in ('manual','ai') or length(p_rationale)>2000 or abs(p_protein_g*4+p_carbs_g*4+p_fat_g*9-p_kcal)>greatest(50,p_kcal*0.05) or round(p_kcal,2)<>p_kcal or round(p_protein_g,2)<>p_protein_g or round(p_carbs_g,2)<>p_carbs_g or round(p_fat_g,2)<>p_fat_g then raise exception 'Invalid nutrition target' using errcode='22023'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('nutrition-target:'||uid::text,0));
 select * into r from public.nutrition_targets where user_id=uid for update;
 if found and r.version=p_expected_version+1 and r.kcal=p_kcal and r.protein_g=p_protein_g and r.carbs_g=p_carbs_g and r.fat_g=p_fat_g and r.source=p_source and r.rationale=p_rationale then return to_jsonb(r); end if;
 if (r.user_id is null and p_expected_version<>0) or (r.user_id is not null and r.version<>p_expected_version) then raise exception 'Target changed' using errcode='40001'; end if;
 insert into public.nutrition_targets(user_id,kcal,protein_g,carbs_g,fat_g,source,rationale,version) values(uid,p_kcal,p_protein_g,p_carbs_g,p_fat_g,p_source,p_rationale,p_expected_version+1)
 on conflict(user_id) do update set kcal=excluded.kcal,protein_g=excluded.protein_g,carbs_g=excluded.carbs_g,fat_g=excluded.fat_g,source=excluded.source,rationale=excluded.rationale,version=excluded.version,updated_at=now() returning * into r;
 insert into public.nutrition_target_versions(user_id,version,snapshot) values(uid,r.version,to_jsonb(r));return to_jsonb(r);
end $$;
create function private.save_custom_food(p_id uuid,p_facts jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=private.nutrition_user();r public.custom_foods;
begin
 if p_id is null or not private.valid_nutrition_facts(p_facts) or p_facts->'source'->>'kind'<>'user_label' then raise exception 'Invalid custom food' using errcode='22023'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('custom-food:'||p_id::text,0));
 select * into r from public.custom_foods where id=p_id;
 if found then if r.user_id=uid and r.facts=p_facts then return to_jsonb(r); end if;raise exception 'Food submission conflict' using errcode='40001';end if;
 insert into public.custom_foods(id,user_id,facts) values(p_id,uid,p_facts) returning * into r;return to_jsonb(r);
end $$;
create function private.log_food_entry(p_id uuid,p_local_date date,p_meal_slot text,p_quantity numeric,p_unit text,p_facts jsonb,p_note text) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=private.nutrition_user();r public.food_entries;n jsonb:='{}';k text;v jsonb;
begin
 if p_id is null or p_local_date is null or p_local_date not between '1900-01-01'::date and '2100-12-31'::date or p_meal_slot is null or p_meal_slot not in ('breakfast','lunch','dinner','snack') or p_quantity is null or p_quantity not between 0.01 and 10000 or round(p_quantity,2)<>p_quantity or p_unit is null or p_note is null or length(p_note)>2000 or not private.valid_nutrition_facts(p_facts) or p_unit<>p_facts->'serving'->>'unit' then raise exception 'Invalid food entry' using errcode='22023'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('food-entry:'||p_id::text,0));
 select * into r from public.food_entries where id=p_id;
 if found then if r.user_id=uid and r.deleted_at is null and r.local_date=p_local_date and r.meal_slot=p_meal_slot and r.quantity=p_quantity and r.unit=p_unit and r.facts=p_facts and r.note=p_note then return to_jsonb(r);end if;raise exception 'Food submission conflict' using errcode='40001';end if;
 for k,v in select key,value from jsonb_each(p_facts->'nutrients') loop n:=n||jsonb_build_object(k,case when v='null'::jsonb then null else round((v#>>'{}')::numeric*p_quantity/(p_facts->'serving'->>'amount')::numeric,2) end);end loop;
 insert into public.food_entries(id,user_id,local_date,meal_slot,quantity,unit,facts,nutrients,note) values(p_id,uid,p_local_date,p_meal_slot,p_quantity,p_unit,p_facts,n,p_note) returning * into r;return to_jsonb(r);
end $$;
create function private.delete_food_entry(p_id uuid) returns void language plpgsql security definer set search_path='' as $$
declare uid uuid:=private.nutrition_user();begin
 update public.food_entries set deleted_at=coalesce(deleted_at,now()) where id=p_id and user_id=uid;
 if not found then raise exception 'Food entry unavailable' using errcode='42501';end if;
end $$;

create function private.valid_food_plan_item(v jsonb) returns boolean language plpgsql immutable security invoker set search_path='' as $$
begin
 if v is null or jsonb_typeof(v) is distinct from 'object' then return false;end if;
 if (select count(*) from jsonb_object_keys(v))<>3 or not v ?& array['quantity','unit','facts'] or not private.valid_nutrition_facts(v->'facts') or jsonb_typeof(v->'quantity') is distinct from 'number' or (v->>'quantity')::numeric not between 0.01 and 10000 or round((v->>'quantity')::numeric,2)<>(v->>'quantity')::numeric or v->'unit' is distinct from v->'facts'->'serving'->'unit' then return false;end if;
 return true;
end $$;
revoke all on function private.valid_food_plan_item(jsonb) from public,anon,authenticated,service_role;

-- Additive validation; existing details-only recipes stay readable and valid.
create function private.valid_quantified_recipe(p_value jsonb)
returns boolean language plpgsql immutable security invoker set search_path='' as $$
declare v_item jsonb; v_key text; v_number numeric; v_servings numeric;
begin
 if p_value is null or jsonb_typeof(p_value) is distinct from 'object' or length(p_value::text)>22000 then return false; end if;
 if (select count(*) from jsonb_object_keys(p_value))<>9 or not p_value ?& array['schema_version','mode','slot','source','servings','portion_servings','ingredients','steps','notes']
 or p_value->'schema_version' is distinct from '1'::jsonb
 or jsonb_typeof(p_value->'mode') is distinct from 'string' or p_value->>'mode' not in ('home','out')
 or jsonb_typeof(p_value->'source') is distinct from 'string' or p_value->>'source' not in ('ai','manual')
 or jsonb_typeof(p_value->'slot') is distinct from 'string' or btrim(p_value->>'slot')='' or length(p_value->>'slot')>80
 or jsonb_typeof(p_value->'notes') is distinct from 'string' or length(p_value->>'notes')>2000
 or jsonb_typeof(p_value->'servings') is distinct from 'number' or jsonb_typeof(p_value->'portion_servings') is distinct from 'number'
 or jsonb_typeof(p_value->'ingredients') is distinct from 'array' or jsonb_typeof(p_value->'steps') is distinct from 'array' then return false; end if;
 v_servings:=(p_value->>'servings')::numeric; v_number:=(p_value->>'portion_servings')::numeric;
 if v_servings not between 1 and 12 or trunc(v_servings)<>v_servings or v_number not between 0.25 and v_servings or round(v_number,2)<>v_number then return false; end if;
 if p_value->>'mode'='home' then
  if jsonb_array_length(p_value->'ingredients') not between 1 and 40 or jsonb_array_length(p_value->'steps') not between 1 and 30 then return false; end if;
 else
  if jsonb_array_length(p_value->'ingredients')<>0 or jsonb_array_length(p_value->'steps')<>0 then return false; end if;
 end if;
 for v_item in select value from jsonb_array_elements(p_value->'ingredients') loop
  if jsonb_typeof(v_item) is distinct from 'object' then return false; end if;
  if (select count(*) from jsonb_object_keys(v_item))<>6 or not v_item ?& array['name','amount','unit','state','kind','food_id']
  or jsonb_typeof(v_item->'name') is distinct from 'string' or btrim(v_item->>'name')='' or length(v_item->>'name')>160
  or jsonb_typeof(v_item->'amount') is distinct from 'number'
  or jsonb_typeof(v_item->'unit') is distinct from 'string' or v_item->>'unit' not in ('g','ml')
  or jsonb_typeof(v_item->'state') is distinct from 'string' or v_item->>'state' not in ('raw','cooked','as_sold','prepared')
  or jsonb_typeof(v_item->'kind') is distinct from 'string' or v_item->>'kind' not in ('ingredient','seasoning') then return false; end if;
  if v_item->'food_id'<>'null'::jsonb and (jsonb_typeof(v_item->'food_id') is distinct from 'string' or v_item->>'food_id' !~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,159}$') then return false; end if;
  v_number:=(v_item->>'amount')::numeric;
  if v_number not between 0.01 and 10000 or round(v_number,2)<>v_number then return false; end if;
 end loop;
 for v_item in select value from jsonb_array_elements(p_value->'steps') loop
  if jsonb_typeof(v_item) is distinct from 'string' or btrim(v_item#>>'{}')='' or length(v_item#>>'{}')>500 then return false; end if;
 end loop;
 return true;
end $$;
revoke all on function private.valid_quantified_recipe(jsonb) from public,anon,authenticated,service_role;

create or replace function private.valid_coach_structure(p_value jsonb)
returns boolean language plpgsql stable security invoker set search_path='' as $$
declare v_item jsonb; v_field text;
begin
 if p_value is null or jsonb_typeof(p_value) is distinct from 'object' or p_value->'schema_version' is distinct from '1'::jsonb then return false; end if;
 if (select count(*) from jsonb_object_keys(p_value))<>5 or length(p_value::text)>80000 then return false; end if;
 foreach v_field in array array['period','time_commitment','expectations'] loop
  if jsonb_typeof(p_value->v_field) is distinct from 'string' or btrim(p_value->>v_field)='' or length(p_value->>v_field) not between 1 and (case when v_field='expectations' then 1000 else 240 end) then return false; end if;
 end loop;
 if jsonb_typeof(p_value->'items') is distinct from 'array' then return false; end if;
 if jsonb_array_length(p_value->'items') not between 1 and 30 then return false; end if;
 for v_item in select value from jsonb_array_elements(p_value->'items') loop
  if jsonb_typeof(v_item) is distinct from 'object' then return false; end if;
  if exists(select 1 from jsonb_object_keys(v_item) as key where key not in ('label','day','details','minutes','exercise','recipe','food')) then return false; end if;
  if v_item ? 'exercise' and v_item->'exercise'<>'null'::jsonb then
   if not private.valid_exercise_prescription(v_item->'exercise') or (v_item ? 'recipe' and v_item->'recipe'<>'null'::jsonb) or (v_item ? 'food' and v_item->'food'<>'null'::jsonb) then return false; end if;
  end if;
  if v_item ? 'recipe' and v_item->'recipe'<>'null'::jsonb and not private.valid_quantified_recipe(v_item->'recipe') then return false; end if;
  if v_item ? 'food' and v_item->'food'<>'null'::jsonb then
   if not private.valid_food_plan_item(v_item->'food') or (v_item ? 'recipe' and v_item->'recipe'<>'null'::jsonb) then return false; end if;
  end if;
  foreach v_field in array array['label','day','details'] loop
   if jsonb_typeof(v_item->v_field) is distinct from 'string' or btrim(v_item->>v_field)='' or length(v_item->>v_field) not between 1 and (case when v_field='details' then 2000 else 160 end) then return false; end if;
  end loop;
  if not v_item ? 'minutes' then return false; end if;
  if v_item->'minutes'<>'null'::jsonb then
   if jsonb_typeof(v_item->'minutes') is distinct from 'number' then return false; end if;
   if (v_item->>'minutes')::numeric not between 0 and 240 then return false; end if;
  end if;
 end loop;
 return true;
end $$;


create function private.add_shopping_items(p_batch_id uuid,p_plan_id uuid,p_plan_version integer,p_item_index integer,p_items jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=private.nutrition_user();r public.shopping_batches; plan_item jsonb;recipe jsonb;food jsonb;i jsonb;rows jsonb;v numeric;idx integer:=0;
begin
 if p_batch_id is null then raise exception 'Invalid shopping batch' using errcode='22023';end if;
 if p_plan_id is null then
  if p_plan_version is not null or p_item_index is not null then raise exception 'Invalid source' using errcode='22023';end if;
  rows:=p_items;
 else
  if p_plan_version is null or p_item_index is null or p_item_index not between 0 and 29 then raise exception 'Invalid source' using errcode='22023';end if;
  select structured_payload->'items'->p_item_index into plan_item from public.plan_versions where plan_id=p_plan_id and version=p_plan_version and user_id=uid and kind='meal';
  if not found then raise exception 'Recipe unavailable' using errcode='42501';end if;
  recipe:=plan_item->'recipe';food:=plan_item->'food';
  if private.valid_food_plan_item(food) then
   rows:=jsonb_build_array(jsonb_build_object('name',food->'facts'->>'name','amount',(food->>'quantity')::numeric,'unit',case when food->>'unit'='serving' then 'count' else food->>'unit' end,'state',food->'facts'->>'state','note',case when food->>'unit'='serving' then 'Portion: '||(food->'facts'->'serving'->>'household') else '' end));
  else
   if not private.valid_quantified_recipe(recipe) or recipe->>'mode'<>'home' then raise exception 'Recipe unavailable' using errcode='42501';end if;
   rows:='[]';
   for i in select value from jsonb_array_elements(recipe->'ingredients') loop
    v:=round((i->>'amount')::numeric*(recipe->>'portion_servings')::numeric/(recipe->>'servings')::numeric,2);
    if v<0.01 then raise exception 'Ingredient quantity is too small for shopping precision' using errcode='22023';end if;
    rows:=rows||jsonb_build_array(jsonb_build_object('name',i->>'name','amount',v,'unit',i->>'unit','state',i->>'state','note',case when i->>'kind'='seasoning' then 'Seasoning' else '' end));
   end loop;
  end if;
  if p_items is distinct from '[]'::jsonb and p_items is distinct from rows then raise exception 'Shopping recipe differs from saved version' using errcode='22023';end if;
 end if;
 if rows is null or jsonb_typeof(rows) is distinct from 'array' or jsonb_array_length(rows) not between 1 and 40 or length(rows::text)>100000 then raise exception 'Invalid shopping items' using errcode='22023';end if;
 for i in select value from jsonb_array_elements(rows) loop
  if jsonb_typeof(i) is distinct from 'object' then raise exception 'Invalid shopping item' using errcode='22023';end if;
  if (select count(*) from jsonb_object_keys(i))<>5 or not i ?& array['name','amount','unit','state','note'] or jsonb_typeof(i->'name') is distinct from 'string' or length(btrim(i->>'name'))<1 or length(i->>'name')>240 or jsonb_typeof(i->'amount') is distinct from 'number' or jsonb_typeof(i->'unit') is distinct from 'string' or i->>'unit' not in ('g','ml','count') or jsonb_typeof(i->'state') is distinct from 'string' or i->>'state' not in ('raw','cooked','as_sold','prepared','unspecified') or jsonb_typeof(i->'note') is distinct from 'string' or length(i->>'note')>2000 then raise exception 'Invalid shopping item' using errcode='22023';end if;
  v:=(i->>'amount')::numeric;if v not between 0.01 and 10000 or round(v,2)<>v then raise exception 'Invalid shopping quantity' using errcode='22023';end if;
 end loop;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('shopping:'||p_batch_id::text,0));
 select * into r from public.shopping_batches where id=p_batch_id;
 if found then
  if r.user_id<>uid or r.source_plan_id is distinct from p_plan_id or r.source_plan_version is distinct from p_plan_version or r.source_item_index is distinct from p_item_index or r.items<>rows then raise exception 'Shopping batch conflict' using errcode='40001';end if;
 else
  insert into public.shopping_batches(id,user_id,source_plan_id,source_plan_version,source_item_index,items) values(p_batch_id,uid,p_plan_id,p_plan_version,p_item_index,rows);
  for i in select value from jsonb_array_elements(rows) loop
   insert into public.shopping_items(batch_id,item_index,user_id,source_plan_id,source_plan_version,source_item_index,name,amount,unit,state,note) values(p_batch_id,idx,uid,p_plan_id,p_plan_version,p_item_index,i->>'name',(i->>'amount')::numeric,i->>'unit',i->>'state',i->>'note');idx:=idx+1;
  end loop;
 end if;
 return (select coalesce(jsonb_agg(to_jsonb(s) order by s.item_index),'[]'::jsonb) from public.shopping_items s where s.batch_id=p_batch_id and s.user_id=uid);
end $$;
create function private.set_shopping_item_checked(p_id uuid,p_checked boolean) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=private.nutrition_user();r public.shopping_items;begin
 if p_checked is null then raise exception 'Choose a checked state' using errcode='22023';end if;
 update public.shopping_items set checked=p_checked,updated_at=now() where id=p_id and user_id=uid and deleted_at is null returning * into r;
 if not found then raise exception 'Shopping item unavailable' using errcode='42501';end if;return to_jsonb(r);
end $$;
create function private.delete_shopping_item(p_id uuid) returns void language plpgsql security definer set search_path='' as $$
declare uid uuid:=private.nutrition_user();begin
 update public.shopping_items set deleted_at=coalesce(deleted_at,now()),updated_at=now() where id=p_id and user_id=uid;
 if not found then raise exception 'Shopping item unavailable' using errcode='42501';end if;
end $$;

create function public.save_nutrition_target(p_kcal numeric,p_protein_g numeric,p_carbs_g numeric,p_fat_g numeric,p_source text,p_rationale text,p_expected_version integer) returns jsonb language sql security invoker set search_path='' as $$ select private.save_nutrition_target(p_kcal,p_protein_g,p_carbs_g,p_fat_g,p_source,p_rationale,p_expected_version) $$;
revoke all on function public.save_nutrition_target(numeric,numeric,numeric,numeric,text,text,integer),private.save_nutrition_target(numeric,numeric,numeric,numeric,text,text,integer) from public,anon,authenticated,service_role;
grant execute on function public.save_nutrition_target(numeric,numeric,numeric,numeric,text,text,integer),private.save_nutrition_target(numeric,numeric,numeric,numeric,text,text,integer) to authenticated;

create function public.save_custom_food(p_id uuid,p_facts jsonb) returns jsonb language sql security invoker set search_path='' as $$ select private.save_custom_food(p_id,p_facts) $$;
revoke all on function public.save_custom_food(uuid,jsonb),private.save_custom_food(uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.save_custom_food(uuid,jsonb),private.save_custom_food(uuid,jsonb) to authenticated;

create function public.log_food_entry(p_id uuid,p_local_date date,p_meal_slot text,p_quantity numeric,p_unit text,p_facts jsonb,p_note text) returns jsonb language sql security invoker set search_path='' as $$ select private.log_food_entry(p_id,p_local_date,p_meal_slot,p_quantity,p_unit,p_facts,p_note) $$;
revoke all on function public.log_food_entry(uuid,date,text,numeric,text,jsonb,text),private.log_food_entry(uuid,date,text,numeric,text,jsonb,text) from public,anon,authenticated,service_role;
grant execute on function public.log_food_entry(uuid,date,text,numeric,text,jsonb,text),private.log_food_entry(uuid,date,text,numeric,text,jsonb,text) to authenticated;

create function public.delete_food_entry(p_id uuid) returns void language sql security invoker set search_path='' as $$ select private.delete_food_entry(p_id) $$;
revoke all on function public.delete_food_entry(uuid),private.delete_food_entry(uuid) from public,anon,authenticated,service_role;
grant execute on function public.delete_food_entry(uuid),private.delete_food_entry(uuid) to authenticated;

create function public.add_shopping_items(p_batch_id uuid,p_plan_id uuid,p_plan_version integer,p_item_index integer,p_items jsonb) returns jsonb language sql security invoker set search_path='' as $$ select private.add_shopping_items(p_batch_id,p_plan_id,p_plan_version,p_item_index,p_items) $$;
revoke all on function public.add_shopping_items(uuid,uuid,integer,integer,jsonb),private.add_shopping_items(uuid,uuid,integer,integer,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.add_shopping_items(uuid,uuid,integer,integer,jsonb),private.add_shopping_items(uuid,uuid,integer,integer,jsonb) to authenticated;

create function public.set_shopping_item_checked(p_id uuid,p_checked boolean) returns jsonb language sql security invoker set search_path='' as $$ select private.set_shopping_item_checked(p_id,p_checked) $$;
revoke all on function public.set_shopping_item_checked(uuid,boolean),private.set_shopping_item_checked(uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.set_shopping_item_checked(uuid,boolean),private.set_shopping_item_checked(uuid,boolean) to authenticated;

create function public.delete_shopping_item(p_id uuid) returns void language sql security invoker set search_path='' as $$ select private.delete_shopping_item(p_id) $$;
revoke all on function public.delete_shopping_item(uuid),private.delete_shopping_item(uuid) from public,anon,authenticated,service_role;
grant execute on function public.delete_shopping_item(uuid),private.delete_shopping_item(uuid) to authenticated;

-- Request metadata only: no images, user context, model replies or nutrition results.
create table private.nutrition_advice_requests (
 user_id uuid not null references auth.users(id) on delete cascade,
 id uuid not null,
 request_hash text not null check(request_hash ~ '^[0-9a-f]{64}$'),
 status text not null default 'processing' check(status in ('processing','completed','failed')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 primary key(user_id,id)
);
create index nutrition_advice_requests_owner_created on private.nutrition_advice_requests(user_id,created_at desc);
alter table private.nutrition_advice_requests enable row level security;
revoke all on private.nutrition_advice_requests from public,anon,authenticated;
grant all on private.nutrition_advice_requests to service_role;
grant usage on schema private to service_role;

create function private.reserve_nutrition_advice_request(p_id uuid,p_user_id uuid,p_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare existing private.nutrition_advice_requests;
begin
 if p_id is null or p_user_id is null or p_hash is null or p_hash !~ '^[0-9a-f]{64}$' or not exists(select 1 from auth.users where id=p_user_id) then raise exception 'NUTRITION_INVALID_REQUEST' using errcode='22023'; end if;
 -- Shared lock makes quota check + insertion atomic even across edge workers.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('nutrition-advice:'||p_user_id::text,0));
 select * into existing from private.nutrition_advice_requests where user_id=p_user_id and id=p_id for update;
 if found then
  if existing.request_hash<>p_hash then raise exception 'NUTRITION_REQUEST_CONFLICT' using errcode='22023'; end if;
  if existing.status='processing' and existing.created_at<now()-interval '90 seconds' then
   update private.nutrition_advice_requests set status='failed',updated_at=now() where user_id=p_user_id and id=p_id;
   existing.status:='failed';
  end if;
  return jsonb_build_object('created',false,'status',existing.status);
 end if;
 if (select count(*) from private.nutrition_advice_requests where user_id=p_user_id and created_at>now()-interval '1 minute')>=2
 or (select count(*) from private.nutrition_advice_requests where user_id=p_user_id and created_at>now()-interval '24 hours')>=8 then raise exception 'NUTRITION_RATE_LIMIT' using errcode='P0001'; end if;
 insert into private.nutrition_advice_requests(user_id,id,request_hash) values(p_user_id,p_id,p_hash);
 return jsonb_build_object('created',true,'status','processing');
end $$;
create function public.reserve_nutrition_advice_request(p_id uuid,p_user_id uuid,p_hash text)
returns jsonb language sql security invoker set search_path='' as $$ select private.reserve_nutrition_advice_request(p_id,p_user_id,p_hash) $$;

create function private.complete_nutrition_advice_request(p_id uuid,p_user_id uuid,p_status text)
returns void language plpgsql security definer set search_path='' as $$
declare existing private.nutrition_advice_requests;
begin
 if p_status is null or p_status not in ('completed','failed') then raise exception 'NUTRITION_INVALID_COMPLETION' using errcode='22023'; end if;
 select * into existing from private.nutrition_advice_requests where user_id=p_user_id and id=p_id for update;
 if not found then raise exception 'NUTRITION_REQUEST_NOT_FOUND' using errcode='22023'; end if;
 if existing.status=p_status then return; end if;
 if existing.status<>'processing' then raise exception 'NUTRITION_REQUEST_FINISHED' using errcode='40001'; end if;
 update private.nutrition_advice_requests set status=p_status,updated_at=now() where user_id=p_user_id and id=p_id;
end $$;
create function public.complete_nutrition_advice_request(p_id uuid,p_user_id uuid,p_status text)
returns void language sql security invoker set search_path='' as $$ select private.complete_nutrition_advice_request(p_id,p_user_id,p_status) $$;
revoke all on function private.reserve_nutrition_advice_request(uuid,uuid,text),private.complete_nutrition_advice_request(uuid,uuid,text),public.reserve_nutrition_advice_request(uuid,uuid,text),public.complete_nutrition_advice_request(uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function private.reserve_nutrition_advice_request(uuid,uuid,text),private.complete_nutrition_advice_request(uuid,uuid,text),public.reserve_nutrition_advice_request(uuid,uuid,text),public.complete_nutrition_advice_request(uuid,uuid,text) to service_role;



-- Lookup metadata contains neither search terms nor barcodes; reservations expire after 24 hours.
create table private.food_lookup_requests(id bigint generated always as identity primary key,user_id uuid not null references auth.users(id) on delete cascade,is_barcode boolean not null,created_at timestamptz not null default now());
create index food_lookup_requests_owner_time on private.food_lookup_requests(user_id,created_at);
create index food_lookup_requests_created on private.food_lookup_requests(created_at);
create index food_lookup_requests_barcode_time on private.food_lookup_requests(created_at) where is_barcode;
alter table private.food_lookup_requests enable row level security;
revoke all on private.food_lookup_requests from public,anon,authenticated;
grant all on private.food_lookup_requests to service_role;
create function private.reserve_food_lookup_request(p_user_id uuid,p_barcode boolean) returns void language plpgsql security definer set search_path='' as $$
begin
 if p_user_id is null or p_barcode is null or not exists(select 1 from auth.users where id=p_user_id) then raise exception 'Invalid lookup user' using errcode='22023';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('food-lookup-global',0));
 delete from private.food_lookup_requests where created_at<now()-interval '24 hours';
 if (select count(*) from private.food_lookup_requests where user_id=p_user_id and created_at>now()-interval '1 minute')>=30 or (p_barcode and (select count(*) from private.food_lookup_requests where is_barcode and created_at>now()-interval '1 minute')>=10) then raise exception 'FOOD_LOOKUP_RATE_LIMIT' using errcode='P0001';end if;
 insert into private.food_lookup_requests(user_id,is_barcode) values(p_user_id,p_barcode);
end $$;
create function public.reserve_food_lookup_request(p_user_id uuid,p_barcode boolean) returns void language sql security invoker set search_path='' as $$ select private.reserve_food_lookup_request(p_user_id,p_barcode) $$;
revoke all on function public.reserve_food_lookup_request(uuid,boolean),private.reserve_food_lookup_request(uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.reserve_food_lookup_request(uuid,boolean),private.reserve_food_lookup_request(uuid,boolean) to service_role;


do $patch$
declare definition text;needle text;
begin
 definition:=pg_get_functiondef('public.save_workout_plan(uuid,text,text,integer,jsonb)'::regprocedure);
 needle:='perform pg_advisory_xact_lock';
 if position(needle in definition)=0 then raise exception 'Workout validation patch anchor unavailable';end if;
 definition:=replace(definition,needle,'if exists(select 1 from jsonb_array_elements(p_structure->''items'') i where (i ? ''recipe'' and i->''recipe''<>''null''::jsonb) or (i ? ''food'' and i->''food''<>''null''::jsonb)) then raise exception ''A workout cannot contain food'' using errcode=''22023'';end if; '||needle);
 execute definition;
 definition:=pg_get_functiondef('private.valid_coach_changes(jsonb)'::regprocedure);
 needle:='if v_change->>''kind'' = ''meal'' and exists (';
 if position(needle in definition)=0 then raise exception 'Coach validation patch anchor unavailable';end if;
 definition:=replace(definition,needle,'if v_change->>''kind''=''workout'' and exists(select 1 from jsonb_array_elements(v_change->''structured_payload''->''items'') i where (i ? ''recipe'' and i->''recipe''<>''null''::jsonb) or (i ? ''food'' and i->''food''<>''null''::jsonb)) then return false;end if; '||needle);
 execute definition;
end $patch$;
commit;

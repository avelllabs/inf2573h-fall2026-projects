import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
const keys=['kcal','fatG','saturatedFatG','transFatG','carbsG','fibreG','sugarsG','proteinG','cholesterolMg','sodiumMg','potassiumMg','calciumMg','ironMg'];
const facts=(patch={})=>({schemaVersion:1,foodId:'cnf:1',name:'Synthetic oats',brand:null,barcode:null,serving:{amount:100,unit:'g',household:null},state:'raw',nutrients:{...Object.fromEntries(keys.map(k=>[k,null])),kcal:389,proteinG:16.9,carbsG:66.3,fatG:6.9},source:{kind:'cnf',reference:'https://example.test/synthetic',retrievedAt:'2026-10-12'},notes:null,...patch});
const recipe=()=>({schema_version:1,mode:'home',slot:'Lunch',source:'manual',servings:2,portion_servings:1,ingredients:[{name:'Synthetic raw rice',amount:120,unit:'g',state:'raw',kind:'ingredient',food_id:null},{name:'Synthetic salt',amount:1,unit:'g',state:'as_sold',kind:'seasoning',food_id:null}],steps:['Cook rice.'],notes:''});
const structure=item=>({schema_version:1,period:'Today',time_commitment:'20 minutes',expectations:'Synthetic meal',items:[{label:'Rice',day:'2026-10-12',details:'Make rice.',minutes:20,...item}]});
test('nutrition targets, labels, diary and shopping preserve owner boundaries and exact retry semantics',async t=>{
 const db=new PGlite(),alice=randomUUID(),bob=randomUUID();
 async function as(user,fn,role='authenticated',anonymous=false){await db.exec(`set role ${role}`);await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)",[user??'',JSON.stringify({sub:user,is_anonymous:anonymous})]);try{return await fn();}finally{await db.exec('reset role');}}
 const call=(name,args,user=alice,role='authenticated')=>as(user,async()=> (await db.query(`select public.${name}(${args.map((_,i)=>`$${i+1}`).join(',')}) result`,args.map(x=>typeof x==='object'&&x!==null?JSON.stringify(x):x))).rows[0].result,role);
 const target=(version=0,patch={})=>{const p={kcal:2000,protein:100,carbs:250,fat:66.67,source:'manual',rationale:'',...patch};return call('save_nutrition_target',[p.kcal,p.protein,p.carbs,p.fat,p.source,p.rationale,version]);};
 const log=(id,patch={},user=alice)=>{const p={date:'2026-10-12',slot:'breakfast',quantity:50,unit:'g',facts:facts(),note:'',...patch};return call('log_food_entry',[id,p.date,p.slot,p.quantity,p.unit,p.facts,p.note],user);};
 const shop=(batch,items,plan=null,version=null,index=null,user=alice)=>call('add_shopping_items',[batch,plan,version,index,items],user);
 const item={name:'Synthetic apple',amount:2,unit:'count',state:'raw',note:''};
 try{
  await db.exec("create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to anon,authenticated,service_role;grant execute on function auth.uid() to anon,authenticated,service_role;");
  await db.query('insert into auth.users values($1),($2)',[alice,bob]);
  const migrations=new URL('../../backend/supabase/migrations/',import.meta.url);for(const f of fs.readdirSync(migrations).filter(f=>f.endsWith('.sql')).sort())await db.exec(fs.readFileSync(new URL(f,migrations),'utf8'));
  await t.test('new tables are owner-readable and reject direct mutations, anonymous calls and users',async()=>{
   for(const table of ['nutrition_targets','nutrition_target_versions','custom_foods','food_entries','shopping_batches','shopping_items']){
    assert.equal((await db.query('select relrowsecurity from pg_class where oid=$1::regclass',[`public.${table}`])).rows[0].relrowsecurity,true);
    for(const op of ['insert','update','delete'])assert.equal((await db.query("select has_table_privilege('authenticated',$1,$2) ok",[`public.${table}`,op])).rows[0].ok,false);
    await as(null,()=>assert.rejects(db.query(`select * from public.${table}`),{code:'42501'}),'anon');
   }
   await as(alice,()=>assert.rejects(db.query('select public.save_nutrition_target(2000,100,250,66.67,\'manual\',\'\',0)'),{code:'42501'}),'authenticated',true);
   for(const fn of ['reserve_food_lookup_request','reserve_nutrition_advice_request','complete_nutrition_advice_request'])assert.equal((await db.query("select bool_and(not has_function_privilege('authenticated',p.oid,'execute')) ok from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.proname=$1",[fn])).rows[0].ok,true);
  });
  await t.test('target revisions are immutable with exact retry and stale edit guards',async()=>{
   const one=await target();assert.equal(one.version,1);assert.deepEqual(await target(),one);
   const two=await target(1,{rationale:'Adjusted'});assert.equal(two.version,2);assert.deepEqual(await target(1,{rationale:'Adjusted'}),two);await assert.rejects(target(1),{code:'40001'});
   for(const patch of [{kcal:100},{protein:2000},{carbs:0},{fat:'NaN'},{fat:66.667}])await assert.rejects(target(2,patch));
   assert.equal((await db.query('select count(*)::int n from public.nutrition_target_versions where user_id=$1',[alice])).rows[0].n,2);
   await as(bob,async()=>assert.equal((await db.query('select * from public.nutrition_targets')).rows.length,0));
  });
  await t.test('custom foods are immutable label snapshots and owner-isolated',async()=>{
   const id=randomUUID(),value=facts({source:{kind:'user_label',reference:'Typed from my package',retrievedAt:null}});
   const one=await call('save_custom_food',[id,value]);assert.deepEqual(await call('save_custom_food',[id,value]),one);await assert.rejects(call('save_custom_food',[id,{...value,name:'Changed'}]),{code:'40001'});await assert.rejects(call('save_custom_food',[id,value],bob),{code:'40001'});
   await assert.rejects(call('save_custom_food',[randomUUID(),facts()]),{code:'22023'});
  });
  await t.test('food diary stores server-calculated portion values, unknowns and no duplicate legacy meal',async()=>{
   const id=randomUUID(),one=await log(id);assert.equal(one.nutrients.kcal,194.5);assert.equal(one.nutrients.proteinG,8.45);assert.equal(one.nutrients.sodiumMg,null);assert.deepEqual(await log(id),one);
   await assert.rejects(log(id,{quantity:60}),{code:'40001'});await assert.rejects(log(id,{},bob),{code:'40001'});
   assert.equal((await db.query('select count(*)::int n from public.meals')).rows[0].n,0);
   await as(bob,async()=>assert.equal((await db.query('select * from public.food_entries')).rows.length,0));
   await call('delete_food_entry',[id]);await call('delete_food_entry',[id]);await assert.rejects(log(id),{code:'40001'});await assert.rejects(call('delete_food_entry',[id],bob),{code:'42501'});
  });
  await t.test('food entry rejects malformed labels, missing fields and mismatched units',async()=>{
   for(const patch of [{quantity:0},{quantity:10000.01},{quantity:1.001},{unit:'ml'},{slot:'brunch'},{date:'1800-01-01'},{facts:facts({nutrients:{kcal:1}})},{facts:facts({serving:{amount:0,unit:'g',household:null}})},{facts:facts({source:{kind:'guess',reference:'x',retrievedAt:null}})},{facts:facts({extra:true})}])await assert.rejects(log(randomUUID(),patch));
   const named=facts({serving:{amount:1,unit:'serving',household:'1 sandwich'}});assert.equal((await log(randomUUID(),{unit:'serving',quantity:0.5,facts:named})).nutrients.kcal,194.5);
   await assert.rejects(log(randomUUID(),{unit:'g',facts:named}),{code:'22023'});
  });
  await t.test('a planned meal can record actual participation with all nutrition unknown and retry intake plus completion',async()=>{
   const plan=randomUUID(),id='12345678-1234-8abc-8def-123456789abc';
   await call('save_meal_plan',[plan,'Synthetic lunch','Lunch.',0,structure({recipe:recipe()})]);
   const value=facts({foodId:null,name:'Synthetic planned lunch',serving:{amount:1,unit:'serving',household:'One planned meal'},state:'prepared',nutrients:Object.fromEntries(keys.map(k=>[k,null])),source:{kind:'user_label',reference:'User marked the planned meal eaten; no nutrition label was supplied.',retrievedAt:null}});
   const intake={slot:'lunch',quantity:1,unit:'serving',facts:value,note:`Planned meal ${plan} v1, item 0, 2026-10-12.`};
   const first=await log(id,intake);assert.ok(Object.values(first.nutrients).every(value=>value===null));
   const complete=()=>as(alice,async()=>(await db.query('select to_jsonb(public.save_plan_progress($1,$2,$3,$4,$5)) result',[plan,1,0,'done','2026-10-12'])).rows[0].result);
   const progress=await complete();assert.equal(progress.status,'done');
   assert.deepEqual(await log(id,intake),first);assert.equal((await complete()).id,progress.id);
   assert.equal((await db.query('select count(*)::int n from public.food_entries where id=$1',[id])).rows[0].n,1);
  });
  await t.test('shopping batch retries retain checked/deleted states and cannot cross accounts',async()=>{
   const batch=randomUUID(),one=await shop(batch,[item]);assert.equal(one.length,1);assert.deepEqual(await shop(batch,[item]),one);
   const checked=await call('set_shopping_item_checked',[one[0].id,true]);assert.equal(checked.checked,true);assert.equal((await shop(batch,[item]))[0].checked,true);
   await assert.rejects(shop(batch,[{...item,amount:3}]),{code:'40001'});await assert.rejects(shop(batch,[item],null,null,null,bob),{code:'40001'});
   await assert.rejects(call('set_shopping_item_checked',[one[0].id,false],bob),{code:'42501'});
   await call('delete_shopping_item',[one[0].id]);const retry=await shop(batch,[item]);assert(retry[0].deleted_at);await assert.rejects(call('set_shopping_item_checked',[one[0].id,false]),{code:'42501'});
  });
  await t.test('recipe shopping derives scaled ingredients and seasonings from the owned immutable plan version',async()=>{
   const plan=randomUUID(),value=structure({recipe:recipe()});await call('save_meal_plan',[plan,'Synthetic rice','Make rice.',0,value]);
   const batch=randomUUID(),one=await shop(batch,[],plan,1,0);assert.equal(one[0].amount,60);assert.equal(one[1].amount,0.5);assert.equal(one[1].note,'Seasoning');assert.equal(one[0].state,'raw');assert.deepEqual(await shop(batch,[],plan,1,0),one);
   await assert.rejects(shop(randomUUID(),[],plan,1,0,bob),{code:'42501'});await assert.rejects(shop(randomUUID(),[item],plan,1,0),{code:'22023'});
   const out=randomUUID();await call('save_meal_plan',[out,'Outside','Eat out.',0,structure({recipe:{...recipe(),mode:'out',ingredients:[],steps:[]}})]);await assert.rejects(shop(randomUUID(),[],out,1,0),{code:'42501'});
   await call('remove_plan',[plan,1]);assert.equal((await shop(randomUUID(),[],plan,1,0)).length,2);
  });
  await t.test('plan validation accepts measured food only for meal plans and keeps legacy detail plans valid',async()=>{
   const food=structure({food:{quantity:50,unit:'g',facts:facts()}});await call('save_meal_plan',[randomUUID(),'Oats','Eat oats.',0,food]);
   await assert.rejects(call('save_workout_plan',[randomUUID(),'Bad workout','Bad.',0,food]),{code:'22023'});
   await assert.rejects(call('save_meal_plan',[randomUUID(),'Invalid','Invalid.',0,structure({food:{quantity:50,unit:'ml',facts:facts()}})]),{code:'22023'});
   await call('save_meal_plan',[randomUUID(),'Legacy','Legacy.',0,structure({})]);
  });
  await t.test('label-based meal plans add exact mass or named portions to shopping without inventing grams',async()=>{
   for(const unit of ['g','serving']){
    const f=unit==='serving'?facts({serving:{amount:1,unit:'serving',household:'1 sandwich'}}):facts();const plan=randomUUID();
    await call('save_meal_plan',[plan,'Food plan','Food plan.',0,structure({food:{quantity:2,unit,facts:f}})]);
    const rows=await shop(randomUUID(),[],plan,1,0);assert.equal(rows[0].amount,2);assert.equal(rows[0].unit,unit==='serving'?'count':'g');assert.equal(rows[0].note,unit==='serving'?'Portion: 1 sandwich':'');
   }
  });
  await t.test('quantified recipes reject ambiguous quantities and keep zero-rounded ingredients visible as an error',async()=>{
   for(const patch of [{servings:0},{servings:1.5},{portion_servings:3},{portion_servings:0.1},{ingredients:[]},{steps:[]},{ingredients:[{...recipe().ingredients[0],amount:0}]},{ingredients:[{...recipe().ingredients[0],state:'unspecified'}]},{ingredients:[{...recipe().ingredients[0],unit:'cups'}]},{ingredients:[{...recipe().ingredients[0],food_id:'unsafe id'}]}])await assert.rejects(call('save_meal_plan',[randomUUID(),'Bad recipe','Bad.',0,structure({recipe:{...recipe(),...patch}})]),{code:'22023'});
   await assert.rejects(call('save_meal_plan',[randomUUID(),'Ambiguous','Bad.',0,structure({recipe:recipe(),food:{quantity:1,unit:'g',facts:facts()}})]),{code:'22023'});
   await assert.rejects(call('save_workout_plan',[randomUUID(),'Bad workout','Bad.',0,structure({recipe:recipe()})]),{code:'22023'});
   const plan=randomUUID();await call('save_meal_plan',[plan,'Small seasoning','Small.',0,structure({recipe:{...recipe(),servings:12,portion_servings:0.25,ingredients:[{...recipe().ingredients[1],amount:0.01}]}})]);
   await assert.rejects(shop(randomUUID(),[],plan,1,0),{code:'22023'});
   const changes=[{plan_id:randomUUID(),expected_version:0,title:'Bad workout',kind:'workout',instructions:'Bad.',structured_payload:structure({recipe:recipe()}),before:null}];assert.equal((await db.query('select private.valid_coach_changes($1) valid',[JSON.stringify(changes)])).rows[0].valid,false);
  });
  await t.test('service-only advice reservations enforce same-ID payload and atomic quotas',async()=>{
   const id=randomUUID(),hash='a'.repeat(64);assert.equal((await call('reserve_nutrition_advice_request',[id,alice,hash],null,'service_role')).created,true);assert.equal((await call('reserve_nutrition_advice_request',[id,alice,hash],null,'service_role')).created,false);
   await assert.rejects(call('reserve_nutrition_advice_request',[id,alice,'b'.repeat(64)],null,'service_role'),{code:'22023'});
   await call('complete_nutrition_advice_request',[id,alice,'completed'],null,'service_role');await call('complete_nutrition_advice_request',[id,alice,'completed'],null,'service_role');
   await call('reserve_nutrition_advice_request',[randomUUID(),alice,hash],null,'service_role');await assert.rejects(call('reserve_nutrition_advice_request',[randomUUID(),alice,hash],null,'service_role'),{code:'P0001'});
  });
  await t.test('failed and completed advice attempts count toward rolling daily quota and old processing IDs never regenerate',async()=>{
   await db.query("update private.nutrition_advice_requests set created_at=now()-interval '2 minutes' where user_id=$1",[alice]);
   for(let n=0;n<6;n++){const id=randomUUID();await call('reserve_nutrition_advice_request',[id,alice,'c'.repeat(64)],null,'service_role');await call('complete_nutrition_advice_request',[id,alice,'failed'],null,'service_role');await db.query("update private.nutrition_advice_requests set created_at=now()-interval '2 minutes' where user_id=$1",[alice]);}
   await assert.rejects(call('reserve_nutrition_advice_request',[randomUUID(),alice,'c'.repeat(64)],null,'service_role'),{code:'P0001'});
   const stale=(await db.query("select id,request_hash from private.nutrition_advice_requests where user_id=$1 and status='processing'",[alice])).rows[0];
   const retry=await call('reserve_nutrition_advice_request',[stale.id,alice,stale.request_hash],null,'service_role');assert.deepEqual(retry,{created:false,status:'failed'});
  });
  await t.test('lookup metadata is query-free, service-only and bounded by account/global limits',async()=>{
   for(let i=0;i<10;i++)await call('reserve_food_lookup_request',[alice,true],null,'service_role');await assert.rejects(call('reserve_food_lookup_request',[bob,true],null,'service_role'),{code:'P0001'});
   for(let i=0;i<20;i++)await call('reserve_food_lookup_request',[alice,false],null,'service_role');await assert.rejects(call('reserve_food_lookup_request',[alice,false],null,'service_role'),{code:'P0001'});
   await call('reserve_food_lookup_request',[bob,false],null,'service_role');
   const columns=(await db.query("select column_name from information_schema.columns where table_schema='private' and table_name='food_lookup_requests' order by ordinal_position")).rows.map(r=>r.column_name);assert.deepEqual(columns,['id','user_id','is_barcode','created_at']);
  });
  await t.test('account deletion cascades its nutrition history and private metadata',async()=>{
   await db.query('delete from auth.users where id=$1',[alice]);for(const table of ['nutrition_targets','nutrition_target_versions','custom_foods','food_entries','shopping_batches','shopping_items'])assert.equal((await db.query(`select count(*)::int n from public.${table} where user_id=$1`,[alice])).rows[0].n,0);
   assert.equal((await db.query('select count(*)::int n from private.nutrition_advice_requests where user_id=$1',[alice])).rows[0].n,0);
  });
 }finally{await db.close();}
});

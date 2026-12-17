import { emptyNutrients, scaleNutrients, sumNutrients, validLocalDate, validateNutritionFacts, validateNutritionTarget } from '../../../shared/nutrition';
import type { CustomFood, FoodEntry, FoodEntryDraft, NutritionTarget, NutritionTargetDraft, NutritionTotals, ShoppingBatchDraft, ShoppingItem } from '../../../shared/nutrition';
import type { Meal } from './api';
import { supabase } from './supabase';

async function client() {
  if (!supabase) throw new Error('The service is not configured yet.');
  const {data,error}=await supabase.auth.getSession(); const token=data.session?.access_token;
  if(error || !token) throw new Error('Sign in again to access your nutrition.');
  const verified=await supabase.auth.getUser(token);
  if(verified.error || !verified.data.user || verified.data.user.is_anonymous) throw new Error('Sign in again to access your nutrition.');
  return {db:supabase,token,userId:verified.data.user.id};
}
async function account(userId:string) { const {data}=await supabase!.auth.getSession(); if(data.session?.user.id!==userId) throw new Error('Your account changed. Reopen your nutrition.'); }
function fail(error:{code?:string;message:string}|null) { if(!error)return; if(error.code==='40001') throw new Error('This item changed or the request was already used. Refresh before saving.'); if(['42P01','PGRST202','PGRST205'].includes(error.code??'')) throw new Error('Nutrition cloud storage is not available yet.'); throw new Error(error.message); }
async function rpc<T>(name:string,args:Record<string,unknown>):Promise<T> {
  const {db,token,userId}=await client();const {data,error}=await db.rpc(name,args).setHeader('Authorization',`Bearer ${token}`);await account(userId);fail(error);
  if(!name.startsWith('delete_')){
    const receipts=Array.isArray(data)?data:[data];
    if(receipts.length===0 || receipts.some(row=>!row || row.user_id!==userId || (args.p_id!==undefined && row.id!==args.p_id) || (args.p_batch_id!==undefined && row.batch_id!==args.p_batch_id)))throw new Error('The save receipt could not be verified. Retry the same request.');
  }
  return data as T;
}
type NutritionClient = Awaited<ReturnType<typeof client>>;
async function targetUsing({db,token,userId}:NutritionClient):Promise<NutritionTarget|null> {const {data,error}=await db.from('nutrition_targets').select('*').eq('user_id',userId).maybeSingle().setHeader('Authorization',`Bearer ${token}`);await account(userId);fail(error);return data as NutritionTarget|null;}
export async function loadNutritionTarget():Promise<NutritionTarget|null> {return targetUsing(await client());}
export async function saveNutritionTarget(value:NutritionTargetDraft):Promise<NutritionTarget> {if(!validateNutritionTarget(value))throw new Error('Enter calorie and macro targets that agree within 5% or 50 kcal.');return rpc('save_nutrition_target',{p_kcal:value.kcal,p_protein_g:value.proteinG,p_carbs_g:value.carbsG,p_fat_g:value.fatG,p_source:value.source,p_rationale:value.rationale,p_expected_version:value.expectedVersion});}
export async function loadFoodEntriesRange(fromDate:string,toDate:string):Promise<FoodEntry[]> {
  if(!validLocalDate(fromDate)||!validLocalDate(toDate)||fromDate>toDate)throw new Error('Choose valid dates.');
  return entriesUsing(await client(),fromDate,toDate);
}
async function entriesUsing({db,token,userId}:NutritionClient,fromDate:string,toDate:string):Promise<FoodEntry[]> {
  const rows:FoodEntry[]=[];
  for(let offset=0;;){const {data,error}=await db.from('food_entries').select('*').eq('user_id',userId).gte('local_date',fromDate).lte('local_date',toDate).is('deleted_at',null).order('local_date').order('created_at').order('id').range(offset,offset+499).setHeader('Authorization',`Bearer ${token}`);await account(userId);fail(error);rows.push(...(data??[]) as FoodEntry[]);if(!data?.length)return rows;offset+=data.length;if(offset>100000)throw new Error('Too many records to load safely. Choose a shorter date range.');}
}
export const loadFoodEntries=(localDate:string)=>loadFoodEntriesRange(localDate,localDate);
export async function logFoodEntry(value:FoodEntryDraft):Promise<FoodEntry> {if(!validLocalDate(value.localDate)||!validateNutritionFacts(value.facts))throw new Error('Check the food label and date before recording.');scaleNutrients(value.facts,value.quantity,value.unit);return rpc('log_food_entry',{p_id:value.id,p_local_date:value.localDate,p_meal_slot:value.mealSlot,p_quantity:value.quantity,p_unit:value.unit,p_facts:value.facts,p_note:value.note});}
export async function deleteFoodEntry(id:string):Promise<void> {await rpc('delete_food_entry',{p_id:id});}
export async function loadCustomFoods():Promise<CustomFood[]> {const {db,token,userId}=await client();const rows:CustomFood[]=[];for(let offset=0;;){const {data,error}=await db.from('custom_foods').select('*').eq('user_id',userId).order('created_at',{ascending:false}).order('id').range(offset,offset+499).setHeader('Authorization',`Bearer ${token}`);await account(userId);fail(error);rows.push(...(data??[]) as CustomFood[]);if(!data?.length)return rows;offset+=data.length;if(offset>100000)throw new Error('Too many records to load safely. Choose a shorter date range.');}}
export async function saveCustomFood(value:{id:string;facts:CustomFood['facts']}):Promise<CustomFood> {if(!validateNutritionFacts(value.facts)||value.facts.source.kind!=='user_label')throw new Error('Use your own label details for a custom food.');return rpc('save_custom_food',{p_id:value.id,p_facts:value.facts});}
export async function loadShoppingList():Promise<ShoppingItem[]> {const {db,token,userId}=await client();const rows:ShoppingItem[]=[];for(let offset=0;;){const {data,error}=await db.from('shopping_items').select('*').eq('user_id',userId).is('deleted_at',null).order('created_at').order('id').range(offset,offset+499).setHeader('Authorization',`Bearer ${token}`);await account(userId);fail(error);rows.push(...(data??[]) as ShoppingItem[]);if(!data?.length)return rows;offset+=data.length;if(offset>100000)throw new Error('Too many records to load safely. Choose a shorter date range.');}}
export async function addShoppingItems(value:ShoppingBatchDraft):Promise<ShoppingItem[]> {return rpc('add_shopping_items',{p_batch_id:value.batchId,p_plan_id:value.sourcePlanId,p_plan_version:value.sourcePlanVersion,p_item_index:value.sourceItemIndex,p_items:value.items});}
export async function setShoppingItemChecked(id:string,checked:boolean):Promise<ShoppingItem> {return rpc('set_shopping_item_checked',{p_id:id,p_checked:checked});}
export async function deleteShoppingItem(id:string):Promise<void> {await rpc('delete_shopping_item',{p_id:id});}
export type NutritionDay = {target:NutritionTarget|null;foodEntries:FoodEntry[];legacyMeals:Meal[];totals:NutritionTotals};
export async function loadNutritionDay(localDate:string):Promise<NutritionDay> {
  if(!validLocalDate(localDate))throw new Error('Choose a valid date.');
  const ctx=await client(),{db,token,userId}=ctx;
  const start=new Date(`${localDate}T00:00:00`),end=new Date(start);end.setDate(end.getDate()+1);
  const legacyMeals:Meal[]=[];
  for(let offset=0;;){const {data,error}=await db.from('meals').select('*').eq('user_id',userId).gte('logged_at',start.toISOString()).lt('logged_at',end.toISOString()).order('logged_at').order('id').range(offset,offset+499).setHeader('Authorization',`Bearer ${token}`);await account(userId);fail(error);legacyMeals.push(...(data??[]) as Meal[]);if(!data?.length)break;offset+=data.length;if(offset>100000)throw new Error('Too many records to load safely. Choose a shorter date range.');}
  const [target,foodEntries]=await Promise.all([targetUsing(ctx),entriesUsing(ctx,localDate,localDate)]);await account(userId);
  const legacy=legacyMeals.map(row=>({...emptyNutrients(),kcal:row.kcal,proteinG:row.protein_g,carbsG:row.carbs_g,fatG:row.fat_g}));
  return {target,foodEntries,legacyMeals,totals:sumNutrients([...foodEntries.map(row=>row.nutrients),...legacy])};
}

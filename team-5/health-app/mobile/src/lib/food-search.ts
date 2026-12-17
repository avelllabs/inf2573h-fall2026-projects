import { FunctionsHttpError } from '@supabase/supabase-js';
import {validateNutritionFacts,type NutritionFacts} from '../../../shared/nutrition';
import {parseNutritionAdviceInput,parseNutritionAdviceResult,type NutritionAdviceInput,type NutritionAdviceResult} from '../../../shared/nutrition-advice';
import {normalizeFoodBarcode,type FoodDetailResult,type FoodProvenance,type FoodServing} from '../../../shared/food-catalog';
import {supabase} from './supabase';
export type FoodDetail=FoodDetailResult;
async function invoke(name:string,body:unknown,signal?:AbortSignal){
 if(!supabase)throw new Error('The service is not configured.');
 const {data:session,error:sessionError}=await supabase.auth.getSession();const userId=session.session?.user.id,token=session.session?.access_token;
 if(sessionError||!userId||!token)throw new Error('Sign in to search foods.');
 const {data,error}=await supabase.functions.invoke(name,{body:body as Record<string,unknown>,signal,timeout:70000,headers:{Authorization:`Bearer ${token}`}});
 const current=await supabase.auth.getSession();if(current.error||current.data.session?.user.id!==userId)throw new Error('Your account changed. Reopen this page.');
 if(error){if(error instanceof FunctionsHttpError){let message;try{const detail=await error.context.json();message=typeof detail.error==='string'?detail.error:detail.error?.message;}catch{}if(typeof message==='string'&&message.length<500)throw new Error(message);}throw new Error('The request could not be confirmed. Please try again.');}return data;
}
export async function searchFoods(query:string,locale:string,signal?:AbortSignal):Promise<{foods:NutritionFacts[];total:number;release:string}>{
 const data=await invoke('food-lookup',{action:'search',query,locale:locale==='zh-CN'?'zh-CN':locale.startsWith('fr')?'fr-CA':'en'},signal);
 if(!data||!Array.isArray(data.foods)||data.foods.length>20||!data.foods.every(validateNutritionFacts)||!Number.isInteger(data.total)||data.total<data.foods.length||data.total>1000000||typeof data.release!=='string'||!data.release.trim()||data.release.length>160)throw new Error('The food search response could not be verified.');
 return {foods:data.foods,total:data.total,release:data.release};
}
const object=(value:unknown):value is Record<string,unknown>=>Boolean(value)&&typeof value==='object'&&!Array.isArray(value);
function serving(value:unknown):value is FoodServing{return object(value)&&typeof value.id==='string'&&value.id.length>0&&value.id.length<=160&&typeof value.label==='string'&&value.label.length>0&&value.label.length<=500&&(value.labelFr===null||typeof value.labelFr==='string')&&typeof value.grams==='number'&&Number.isFinite(value.grams)&&value.grams>0;}
function provenance(value:unknown):value is FoodProvenance{return object(value)&&typeof value.attribution==='string'&&value.attribution.length<=2000&&(value.licenseUrl===null||typeof value.licenseUrl==='string'&&/^https:\/\//.test(value.licenseUrl))&&(value.publishedOn===null||typeof value.publishedOn==='string')&&(value.updatedOn===null||typeof value.updatedOn==='string')&&['cnf_composition','official_canadian_menu','community_listed','not_confirmed'].includes(value.canadianMarketEvidence as string);}
export async function lookupFood(input:{id:string}|{barcode:string},signal?:AbortSignal):Promise<FoodDetail>{
 const request='id'in input?{action:'detail',id:input.id}:{action:'barcode',barcode:normalizeFoodBarcode(input.barcode)};
 const data=await invoke('food-lookup',request,signal);
 if(!data||(data.food!==null&&!validateNutritionFacts(data.food)))throw new Error('The nutrition data could not be verified.');
 if(data.food){
  if('id'in request&&data.food.foodId!==request.id)throw new Error('The returned food did not match the selected item.');
  if('barcode'in request&&(data.food.barcode!==request.barcode||data.food.foodId!==`off:${request.barcode}`))throw new Error('The returned product did not match the scanned barcode.');
 }
 if(!Array.isArray(data.servings)||data.servings.length>1000||!data.servings.every(serving)||!Array.isArray(data.warnings)||data.warnings.length>20||!data.warnings.every((w:unknown)=>typeof w==='string'&&w.length<=2000)||(data.provenance!==null&&!provenance(data.provenance)))throw new Error('The food portion or source data could not be verified.');
 return {food:data.food,servings:data.servings,provenance:data.provenance,warnings:data.warnings};
}
export async function requestNutritionAdvice(input:NutritionAdviceInput,signal?:AbortSignal):Promise<NutritionAdviceResult>{const parsed=parseNutritionAdviceInput(input);const data=await invoke('nutrition-advice',parsed,signal);if(!data||data.request_id!==parsed.request_id)throw new Error('The advice response could not be verified.');return parseNutritionAdviceResult(data.result);}

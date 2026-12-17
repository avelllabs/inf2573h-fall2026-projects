import { targetFromMacroSplit } from './nutrition.ts';
export type NutritionAdviceInput = { request_id:string; locale:'en'|'zh-CN'; kcal:number; goal:'maintain'|'build_muscle'|'manage_weight'; preferences:string; adult_reference_confirmed:true };
export type NutritionAdviceResult = { protein_percent:number; carbs_percent:number; fat_percent:number; rationale:string };
export function parseNutritionAdviceInput(value:unknown):NutritionAdviceInput {
  const v=value as NutritionAdviceInput;
  if(!v || typeof v!=='object' || Array.isArray(v) || Object.keys(v).length!==6 || !['request_id','locale','kcal','goal','preferences','adult_reference_confirmed'].every(key=>Object.hasOwn(v,key)) || typeof v.request_id!=='string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v.request_id) || !['en','zh-CN'].includes(v.locale) || !Number.isFinite(v.kcal) || v.kcal<1200 || v.kcal>6000 || Math.abs(v.kcal*100-Math.round(v.kcal*100))>1e-7 || !['maintain','build_muscle','manage_weight'].includes(v.goal) || typeof v.preferences!=='string' || v.preferences.length>500 || v.adult_reference_confirmed!==true) throw new Error('Check the adult reference confirmation and use a daily energy target from 1,200 to 6,000 kcal for AI allocation.');
  return {request_id:v.request_id,locale:v.locale,kcal:v.kcal,goal:v.goal,preferences:v.preferences,adult_reference_confirmed:true};
}
export function parseNutritionAdviceResult(value:unknown):NutritionAdviceResult {
  const v=value as NutritionAdviceResult;
  if(!v || typeof v!=='object' || Object.keys(v).length!==4 || ![v.protein_percent,v.carbs_percent,v.fat_percent].every(Number.isInteger) || v.protein_percent<10 || v.protein_percent>35 || v.carbs_percent<45 || v.carbs_percent>65 || v.fat_percent<20 || v.fat_percent>35 || v.protein_percent+v.carbs_percent+v.fat_percent!==100 || typeof v.rationale!=='string' || !v.rationale.trim() || v.rationale.length>1500) throw new Error('The AI macro allocation could not be verified.');
  return {protein_percent:v.protein_percent,carbs_percent:v.carbs_percent,fat_percent:v.fat_percent,rationale:v.rationale};
}
export function adviceTarget(kcal:number,value:NutritionAdviceResult){const result=parseNutritionAdviceResult(value);return targetFromMacroSplit(kcal,{protein:result.protein_percent,carbs:result.carbs_percent,fat:result.fat_percent});}

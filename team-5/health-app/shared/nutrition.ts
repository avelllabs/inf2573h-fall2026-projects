/** Canadian label-shaped amounts; missing data is null, never a fabricated zero. */
export const NUTRIENT_KEYS = ['kcal','fatG','saturatedFatG','transFatG','carbsG','fibreG','sugarsG','proteinG','cholesterolMg','sodiumMg','potassiumMg','calciumMg','ironMg'] as const;
export type NutrientKey = typeof NUTRIENT_KEYS[number];
export type Nutrients = Record<NutrientKey, number | null>;
export type FoodState = 'raw' | 'cooked' | 'as_sold' | 'prepared' | 'unspecified';
export type MealSlot = 'breakfast' | 'lunch' | 'dinner' | 'snack';
export type NutritionFacts = {
  schemaVersion: 1; foodId: string | null; name: string; brand: string | null; barcode: string | null;
  serving: { amount: number; unit: 'g' | 'ml' | 'serving'; household: string | null }; state: FoodState;
  nutrients: Nutrients;
  source: { kind: 'cnf' | 'canadian_chain' | 'open_food_facts' | 'user_label' | 'recipe_estimate'; reference: string; retrievedAt: string | null };
  notes: string | null;
};
export type NutritionTarget = { user_id: string; kcal: number; protein_g: number; carbs_g: number; fat_g: number; source: 'manual' | 'ai'; rationale: string; version: number; updated_at: string };
export type NutritionTargetDraft = { kcal: number; proteinG: number; carbsG: number; fatG: number; source: 'manual' | 'ai'; rationale: string; expectedVersion: number };
export type FoodEntryDraft = { id: string; localDate: string; mealSlot: MealSlot; quantity: number; unit: 'g' | 'ml' | 'serving'; facts: NutritionFacts; note: string };
export type FoodEntry = { id: string; user_id: string; local_date: string; meal_slot: MealSlot; quantity: number; unit: 'g' | 'ml' | 'serving'; facts: NutritionFacts; nutrients: Nutrients; note: string; created_at: string; deleted_at: string | null };
export type CustomFood = { id: string; user_id: string; facts: NutritionFacts; created_at: string };
export type FoodPlanItem = { quantity: number; unit: 'g' | 'ml' | 'serving'; facts: NutritionFacts };
export type ShoppingItemDraft = { name: string; amount: number; unit: 'g' | 'ml' | 'count'; state: FoodState; note: string };
export type ShoppingBatchDraft = { batchId: string; sourcePlanId: string | null; sourcePlanVersion: number | null; sourceItemIndex: number | null; items: ShoppingItemDraft[] };
export type ShoppingItem = ShoppingItemDraft & { id: string; user_id: string; batch_id: string; item_index: number; source_plan_id: string | null; source_plan_version: number | null; source_item_index: number | null; checked: boolean; deleted_at: string | null; created_at: string; updated_at: string };
export type NutritionTotals = { known: Nutrients; complete: Record<NutrientKey, boolean>; missingCounts: Record<NutrientKey, number>; entryCount: number };

const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const keys = (v: Record<string, unknown>, expected: readonly string[]) => Object.keys(v).length === expected.length && expected.every(k => Object.hasOwn(v,k));
const text = (v: unknown, min: number, max: number): v is string => typeof v === 'string' && v.trim().length >= min && v.length <= max;
const nullableText = (v: unknown, max: number) => v === null || text(v,1,max);
const number = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const decimal = (v: unknown, min: number, max: number): v is number => number(v,min,max) && Math.abs(v*100-Math.round(v*100)) < 1e-7;
export const isFoodState = (v: unknown): v is FoodState => ['raw','cooked','as_sold','prepared','unspecified'].includes(v as string);
export const validLocalDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && v >= '1900-01-01' && v <= '2100-12-31' && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0,10) === v;
export function emptyNutrients(): Nutrients { return Object.fromEntries(NUTRIENT_KEYS.map(k => [k,null])) as Nutrients; }
export function validateNutritionFacts(v: unknown): v is NutritionFacts {
  if (!object(v) || !keys(v,['schemaVersion','foodId','name','brand','barcode','serving','state','nutrients','source','notes']) || v.schemaVersion !== 1 || !text(v.name,1,240) || !nullableText(v.brand,160) || !nullableText(v.notes,2000) || !isFoodState(v.state)) return false;
  if (v.foodId !== null && !(typeof v.foodId === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,159}$/.test(v.foodId))) return false;
  if (v.barcode !== null && !(typeof v.barcode === 'string' && /^(?:\d{8}|\d{12}|\d{13}|\d{14})$/.test(v.barcode))) return false;
  const s=v.serving,n=v.nutrients,p=v.source;
  return object(s) && keys(s,['amount','unit','household']) && number(s.amount,0.001,10000) && ['g','ml','serving'].includes(s.unit as string) && nullableText(s.household,240) && (s.unit !== 'serving' || (s.amount===1 && text(s.household,1,240)))
    && object(n) && keys(n,NUTRIENT_KEYS) && NUTRIENT_KEYS.every(k => n[k] === null || number(n[k],0,k === 'kcal' ? 100000 : k.endsWith('Mg') ? 10000000 : 10000))
    && object(p) && keys(p,['kind','reference','retrievedAt']) && ['cnf','canadian_chain','open_food_facts','user_label','recipe_estimate'].includes(p.kind as string) && text(p.reference,1,1000)
    && (p.retrievedAt === null || (typeof p.retrievedAt === 'string' && p.retrievedAt.length <= 40 && !Number.isNaN(Date.parse(p.retrievedAt))));
}
export function scaleNutrients(facts: NutritionFacts, quantity: number, unit: 'g'|'ml'|'serving'): Nutrients {
  if (!validateNutritionFacts(facts) || !decimal(quantity,0.01,10000) || unit !== facts.serving.unit) throw new Error('Use a positive quantity in the label’s unit; grams and millilitres cannot be interchanged.');
  const [qN,qD]=decimalRatio(quantity),[bN,bD]=decimalRatio(facts.serving.amount);
  return Object.fromEntries(NUTRIENT_KEYS.map(k => {
    const value=facts.nutrients[k]; if(value===null)return[k,null];
    const[n,d]=decimalRatio(value);
    return[k,roundedHundredths(n*qN*bD,d*qD*bN)];
  })) as Nutrients;
}
/** Use the same decimal representation JSON sends to PostgreSQL numeric. */
function decimalRatio(value:number):[bigint,bigint] {
  const [significand,exponent='0']=String(value).toLowerCase().split('e');
  const [whole,fraction='']=significand.split('.');const scale=fraction.length-Number(exponent),digits=BigInt(whole+fraction);
  return scale>=0?[digits,10n**BigInt(scale)]:[digits*10n**BigInt(-scale),1n];
}
function roundedHundredths(n:bigint,d:bigint):number {return Number((n*200n+d)/(d*2n))/100;}
export function validateFoodPlanItem(v: unknown): v is FoodPlanItem {
  return object(v) && keys(v,['quantity','unit','facts']) && validateNutritionFacts(v.facts) && decimal(v.quantity,0.01,10000) && v.unit === v.facts.serving.unit;
}
export function sumNutrients(rows: Nutrients[]): NutritionTotals {
  const known=emptyNutrients(), complete={} as NutritionTotals['complete'],missingCounts={} as NutritionTotals['missingCounts'];
  for (const k of NUTRIENT_KEYS) {
    missingCounts[k]=rows.filter(r=>r[k]===null).length;complete[k]=rows.length>0&&missingCounts[k]===0;
    const available=rows.filter(r=>r[k]!==null);let n=0n,d=1n;
    for(const row of available){const[a,b]=decimalRatio(row[k]!);if(b>d){n=n*(b/d)+a;d=b;}else n+=a*(d/b);}
    known[k]=available.length?roundedHundredths(n,d):null;
  }
  return {known,complete,missingCounts,entryCount:rows.length};
}
export function validateNutritionTarget(v: unknown): v is NutritionTargetDraft {
  if (!object(v) || !keys(v,['kcal','proteinG','carbsG','fatG','source','rationale','expectedVersion']) || !decimal(v.kcal,500,10000) || !decimal(v.proteinG,0,1000) || !decimal(v.carbsG,0,2000) || !decimal(v.fatG,0,1000) || !['manual','ai'].includes(v.source as string) || !text(v.rationale,0,2000) || !number(v.expectedVersion,0,2147483646) || !Number.isInteger(v.expectedVersion)) return false;
  return Math.abs(v.proteinG*4+v.carbsG*4+v.fatG*9-v.kcal) <= Math.max(50,v.kcal*0.05);
}
export function targetFromMacroSplit(kcal: number, split: { protein: number; carbs: number; fat: number }): Pick<NutritionTargetDraft,'kcal'|'proteinG'|'carbsG'|'fatG'> {
  if (!decimal(kcal,500,10000) || !number(split.protein,0,100) || !number(split.carbs,0,100) || !number(split.fat,0,100) || Math.abs(split.protein+split.carbs+split.fat-100)>0.001) throw new Error('Macro percentages must total 100%.');
  return {kcal,proteinG:Math.round(kcal*split.protein/4)/100,carbsG:Math.round(kcal*split.carbs/4)/100,fatG:Math.round(kcal*split.fat/9)/100};
}
// Canadian 2022 label daily values for adults / age 4+; not personal intake targets.
export const CANADIAN_DAILY_VALUES = {fatG:75,saturatedAndTransFatG:20,fibreG:28,sugarsG:100,cholesterolMg:300,sodiumMg:2300,potassiumMg:3400,calciumMg:1300,ironMg:18} as const;
export const CANADIAN_DV_SOURCE = 'https://www.canada.ca/en/health-canada/services/technical-documents-labelling-requirements/table-daily-values/nutrition-labelling.html';
export const ADULT_EER_SOURCE = 'https://www.canada.ca/en/health-canada/services/food-nutrition/healthy-eating/dietary-reference-intakes/tables/equations-estimate-energy-requirement.html';
export type AdultEnergyInput = { age:number; sex:'male'|'female';heightCm:number;weightKg:number;activity:'inactive'|'low_active'|'active'|'very_active';generalAdultConfirmed:boolean };
/** 2023 adult maintenance equations. Confirmation excludes pregnancy/breastfeeding and therapeutic diets. */
export function estimateAdultMaintenance(input: AdultEnergyInput): number | null {
  const {age,sex,heightCm,weightKg,activity,generalAdultConfirmed}=input;
  if (generalAdultConfirmed!==true || !number(age,19,100) || !number(heightCm,100,250) || !number(weightKg,30,350) || !['male','female'].includes(sex)) return null;
  const coefficients={male:{inactive:[753.07,-10.83,6.50,14.10],low_active:[581.47,-10.83,8.30,14.94],active:[1004.82,-10.83,6.52,15.91],very_active:[-517.88,-10.83,15.61,19.11]},female:{inactive:[584.90,-7.01,5.72,11.71],low_active:[575.77,-7.01,6.60,12.14],active:[710.25,-7.01,6.54,12.34],very_active:[511.83,-7.01,9.07,12.56]}};
  const c=coefficients[sex][activity]; if(!c) return null;
  return Math.round(c[0]+c[1]*age+c[2]*heightCm+c[3]*weightKg);
}

/** Explicit body measurements only. Each immutable entry carries its own units and date. */
export const BODY_MEASUREMENT_BOUNDS = {weightKg:[10,500],heightCm:[50,250],waistCm:[10,300],hipCm:[10,300],chestCm:[10,300],upperArmCm:[5,150],thighCm:[5,200]} as const;
export type BodyMeasurementKey = keyof typeof BODY_MEASUREMENT_BOUNDS;
export type BodyMeasurements = Record<BodyMeasurementKey, number|null>;
export type BodyRecordDraft = BodyMeasurements & {id:string;localDate:string;ageYears:number|null;note:string;source:'manual'|'chat'};
export type BodyRecord = {id:string;user_id:string;local_date:string;weight_kg:number|null;height_cm:number|null;waist_cm:number|null;hip_cm:number|null;chest_cm:number|null;upper_arm_cm:number|null;thigh_cm:number|null;age_years:number|null;note:string;source:'manual'|'chat';bmi:number|null;created_at:string;deleted_at:string|null};
export const BODY_MEASUREMENT_KEYS=Object.keys(BODY_MEASUREMENT_BOUNDS) as BodyMeasurementKey[];
export const BMI_REFERENCE_SOURCE='https://www.canada.ca/en/health-canada/services/food-nutrition/healthy-eating/healthy-weights/canadian-guidelines-body-weight-classification-adults/questions-answers-public.html';
export const emptyBodyMeasurements=():BodyMeasurements=>({weightKg:null,heightCm:null,waistCm:null,hipCm:null,chestCm:null,upperArmCm:null,thighCm:null});
const decimal=(v:unknown,min:number,max:number):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max&&Math.abs(v*100-Math.round(v*100))<1e-7;
export function validBodyDate(v:unknown):v is string {return typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&v>='1900-01-01'&&v<='2100-12-31'&&!Number.isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;}
export function validateBodyRecordDraft(v:unknown):v is BodyRecordDraft {
 if(!v||typeof v!=='object'||Array.isArray(v))return false;
 const row=v as Record<string,unknown>,keys=['id','localDate','ageYears','note','source',...BODY_MEASUREMENT_KEYS];
 if(Object.keys(row).length!==keys.length||!keys.every(k=>Object.hasOwn(row,k))||typeof row.id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(row.id)||!validBodyDate(row.localDate)||typeof row.note!=='string'||row.note.length>2000||!['manual','chat'].includes(row.source as string))return false;
 if(row.ageYears!==null&&(!decimal(row.ageYears,0,120)||!Number.isInteger(row.ageYears)))return false;
 return BODY_MEASUREMENT_KEYS.some(k=>row[k]!==null)&&BODY_MEASUREMENT_KEYS.every(k=>row[k]===null||decimal(row[k],BODY_MEASUREMENT_BOUNDS[k][0],BODY_MEASUREMENT_BOUNDS[k][1]));
}
export function calculateBmi(weightKg:number|null,heightCm:number|null):number|null {
 if(!decimal(weightKg,10,500)||!decimal(heightCm,50,250))return null;
 // Exact positive decimal rounding matches PostgreSQL numeric at half-tenth boundaries.
 const w=BigInt(Math.round(weightKg*100)),h=BigInt(Math.round(heightCm*100)),n=w*10000000n,d=h*h;
 return Number((n*2n+d)/(2n*d))/10;
}
export type AdultBmiCategory='below_reference'|'within_reference'|'above_reference'|'high_reference';
/** General adult reference only; use the raw ratio so display rounding cannot change the band. */
export function adultBmiCategory(weightKg:number|null,heightCm:number|null,ageYears:number|null):AdultBmiCategory|null {
 if(ageYears===null||!Number.isInteger(ageYears)||ageYears<18||ageYears>120||calculateBmi(weightKg,heightCm)===null)return null;
 const ratio=weightKg!/(heightCm!/100)**2;
 return ratio<18.5?'below_reference':ratio<25?'within_reference':ratio<30?'above_reference':'high_reference';
}

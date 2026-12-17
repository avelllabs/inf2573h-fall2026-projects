import { calculateBmi, validBodyDate, validateBodyRecordDraft } from '../../../shared/body';
import type { BodyRecord, BodyRecordDraft } from '../../../shared/body';
import { supabase } from './supabase';
async function client(){if(!supabase)throw new Error('The service is not configured yet.');const {data,error}=await supabase.auth.getSession(),token=data.session?.access_token;if(error||!token)throw new Error('Sign in again to access your body records.');const verified=await supabase.auth.getUser(token);if(verified.error||!verified.data.user||verified.data.user.is_anonymous)throw new Error('Sign in again to access your body records.');return {db:supabase,token,userId:verified.data.user.id};}
async function account(userId:string){const {data}=await supabase!.auth.getSession();if(data.session?.user.id!==userId)throw new Error('Your account changed. Reopen your body records.');}
function fail(error:{code?:string;message:string}|null){if(!error)return;if(['42P01','PGRST202','PGRST205'].includes(error.code??''))throw new Error('Body record cloud storage is not available yet.');if(error.code==='40001')throw new Error('This record ID has already been used. Refresh before recording again.');throw new Error(error.message);}
export async function loadBodyRecords(fromDate='1900-01-01',toDate='2100-12-31'):Promise<BodyRecord[]>{
 if(!validBodyDate(fromDate)||!validBodyDate(toDate)||fromDate>toDate)throw new Error('Choose a valid date range.');
 const {db,token,userId}=await client(),rows:BodyRecord[]=[];
 for(let offset=0;;){const {data,error}=await db.from('body_records').select('*').eq('user_id',userId).gte('local_date',fromDate).lte('local_date',toDate).is('deleted_at',null).order('local_date',{ascending:false}).order('created_at',{ascending:false}).order('id').range(offset,offset+499).setHeader('Authorization',`Bearer ${token}`);await account(userId);fail(error);if(!data?.length)return rows;rows.push(...data as BodyRecord[]);offset+=data.length;if(offset>100000)throw new Error('Choose a shorter date range to load these records.');}
}
export async function saveBodyRecord(value:BodyRecordDraft):Promise<BodyRecord>{
 if(!validateBodyRecordDraft(value))throw new Error('Enter at least one valid measurement in kilograms or centimetres.');
 const {db,token,userId}=await client();const {data,error}=await db.rpc('save_body_record',{p_id:value.id,p_local_date:value.localDate,p_weight_kg:value.weightKg,p_height_cm:value.heightCm,p_waist_cm:value.waistCm,p_hip_cm:value.hipCm,p_chest_cm:value.chestCm,p_upper_arm_cm:value.upperArmCm,p_thigh_cm:value.thighCm,p_age_years:value.ageYears,p_note:value.note,p_source:value.source}).setHeader('Authorization',`Bearer ${token}`);await account(userId);fail(error);
 if(!data||data.id!==value.id||data.user_id!==userId||data.local_date!==value.localDate||data.weight_kg!==value.weightKg||data.height_cm!==value.heightCm||data.waist_cm!==value.waistCm||data.hip_cm!==value.hipCm||data.chest_cm!==value.chestCm||data.upper_arm_cm!==value.upperArmCm||data.thigh_cm!==value.thighCm||data.age_years!==value.ageYears||data.note!==value.note||data.source!==value.source||data.deleted_at!==null||data.bmi!==calculateBmi(value.weightKg,value.heightCm))throw new Error('The save receipt could not be verified. Retry the same body record.');
 return data as BodyRecord;
}
export async function deleteBodyRecord(id:string):Promise<void>{const {db,token,userId}=await client();const {error}=await db.rpc('delete_body_record',{p_id:id}).setHeader('Authorization',`Bearer ${token}`);await account(userId);fail(error);}

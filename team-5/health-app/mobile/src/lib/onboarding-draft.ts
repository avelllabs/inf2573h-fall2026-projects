import {Platform} from 'react-native';
import * as SecureStore from 'expo-secure-store';
/** Optional answers only; profile identity, actual records and coach settings never enter a guest draft. */
export type OnboardingDraft={goal:string;available_minutes:string;considerations:string;experience:string;equipment:string;plan_period:string;diet_preferences:string;cuisine_preferences:string;meals_per_day:string;allergies:string;sleep_target_hours:string;usual_bedtime:string;usual_wake_time:string};
export const emptyDraft:OnboardingDraft=Object.freeze({goal:'',available_minutes:'',considerations:'',experience:'',equipment:'',plan_period:'',diet_preferences:'',cuisine_preferences:'',meals_per_day:'',allergies:'',sleep_target_hours:'',usual_bedtime:'',usual_wake_time:''});
export const draftFields=Object.keys(emptyDraft) as (keyof OnboardingDraft)[];
const key='form.onboarding.guest.v1';
const limit=2000;
const webDrafts=new Map<string,string>();
const nativeOptions={keychainAccessible:SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY};
function clearLegacyWeb(name:string){
 if(typeof sessionStorage!=='undefined')sessionStorage.removeItem(name);
 if(typeof localStorage!=='undefined')localStorage.removeItem(name);
}
function readWeb(name:string){
 const text=webDrafts.get(name)??(typeof sessionStorage==='undefined'?null:sessionStorage.getItem(name));
 // Move the legacy tab draft to memory before removing its browser-storage copy.
 if(text!==null)webDrafts.set(name,text);clearLegacyWeb(name);return text;
}
/** Older and current card answers survive; fields absent in an older draft stay unanswered. */
export function normalizeDraft(value:unknown):OnboardingDraft{
 const source=value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:{};
 return Object.fromEntries(draftFields.map(field=>[field,typeof source[field]==='string'?source[field].slice(0,limit):''])) as OnboardingDraft;
}
/** Pre-fill from a saved profile. Missing values stay empty (unknown); numbers keep their exact saved value. */
export function draftFromProfile(profile:Partial<Record<keyof OnboardingDraft,unknown>>|null|undefined):OnboardingDraft{
 return Object.fromEntries(draftFields.map(field=>{
  const value=profile?.[field];
  return [field,typeof value==='string'?value:typeof value==='number'&&Number.isFinite(value)?String(value):''];
 })) as OnboardingDraft;
}
export async function readDraft():Promise<OnboardingDraft|null>{
 const text=await readStoredText(key);
 if(!text)return null;
 try{const parsed:unknown=JSON.parse(text);return parsed&&typeof parsed==='object'&&!Array.isArray(parsed)?normalizeDraft(parsed):null;}catch{return null;}
}
export async function writeDraft(draft:OnboardingDraft){
 const operation=(progressQueues.get(key)??Promise.resolve()).catch(()=>{}).then(()=>storeText(key,JSON.stringify(normalizeDraft(draft))));
 progressQueues.set(key,operation);await operation;
}
export async function clearDraft(){
 const operation=(progressQueues.get(key)??Promise.resolve()).catch(()=>{}).then(()=>clearStoredText(key));
 progressQueues.set(key,operation);await operation;await clearOnboardingProgress();
}

/** Full flow progress is separate from the backwards-compatible preference-only guest draft. */
export type OnboardingProgress={draft:OnboardingDraft;base:OnboardingDraft;step:number;questionId?:string};
function progressKey(owner?:string){
 // Hex preserves identity without collisions and uses only SecureStore-supported key characters.
 return 'form.onboarding.progress.v2.'+(owner?'account.'+Array.from(owner).map(char=>char.codePointAt(0)!.toString(16)).join('-'):'guest');
}
type ProgressManifest={format:'chunks-v1';revision:string;count:number};
const progressQueues=new Map<string,Promise<void>>();
const retiredOwners=new Set<string>();
// Two 13-field snapshots may contain 52,000 characters. JSON can expand each
// control character to six bytes; this bound still covers that complete envelope.
const maxProgressChunks=1024;
function manifest(text:string|null):ProgressManifest|null{
 if(!text)return null;
 try{const value=JSON.parse(text);return value?.format==='chunks-v1'&&typeof value.revision==='string'&&/^[a-z0-9-]+$/.test(value.revision)&&Number.isInteger(value.count)&&value.count>0&&value.count<=maxProgressChunks?value:null;}catch{return null;}
}
async function removeChunks(name:string,value:ProgressManifest|null){
 if(value)await Promise.all(Array.from({length:value.count},(_,index)=>SecureStore.deleteItemAsync(`${name}.${value.revision}.${index}`)));
}
type PendingChunks={next:ProgressManifest;previous:ProgressManifest|null};
async function pendingChunks(name:string):Promise<PendingChunks|null>{
 const text=await SecureStore.getItemAsync(name+'.pending');if(!text)return null;
 const value=JSON.parse(text),next=manifest(JSON.stringify(value?.next)),previous=value?.previous===null?null:manifest(JSON.stringify(value?.previous));
 if(!next||(value?.previous!==null&&!previous))throw new Error('The saved draft cleanup is invalid.');return {next,previous};
}
async function recoverPendingChunks(name:string){
 const pending=await pendingChunks(name);if(!pending)return;
 const current=manifest(await SecureStore.getItemAsync(name));
 await removeChunks(name,current?.revision===pending.next.revision?pending.previous:pending.next);
 await SecureStore.deleteItemAsync(name+'.pending');
}
async function readStoredText(name:string){
 let text=Platform.OS==='web'?readWeb(name):await SecureStore.getItemAsync(name);
 if(Platform.OS!=='web'){
  const stored=manifest(text);
  if(stored){const chunks=await Promise.all(Array.from({length:stored.count},(_,index)=>SecureStore.getItemAsync(`${name}.${stored.revision}.${index}`)));if(chunks.some(chunk=>chunk===null))throw new Error('The saved draft is incomplete.');text=chunks.join('');}
 }
 return text;
}
async function clearStoredText(name:string){
 if(Platform.OS==='web'){webDrafts.delete(name);clearLegacyWeb(name);}
 else{
  const previous=manifest(await SecureStore.getItemAsync(name)),pending=await pendingChunks(name);
  await removeChunks(name,previous);await removeChunks(name,pending?.next??null);await removeChunks(name,pending?.previous??null);
  await SecureStore.deleteItemAsync(name);await SecureStore.deleteItemAsync(name+'.pending');
 }
}
export async function readOnboardingProgress(owner?:string):Promise<OnboardingProgress|null>{
 if(owner&&retiredOwners.has(owner))return null;
 const name=progressKey(owner);
 const text=await readStoredText(name);
 if(owner&&retiredOwners.has(owner))return null;
 if(!text)return null;
 try{
  const value=JSON.parse(text);
  if(!value||typeof value!=='object'||!value.draft||typeof value.draft!=='object'||!value.base||typeof value.base!=='object'||!Number.isInteger(value.step)||value.step<0||value.step>16)return null;
  const questionId=typeof value.questionId==='string'&&/^[a-z_]{1,40}$/.test(value.questionId)?value.questionId:undefined;
  return {draft:normalizeDraft(value.draft),base:normalizeDraft(value.base),step:value.step,...(questionId?{questionId}:{})};
 }catch{return null;}
}
export async function writeOnboardingProgress(value:OnboardingProgress,owner?:string){
 if(owner&&retiredOwners.has(owner))throw new Error('ACCOUNT_DELETED');
 const name=progressKey(owner);
 const operation=(progressQueues.get(name)??Promise.resolve()).catch(()=>{}).then(()=>owner&&retiredOwners.has(owner)?undefined:storeOnboardingProgress(value,owner));
 progressQueues.set(name,operation);await operation;
}
async function storeOnboardingProgress(value:OnboardingProgress,owner?:string){
 const name=progressKey(owner),text=JSON.stringify({draft:normalizeDraft(value.draft),base:normalizeDraft(value.base),step:value.step,...(value.questionId?{questionId:value.questionId}:{})});
 await storeText(name,text);
}
async function storeText(name:string,text:string){
 if(Platform.OS==='web'){webDrafts.set(name,text);clearLegacyWeb(name);}
 else{
  // Small encrypted items avoid platform-specific large SecureStore-value failures.
  // Write a fresh generation first; commit its manifest only after every chunk exists.
  await recoverPendingChunks(name);
  const previous=manifest(await SecureStore.getItemAsync(name));
  const revision=Date.now().toString(36)+'-'+Math.random().toString(36).slice(2),chunks:string[]=[];
  for(let offset=0;offset<text.length;){let end=Math.min(offset+400,text.length);if(/[\uD800-\uDBFF]/.test(text[end-1]??''))end--;chunks.push(text.slice(offset,end));offset=end;}
  const next:ProgressManifest={format:'chunks-v1',revision,count:chunks.length};
  // Record all chunk identities before writing, including failed first saves.
  await SecureStore.setItemAsync(name+'.pending',JSON.stringify({next,previous}),nativeOptions);
  try{for(let index=0;index<chunks.length;index++)await SecureStore.setItemAsync(`${name}.${revision}.${index}`,chunks[index],nativeOptions);await SecureStore.setItemAsync(name,JSON.stringify(next),nativeOptions);}
  catch(error){try{await recoverPendingChunks(name);}catch{/* Keep the journal for deletion/retry. */}throw error;}
  try{await recoverPendingChunks(name);}catch{/* The committed draft remains valid; retry cleanup before another save. */}
 }
}
export async function clearOnboardingProgress(owner?:string){
 const name=progressKey(owner);
 const operation=(progressQueues.get(name)??Promise.resolve()).catch(()=>{}).then(()=>clearStoredText(name));
 progressQueues.set(name,operation);await operation;
}
/** Retirement drains chunk writes and keeps the manifest if any deletion fails, so cleanup can retry. */
export async function clearOnboardingForDeletedAccount(owner:string){
 if(!owner)throw new Error('ACCOUNT_REQUIRED');retiredOwners.add(owner);
 const name=progressKey(owner);
 const operation=(progressQueues.get(name)??Promise.resolve()).catch(()=>{}).then(async()=>{
  await clearStoredText(name);
 });
 progressQueues.set(name,operation);await operation;
}

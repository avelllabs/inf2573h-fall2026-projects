import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Crypto from 'expo-crypto';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import type { Plan } from './api';
import { AccountRequestError, accountRequest, assertRequestAccount } from './account-request';
import { scheduledItems, type ItemSchedule } from './plan-dashboard';
import { normalizeReminders, planReminders, upcomingWorkoutDates, type ReminderSettings } from './reminder-schedule';
import { supabase } from './supabase';
import type { PlanProgress } from './wellness';
import { isRestDayItem } from './workout-day-state';

export const remindersSupported = Platform.OS === 'ios' || Platform.OS === 'android';
const CHANNEL = 'reminders';
const key = (account: string) => `forme.reminders.v1.${encodeURIComponent(account)}`;
const tokenKey = (account: string) => `forme.push-token.v1.${encodeURIComponent(account)}`;
type Account = Awaited<ReturnType<typeof accountRequest>>;
export type ReminderStatus = { local: 'unknown'|'off'|'ready'|'error'|'permission'|'checking'; push: 'unknown'|'off'|'ready'|'unavailable'|'error'|'checking'; message: string; localMessage?:string; pushMessage?:string; confirmedAt?:string; scheduledCount?:number; nextReminderAt?:string; test?:'sending'|'accepted'|'received'|'failed'|'unknown'; testMessage?:string };
type Registration = {user_id:string;registration_id:string;platform:string;timezone:string;weekly_recap:boolean;comeback:boolean;confirmed_at:string};
const registrations=new Map<string,Registration>();
const tests=new Map<string,{id:string;registrationId:string}>();
const deletedAccounts=new Set<string>();
const statuses = new Map<string, ReminderStatus>();
const statusListeners = new Set<() => void>();
const initialStatus: ReminderStatus = {local:'unknown',push:'unknown',message:''};
export const getReminderStatus = (account: string) => statuses.get(account) ?? initialStatus;
export function onReminderStatus(listener: () => void) { statusListeners.add(listener); return () => { statusListeners.delete(listener); }; }
function status(account: string, patch: Partial<ReminderStatus>) {
  const previous=getReminderStatus(account),next={...previous,...patch};
  if(patch.local!==undefined)next.localMessage=patch.message??'';
  if(patch.push!==undefined)next.pushMessage=patch.message??'';
  next.message=[next.localMessage,next.pushMessage].filter(Boolean).join(' ');
  if(Object.entries(next).every(([name,value])=>Object.is(previous[name as keyof ReminderStatus],value)))return;
  statuses.set(account,next);statusListeners.forEach(listener=>listener());
}

if (remindersSupported) Notifications.setNotificationHandler({handleNotification:async notification=>{
  const owned=activeAccount!==null&&notification.request.content.data?.account===activeAccount;
  return {shouldShowBanner:owned,shouldShowList:owned,shouldPlaySound:false,shouldSetBadge:false};
}});

export async function loadReminderSettings(account: string): Promise<ReminderSettings> {
  const raw = await AsyncStorage.getItem(key(account));
  if (!raw) return normalizeReminders(null);
  try { return normalizeReminders(JSON.parse(raw)); }
  catch { throw new Error('Stored reminder settings could not be read. Try again before changing them.'); }
}
const storeSettings = (account: string, settings: ReminderSettings) => AsyncStorage.setItem(key(account),JSON.stringify(settings));
async function ensureChannel() { if(Platform.OS==='android')await Notifications.setNotificationChannelAsync(CHANNEL,{name:'Reminders',importance:Notifications.AndroidImportance.DEFAULT}); }
export type PermissionResult = 'granted'|'denied'|'blocked';
/** Permission prompts only follow an explicit turn-on action. */
export async function requestReminderPermission(): Promise<PermissionResult> {
  if(!remindersSupported)return 'blocked';
  await ensureChannel();const current=await Notifications.getPermissionsAsync();
  if(current.granted)return 'granted';if(!current.canAskAgain)return 'blocked';
  const asked=await Notifications.requestPermissionsAsync({ios:{allowAlert:true,allowBadge:false,allowSound:true}});
  return asked.granted?'granted':asked.canAskAgain?'denied':'blocked';
}
const permissionGranted = async () => remindersSupported && (await Notifications.getPermissionsAsync()).granted;

// Only the current signed-in mount owns the device queue. Input reads happen outside
// this queue; a slow database cannot prevent sign-out from clearing the device.
let epoch=0,activeAccount: string|null=null;
let deviceQueue: Promise<unknown>=Promise.resolve(),pushQueue: Promise<unknown>=Promise.resolve(),settingsQueue: Promise<unknown>=Promise.resolve();
const live=(account:string,at:number)=>!deletedAccounts.has(account)&&activeAccount===account&&epoch===at;
const contexts=new Map<string,Account>();
function device<T>(task:()=>Promise<T>):Promise<T>{const run=deviceQueue.then(task,task);deviceQueue=run.catch(()=>{});return run;}
function push<T>(task:()=>Promise<T>):Promise<T>{const run=pushQueue.then(task,task);pushQueue=run.catch(()=>{});return run;}
async function forAccount(account:string){if(deletedAccounts.has(account))throw new AccountRequestError('ACCOUNT_CHANGED','This account has been deleted.');const context=await accountRequest();if(context.userId!==account)throw new AccountRequestError('ACCOUNT_CHANGED','Your account changed. Reopen reminders.');contexts.set(account,context);return context;}
export function resumeReminderWork(account:string){if(!deletedAccounts.has(account)&&activeAccount!==account){epoch++;activeAccount=account;}}

/** Every network read uses the same bearer token and explicit owner, including pages. */
async function reminderInputs(context:Account,now:Date){
  const {db,userId,authorization}=context;
  const end=new Date(now.getFullYear(),now.getMonth(),now.getDate()+8);
  const from=now.toISOString().slice(0,10),through=end.toISOString().slice(0,10);
  const plansResult=await db.from('plans').select('*').eq('user_id',userId).eq('kind','workout').is('deleted_at',null).order('updated_at',{ascending:false}).limit(100).setHeader('Authorization',authorization);
  if(plansResult.error)throw new Error('Planned workouts could not refresh. Try syncing reminders again.');
  const plans=(plansResult.data??[]) as Plan[],ids=plans.map(plan=>plan.id);
  async function pages(table:'plan_item_schedule'|'plan_progress'){
    const rows: Record<string,unknown>[]=[];
    if(!ids.length)return rows;
    for(let offset=0;offset<20000;offset+=500){
      const query=db.from(table).select('*').eq('user_id',userId).in('plan_id',ids).order('plan_id').order('plan_version').order('item_index').range(offset,offset+499).setHeader('Authorization',authorization);
      const {data,error}=await query;await assertRequestAccount(context);
      if(error)throw new Error('Plan dates and completion could not refresh. Try syncing reminders again.');
      rows.push(...(data??[]));if(!data?.length||data.length<500)return rows;
    }
    throw new Error('There are too many plan records to schedule reliably.');
  }
  const [schedules,progress,checkIns]=await Promise.all([
    pages('plan_item_schedule'),pages('plan_progress'),
    db.from('check_ins').select('day').eq('user_id',userId).gte('day',from).lte('day',through).order('day').limit(10).setHeader('Authorization',authorization),
  ]);
  await assertRequestAccount(context);
  if(checkIns.error)throw new Error('Check-in status could not refresh. Try syncing reminders again.');
  return {workoutDates:upcomingWorkoutDates(scheduledItems(plans,schedules as ItemSchedule[],progress as PlanProgress[]).filter(row=>!isRestDayItem(row.item)),now),checkedInToday:false,checkedInUtcDays:(checkIns.data??[]).map(row=>row.day as string)};
}

/** Atomically ordered device replacement; stale work never clears a newer account's schedule. */
export async function syncLocalReminders(account:string,now=new Date()):Promise<void>{
  if(!remindersSupported)return;const at=epoch;if(!live(account,at))return;
  status(account,{local:'checking',message:''});
  try{
    const context=await forAccount(account),settings=await loadReminderSettings(account);
    if(!live(account,at))return;
    const permission=await permissionGranted();
    const inputs=settings.enabled&&permission?await reminderInputs(context,now):null;
    if(!live(account,at))return;
    await device(async()=>{
      if(!live(account,at))return;
      await Notifications.cancelAllScheduledNotificationsAsync();
      if(!live(account,at))return;
      if(!settings.enabled||!permission){status(account,{local:settings.enabled?'permission':'off',message:settings.enabled?'System notification permission is off. Open system settings to enable local reminders.':''});return;}
      await ensureChannel();
      const reminders=planReminders(settings,{now,...inputs!});
      try{
        for(const reminder of reminders){
          if(!live(account,at))break;
          await Notifications.scheduleNotificationAsync({identifier:reminder.id,content:{title:reminder.title,body:reminder.body,data:{account,kind:reminder.kind,url:reminder.kind==='workout'?'/train':'/today'}},trigger:{type:Notifications.SchedulableTriggerInputTypes.DATE,date:reminder.at,channelId:CHANNEL}});
        }
      }catch(error){await Notifications.cancelAllScheduledNotificationsAsync();throw error;}
      // This cleanup remains inside the queue, before a newer account can schedule.
      if(!live(account,at))await Notifications.cancelAllScheduledNotificationsAsync();
      else status(account,{local:'ready',message:'',scheduledCount:reminders.length,nextReminderAt:reminders[0]?.at.toISOString()});
    });
  }catch(error){if(live(account,at))status(account,{local:'error',message:'Local reminders could not refresh. Retry to use your latest plans and check-ins.'});throw error;}
}

const timeZone=()=>{try{return Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';}catch{return 'UTC';}};
async function readExpoToken(projectId:string,devicePushToken?:Notifications.DevicePushToken){
  let timer:ReturnType<typeof setTimeout>|undefined;
  try{return await Promise.race([Notifications.getExpoPushTokenAsync({projectId,...(devicePushToken?{devicePushToken}:{})}),new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new Error('Push token refresh timed out.')),15000);})]);}
  finally{clearTimeout(timer);}
}
async function unregisterNow(account:string,context?:Account){
  registrations.delete(account);
  if(deletedAccounts.has(account)){await AsyncStorage.removeItem(tokenKey(account));status(account,{push:'off',message:'',confirmedAt:undefined});return;}
  const token=await AsyncStorage.getItem(tokenKey(account));if(!token){status(account,{push:'off'});return;}
  const owner=context??await forAccount(account);
  const {error}=await owner.db.rpc('unregister_push_device',{p_token:token}).setHeader('Authorization',owner.authorization);
  if(error){status(account,{push:'error',message:'Server reminders could not be turned off. Check your connection and retry.'});throw new Error('Server reminders could not be turned off. Your account is still signed in; reconnect and try again.');}
  // The server subscription is already gone even if device receipt cleanup fails.
  // Preserve that failure and receipt for a blocking sign-out retry, never stale Connected.
  status(account,{push:'off',confirmedAt:undefined});
  await AsyncStorage.removeItem(tokenKey(account));
}
export function unregisterPushDevice(account:string){const context=contexts.get(account);return push(()=>unregisterNow(account,context));}

/** Missing FCM/APNs/EAS configuration is visible as local-only, never a push success. */
export function registerPushDevice(account:string,settings?:ReminderSettings,devicePushToken?:Notifications.DevicePushToken):Promise<void>{
  const at=epoch;
  return push(async()=>{
    if(!remindersSupported||!live(account,at))return;
    status(account,{push:'checking',message:''});
    const context=await forAccount(account),current=settings??await loadReminderSettings(account);
    if(!live(account,at))return;
    if(!current.enabled||!(await permissionGranted())||(!current.weeklyRecap&&!current.comeback)){await unregisterNow(account,context);return;}
    const projectId=(Constants.expoConfig?.extra?.eas?.projectId??Constants.easConfig?.projectId) as string|undefined;
    if(!projectId){await unregisterNow(account,context);status(account,{push:'unavailable',message:'Local reminders can work. Server reminders are unavailable because this build has no push project configuration.'});return;}
    let token:string;
    try{token=(await readExpoToken(projectId,devicePushToken)).data;}
    catch{
      // Expo token refresh uses a separate network service. Preserve a working
      // subscription during temporary failure, and verify its latest choices with our server.
      const previous=await AsyncStorage.getItem(tokenKey(account));
      if(!live(account,at))return;
      if(!previous){registrations.delete(account);status(account,{push:'unavailable',message:'Local reminders can work. This phone could not get a push token. Check your connection, then refresh reminder status.'});return;}
      token=previous;
    }
    if(!live(account,at))return;
    // Retire the previous device token before replacing its only local cleanup receipt.
    // A failed removal keeps that receipt available for a later off/sign-out retry.
    const previousToken=await AsyncStorage.getItem(tokenKey(account));
    if(previousToken&&previousToken!==token)await unregisterNow(account,context);
    if(!live(account,at))return;
    // Persist before sending: even an uncertain network result can be explicitly removed.
    await AsyncStorage.setItem(tokenKey(account),token);
    if(!live(account,at))return;
    const timezone=timeZone();
    const {data,error}=await context.db.rpc('register_push_device_confirmed',{p_token:token,p_platform:Platform.OS,p_timezone:timezone,p_weekly_recap:current.weeklyRecap,p_comeback:current.comeback}).setHeader('Authorization',context.authorization);
    if(error){if(live(account,at))status(account,{push:'error',message:'Server reminders could not connect. Retry to confirm their status.'});throw new Error('Server reminders could not connect. Check your connection and retry.');}
    if(!live(account,at)){await unregisterNow(account,context);return;}
    await assertRequestAccount(context);
    if(!data||data.user_id!==account||typeof data.registration_id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(data.registration_id)||data.platform!==Platform.OS||data.weekly_recap!==current.weeklyRecap||data.comeback!==current.comeback||data.timezone!==timezone||typeof data.confirmed_at!=='string'||!Number.isFinite(Date.parse(data.confirmed_at))){throw new Error('The server could not verify this device registration. Refresh reminder status to retry.');}
    if(!live(account,at))return;
    registrations.set(account,data as Registration);status(account,{push:'ready',message:'',confirmedAt:data.confirmed_at});
  }).catch(error=>{if(live(account,at)){registrations.delete(account);status(account,{push:'error',message:'Server connection is not confirmed. Check your connection and refresh reminder status.'});}throw error;});
}

/** A received callback proves arrival to this app, not that a lock-screen banner was seen. */
export function recordReminderReceived(account:string,data:Record<string,unknown>){
  if(activeAccount!==account||deletedAccounts.has(account)||data.account!==account||data.kind!=='test'||tests.get(account)?.id!==data.request_id)return;
  status(account,{test:'received',testMessage:'Received on this phone. System Focus and notification settings still control banners and sounds.'});
}

/** An explicit test goes only to the current verified registration. No automatic send/retry. */
export async function sendReminderTest(account:string):Promise<void>{
  const at=epoch;if(!live(account,at))throw new Error('Reopen reminders in your signed-in account.');
  const registration=registrations.get(account);
  if(getReminderStatus(account).test==='sending')return;
  if(getReminderStatus(account).push!=='ready'||!registration)throw new Error('Refresh reminder status before sending a test.');
  // Claim the operation synchronously, before session hydration can yield to a second caller.
  const id=Crypto.randomUUID();tests.set(account,{id,registrationId:registration.registration_id});status(account,{test:'sending',testMessage:'Sending one test notification to this phone…'});
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),25000);
  try{
    const context=await forAccount(account);if(!live(account,at))return;
    const {data,error}=await context.db.functions.invoke('push-test',{body:{request_id:id,registration_id:registration.registration_id},headers:{Authorization:context.authorization},signal:controller.signal});
    await assertRequestAccount(context);if(!live(account,at)||tests.get(account)?.id!==id)return;
    if(error){
      let code='';try{const body=await error.context?.json();code=body?.error?.code??'';}catch{/* Never expose transport/provider text. */}
      if(code==='RATE_LIMIT')throw new Error('Wait one minute between tests. You can send up to five tests a day.');
      if(code==='REGISTRATION_CHANGED')throw new Error('This device registration changed. Refresh reminder status, then test again.');
      throw new Error('The test result could not be confirmed. Check this phone before sending another test.');
    }
    if(!data||data.request_id!==id||!['accepted','failed','unknown'].includes(data.status)||data.delivery_verified!==false)throw new Error('The test result could not be confirmed.');
    if(getReminderStatus(account).test==='received')return;
    const message=data.status==='accepted'?'Sent to the notification service. Waiting for this phone to receive it.':data.error_code==='DeviceNotRegistered'?'This phone needs to reconnect. Refresh reminder status, then test again.':data.status==='failed'?'The notification service rejected this test. Refresh reminder status and try again later.':'The outcome is unknown. Check this phone before sending another test.';
    status(account,{test:data.status,testMessage:message});
    if(data.error_code==='DeviceNotRegistered'){registrations.delete(account);status(account,{push:'error',message:'This phone needs a new push registration.'});}
  }catch(error){if(live(account,at)&&tests.get(account)?.id===id&&getReminderStatus(account).test!=='received')status(account,{test:'unknown',testMessage:error instanceof Error?error.message:'The test could not be confirmed.'});throw error;}
  finally{clearTimeout(timer);}
}

/** Confirmed server deletion has already cascaded its devices. Never require an Auth
 * RPC here: invalidate all queued work immediately and clear only this owner's local data. */
export async function clearRemindersAfterAccountDeletion(account:string):Promise<void>{
  deletedAccounts.add(account);
  if(activeAccount===account){activeAccount=null;epoch++;}
  contexts.delete(account);registrations.delete(account);tests.delete(account);
  status(account,{local:'off',push:'off',message:'',localMessage:'',pushMessage:'',confirmedAt:undefined,scheduledCount:0,nextReminderAt:undefined,test:undefined,testMessage:undefined});
  const settled=await Promise.allSettled([
    device(async()=>{if(!remindersSupported)return;const scheduled=await Notifications.getAllScheduledNotificationsAsync();for(const row of scheduled){if(row.content.data?.account===account)await Notifications.cancelScheduledNotificationAsync(row.identifier);}}),
    push(async()=>{await AsyncStorage.removeItem(tokenKey(account));}),
    // Wait for a settings write already in flight before removing its saved choices.
    settingsQueue.then(()=>AsyncStorage.removeItem(key(account)),()=>AsyncStorage.removeItem(key(account))),
  ]);
  const failure=settled.find(result=>result.status==='rejected');if(failure?.status==='rejected')throw failure.reason;
}

/** Invalidate immediately; cleanup is queued after any already-issued device/server operation. */
export function stopReminderWork(account:string):Promise<void>{
  if(activeAccount!==account)return Promise.resolve();
  activeAccount=null;epoch++;const context=contexts.get(account);
  return Promise.all([
    // This cancellation is enqueued before any next-account replacement. It must run
    // even if that account already mounted but cannot finish its network reads.
    device(async()=>{if(remindersSupported){await Notifications.cancelAllScheduledNotificationsAsync();status(account,{local:'off'});}}),
    push(()=>unregisterNow(account,context)),
  ]).then(()=>{});
}
export async function clearRemindersForSignOut(account:string):Promise<void>{
  const context=await forAccount(account);contexts.set(account,context);
  if(activeAccount===account)await stopReminderWork(account);
  else{await device(async()=>{if(remindersSupported&&activeAccount===null)await Notifications.cancelAllScheduledNotificationsAsync();});await push(()=>unregisterNow(account,context));}
}
/** A failed unsubscribe must remain visible and must not silently proceed to sign-out. */
export async function signOutAndClearReminders(account?:string|null):Promise<{error:unknown}|undefined>{
  const restore=async()=>{
    if(!account||(activeAccount!==null&&activeAccount!==account))return;
    const at=epoch;
    try{
      await forAccount(account);
      // A newer mount or account transition owns its own queue; never revive an old owner.
      if(epoch===at&&(activeAccount===null||activeAccount===account)){resumeReminderWork(account);requestReminderResync();}
    }catch{/* Preserve the original sign-out error if the session has also changed. */}
  };
  try{
    if(account){await clearRemindersForSignOut(account);await forAccount(account);}
    const result=await supabase?.auth.signOut();
    if(result?.error)await restore();
    return result;
  }catch(error){await restore();return {error};}
}

/** Settings save serializes with other edits, and errors restore the last confirmed choices. */
export function saveReminderSettings(account:string,settings:ReminderSettings):Promise<void>{
  if(deletedAccounts.has(account)||activeAccount!==account)return Promise.reject(new Error('Reopen reminders in your signed-in account.'));
  // Invalidate a token request that began before an off/edit action, before any await.
  epoch++;
  const run=settingsQueue.then(async()=>{
    await forAccount(account);const previous=await loadReminderSettings(account),next=normalizeReminders(settings);
    await storeSettings(account,next);
    try{
      if(activeAccount!==account)throw new AccountRequestError('ACCOUNT_CHANGED','Your account changed. Reopen reminders.');
      epoch++;
      const results=await Promise.allSettled([syncLocalReminders(account),next.enabled?registerPushDevice(account,next):unregisterPushDevice(account)]);
      const failure=results.find(result=>result.status==='rejected');if(failure?.status==='rejected')throw failure.reason;
    }
    catch(error){await storeSettings(account,previous);if(activeAccount===account){epoch++;requestReminderResync();}throw error;}
  });
  settingsQueue=run.catch(()=>{});return run;
}
const listeners=new Set<()=>void>();
export function requestReminderResync(){listeners.forEach(listener=>listener());}
export function onReminderResync(listener:()=>void){listeners.add(listener);return()=>{listeners.delete(listener);};}

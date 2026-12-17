import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function evaluate(path,dependencies){const module={exports:{}};const code=ts.transpileModule(fs.readFileSync(new URL(path,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;vm.runInNewContext(code,{module,exports:module.exports,Promise,Date,Intl,AbortController,setTimeout,clearTimeout,require:name=>{assert(name in dependencies,`Unexpected dependency ${name}`);return dependencies[name];}});return module.exports;}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const deferred=()=>{let resolve;const promise=new Promise(done=>{resolve=done;});return{promise,resolve};};
const planner=evaluate('../src/lib/reminder-schedule.ts',{});
const enabled={...planner.DEFAULT_REMINDERS,enabled:true};
const clock=new Date(2026,9,21,7);
function harness({projectId='synthetic-project',receiptPatch={}}={}){
  const account='synthetic-a',scheduled=new Map(),rpcs=[],reads=[],expoOptions=[],storage=new Map(),serverTokens=new Set(),gates={plans:null,schedule:null,token:null,register:null,unregister:null};
  let currentUser=account,signedOut=0,unregisterError=false,signOutError=false,scheduleError=false,plansError=false,tokenError=false,storageError=false,removeStorageError=false,pushToken='ExponentPushToken[synthetic-device]',handler;
  storage.set(`forme.reminders.v1.${account}`,JSON.stringify(enabled));
  const rows={plans:[],plan_item_schedule:[],plan_progress:[],check_ins:[]};
  function query(name,args){
    const call={name,args,headers:{},filters:[]};(args?rpcs:reads).push(call);
    const builder={select(){return builder;},eq(...v){call.filters.push(v);return builder;},in(){return builder;},is(){return builder;},order(){return builder;},limit(){return builder;},range(){return builder;},gte(){return builder;},lte(){return builder;},setHeader(k,v){call.headers[k]=v;return builder;},then(resolve,reject){return(async()=>{
      if(name==='plans'&&gates.plans)await gates.plans.promise;
      if(name==='plans'&&plansError)return{data:null,error:{message:'Synthetic plan load failure'}};
      if(name==='register_push_device_confirmed'){if(gates.register)await gates.register.promise;serverTokens.add(args.p_token);return{data:{user_id:currentUser,registration_id:'00000000-0000-4000-8000-000000000001',platform:'ios',timezone:args.p_timezone,weekly_recap:args.p_weekly_recap,comeback:args.p_comeback,confirmed_at:new Date().toISOString(),...receiptPatch},error:null};}
      if(name==='unregister_push_device'){if(gates.unregister)await gates.unregister.promise;if(unregisterError)return{error:{message:'Synthetic offline'}};serverTokens.delete(args.p_token);return{error:null};}
      return{data:rows[name]??[],error:null};
    })().then(resolve,reject);}};return builder;
  }
  const supabase={functions:{invoke:async(name,options)=>{rpcs.push({name,args:options.body,headers:{Authorization:options.headers.Authorization}});return {data:{request_id:options.body.request_id,status:'accepted',delivery_verified:false},error:null};}},from:name=>query(name),rpc:(name,args)=>query(name,args),auth:{getSession:async()=>({data:{session:currentUser?{user:{id:currentUser},access_token:`token-${currentUser}`}:null},error:null}),signOut:async()=>{if(signOutError)return{error:{message:'Synthetic sign-out failure'}};signedOut++;currentUser=null;return{error:null};}}};
  const notifications={setNotificationHandler(value){handler=value;},AndroidImportance:{DEFAULT:3},SchedulableTriggerInputTypes:{DATE:'date'},getPermissionsAsync:async()=>({granted:true}),getAllScheduledNotificationsAsync:async()=>[...scheduled.values()],cancelScheduledNotificationAsync:async id=>{scheduled.delete(id);},cancelAllScheduledNotificationsAsync:async()=>{scheduled.clear();},scheduleNotificationAsync:async request=>{if(gates.schedule){const gate=gates.schedule;gates.schedule=null;await gate.promise;}if(scheduleError)throw new Error('Synthetic device scheduler failure');scheduled.set(request.identifier,request);},getExpoPushTokenAsync:async options=>{expoOptions.push(options);if(gates.token)await gates.token.promise;if(tokenError)throw new Error('Synthetic FCM missing');return{data:pushToken};}};
  const lib=evaluate('../src/lib/notifications.ts',{
    '@react-native-async-storage/async-storage':{__esModule:true,default:{getItem:async k=>storage.get(k)??null,setItem:async(k,v)=>{if(storageError)throw new Error('Synthetic storage failure');storage.set(k,v);},removeItem:async k=>{if(removeStorageError)throw new Error('Synthetic local receipt cleanup failure');storage.delete(k);}}},
    'expo-crypto':{randomUUID:()=> '00000000-0000-4000-8000-000000000002'},'./workout-day-state':{isRestDayItem:()=>false},'expo-constants':{__esModule:true,default:{expoConfig:{extra:{eas:{projectId}}}}},'expo-notifications':notifications,'react-native':{Platform:{OS:'ios'}},
    './account-request':evaluate('../src/lib/account-request.ts',{'./supabase':{supabase}}),'./plan-dashboard':{scheduledItems:()=>[]},'./reminder-schedule':planner,'./supabase':{supabase},
  });
  lib.resumeReminderWork(account);
  return{lib,account,scheduled,rpcs,reads,expoOptions,storage,serverTokens,gates,rows,handler,get signedOut(){return signedOut;},setUser(value){currentUser=value;},setPushToken(value){pushToken=value;},failUnregister(value=true){unregisterError=value;},failSignOut(value=true){signOutError=value;},failSchedule(value=true){scheduleError=value;},failPlans(value=true){plansError=value;},failToken(value=true){tokenError=value;},failStorage(value=true){storageError=value;},failRemoveStorage(value=true){removeStorageError=value;}};
}

test('a native token event is converted directly without asking the native manager for another token',async()=>{
  const app=harness(),native={type:'ios',data:'synthetic-apns-token'};
  await app.lib.registerPushDevice(app.account,undefined,native);
  assert.deepEqual(JSON.parse(JSON.stringify(app.expoOptions)),[{projectId:'synthetic-project',devicePushToken:native}]);
  assert.equal(app.lib.getReminderStatus(app.account).push,'ready');
});

test('unchanged reminder status preserves its snapshot and does not notify subscribers again',async()=>{
  const app=harness();let changes=0;const off=app.lib.onReminderStatus(()=>changes++);
  assert.equal(app.lib.getReminderStatus(app.account),app.lib.getReminderStatus(app.account));
  await app.lib.unregisterPushDevice(app.account);const snapshot=app.lib.getReminderStatus(app.account),count=changes;
  await app.lib.unregisterPushDevice(app.account);
  assert.equal(app.lib.getReminderStatus(app.account),snapshot);assert.equal(changes,count);
  off();
});

test('token rotation retires the old subscription before replacing its cleanup receipt',async()=>{
  const app=harness();await app.lib.registerPushDevice(app.account);
  app.setPushToken('ExponentPushToken[rotated-device]');app.failUnregister();
  await assert.rejects(app.lib.registerPushDevice(app.account),/could not be turned off/);
  assert.equal(app.storage.get(`forme.push-token.v1.${app.account}`),'ExponentPushToken[synthetic-device]');
  assert.equal(app.serverTokens.size,1);
  app.failUnregister(false);await app.lib.registerPushDevice(app.account);
  assert.deepEqual([...app.serverTokens],['ExponentPushToken[rotated-device]']);
  await app.lib.saveReminderSettings(app.account,{...enabled,enabled:false});
  assert.equal(app.serverTokens.size,0);
});

test('a sync waiting on network cannot recreate reminders after sign-out, which need not wait for reads',async()=>{
  const app=harness();await app.lib.syncLocalReminders(app.account,clock);assert(app.scheduled.size>0);
  app.gates.plans=deferred();const running=app.lib.syncLocalReminders(app.account,clock).catch(error=>error);await tick();
  const result=await app.lib.signOutAndClearReminders(app.account);assert.equal(result.error,null);assert.equal(app.scheduled.size,0);assert.equal(app.signedOut,1);
  app.gates.plans.resolve();await running;assert.equal(app.scheduled.size,0);
});
test('old in-flight device scheduling completes and cleans up before the next account can schedule',async()=>{
  const app=harness();const gate=deferred();app.gates.schedule=gate;
  const first=app.lib.syncLocalReminders(app.account,clock);await tick();
  const stopping=app.lib.stopReminderWork(app.account);app.setUser('synthetic-b');app.storage.set('forme.reminders.v1.synthetic-b',JSON.stringify(enabled));app.lib.resumeReminderWork('synthetic-b');
  const second=app.lib.syncLocalReminders('synthetic-b',clock);await tick();gate.resolve();await Promise.all([first,stopping,second]);
  assert(app.scheduled.size>0);assert([...app.scheduled.values()].every(row=>row.content.data.account==='synthetic-b'));
});

test('account transition clears installed reminders before the next account finishes or fails its reads',async()=>{
  for(const failNextRead of [false,true]){
    const app=harness();await app.lib.syncLocalReminders(app.account,clock);assert.equal(app.scheduled.size,8);
    const stopping=app.lib.stopReminderWork(app.account);
    app.setUser('synthetic-b');app.storage.set('forme.reminders.v1.synthetic-b',JSON.stringify(enabled));app.lib.resumeReminderWork('synthetic-b');
    app.gates.plans=deferred();app.failPlans(failNextRead);
    const syncing=app.lib.syncLocalReminders('synthetic-b',clock).then(()=>null,error=>error);
    await stopping;await tick();assert.equal(app.scheduled.size,0,'old reminders retire while new-account reads are still pending');
    app.gates.plans.resolve();const result=await syncing;
    if(failNextRead){assert(result);assert.equal(app.scheduled.size,0);}
    else{assert.equal(result,null);assert.equal(app.scheduled.size,8);assert([...app.scheduled.values()].every(row=>row.content.data.account==='synthetic-b'));}
  }
});
test('sign-out waits for in-flight registration and removes its token before ending the session',async()=>{
  const app=harness();app.gates.register=deferred();const registering=app.lib.registerPushDevice(app.account);await tick();
  const signingOut=app.lib.signOutAndClearReminders(app.account);await tick();assert.equal(app.signedOut,0);
  app.gates.register.resolve();await Promise.all([registering,signingOut]);assert.equal(app.serverTokens.size,0);assert.equal(app.signedOut,1);
  for(const call of app.rpcs)assert.equal(call.headers.Authorization,'Bearer token-synthetic-a');
});
test('turning reminders off invalidates a pending token request and leaves no server subscription',async()=>{
  for(const stage of ['token','register']){
    const app=harness();app.gates[stage]=deferred();const registering=app.lib.registerPushDevice(app.account);await tick();
    const turningOff=app.lib.saveReminderSettings(app.account,{...enabled,enabled:false});await tick();app.gates[stage].resolve();
    await Promise.all([registering,turningOff]);assert.equal(app.serverTokens.size,0);assert.equal(app.scheduled.size,0);assert.equal((await app.lib.loadReminderSettings(app.account)).enabled,false);assert.equal(app.lib.getReminderStatus(app.account).push,'off');
  }
});
test('failed unsubscribe is visible, keeps its retry token and blocks auth sign-out until retry succeeds',async()=>{
  const app=harness();await app.lib.registerPushDevice(app.account);app.failUnregister();
  const result=await app.lib.signOutAndClearReminders(app.account);assert(result.error);assert.equal(app.signedOut,0);assert.equal(app.serverTokens.size,1);assert(app.storage.has(`forme.push-token.v1.${app.account}`));
  app.failUnregister(false);const retry=await app.lib.signOutAndClearReminders(app.account);assert.equal(retry.error,null);assert.equal(app.serverTokens.size,0);assert.equal(app.signedOut,1);
});

test('server unsubscribe is Off even when local receipt cleanup blocks sign-out, and retry succeeds',async()=>{
  const app=harness();await app.lib.registerPushDevice(app.account);
  assert.equal(app.lib.getReminderStatus(app.account).push,'ready');assert.equal(app.serverTokens.size,1);
  app.failRemoveStorage();
  const result=await app.lib.signOutAndClearReminders(app.account);
  assert.match(result.error.message,/local receipt cleanup failure/);
  assert.equal(app.serverTokens.size,0);assert.equal(app.lib.getReminderStatus(app.account).push,'off');
  assert.equal(app.signedOut,0);assert(app.storage.has(`forme.push-token.v1.${app.account}`));
  app.failRemoveStorage(false);
  const retry=await app.lib.signOutAndClearReminders(app.account);
  assert.equal(retry.error,null);assert.equal(app.signedOut,1);assert.equal(app.serverTokens.size,0);
  assert.equal(app.lib.getReminderStatus(app.account).push,'off');assert(!app.storage.has(`forme.push-token.v1.${app.account}`));
  assert.equal(app.rpcs.filter(call=>call.name==='unregister_push_device').length,2);
});

test('a blocked sign-out restores the same account reminder sync and editable settings',async()=>{
  for(const failure of ['unsubscribe','auth']){
    const app=harness();await app.lib.syncLocalReminders(app.account,clock);await app.lib.registerPushDevice(app.account);
    let resyncs=0;const off=app.lib.onReminderResync(()=>{resyncs++;});
    if(failure==='unsubscribe')app.failUnregister();else app.failSignOut();
    const result=await app.lib.signOutAndClearReminders(app.account);
    assert(result.error);assert.equal(app.signedOut,0);assert.equal(resyncs,1);
    await app.lib.syncLocalReminders(app.account,clock);assert(app.scheduled.size>0);
    await app.lib.saveReminderSettings(app.account,{...enabled,checkIn:{on:true,minutes:1230}});
    assert.equal((await app.lib.loadReminderSettings(app.account)).checkIn.minutes,1230);off();
  }
});

test('old-account sign-out completion cannot restore its owner or sign out a newly mounted account',async()=>{
  for(const unsubscribeFails of [true,false]){
    const app=harness();await app.lib.registerPushDevice(app.account);app.gates.unregister=deferred();app.failUnregister(unsubscribeFails);
    let resyncs=0;app.lib.onReminderResync(()=>{resyncs++;});
    const signingOut=app.lib.signOutAndClearReminders(app.account);await tick();
    app.setUser('synthetic-b');app.storage.set('forme.reminders.v1.synthetic-b',JSON.stringify(enabled));app.lib.resumeReminderWork('synthetic-b');
    app.gates.unregister.resolve();const result=await signingOut;
    assert(result.error);assert.equal(app.signedOut,0);assert.equal(resyncs,0);
    await app.lib.syncLocalReminders('synthetic-b',clock);assert(app.scheduled.size>0);
    assert([...app.scheduled.values()].every(row=>row.content.data.account==='synthetic-b'));
    await assert.rejects(app.lib.saveReminderSettings(app.account,enabled),/Reopen reminders/);
  }
});

test('foreground reminders only present for the currently mounted owner',async()=>{
  const app=harness();
  const presentation=account=>app.handler.handleNotification({request:{content:{data:account?{account}:{}}}});
  assert.equal((await presentation(app.account)).shouldShowBanner,true);
  assert.equal((await presentation('synthetic-b')).shouldShowBanner,false);
  assert.equal((await presentation()).shouldShowList,false);
  await app.lib.stopReminderWork(app.account);
  assert.equal((await presentation(app.account)).shouldShowBanner,false);
  app.setUser('synthetic-b');app.lib.resumeReminderWork('synthetic-b');
  assert.equal((await presentation(app.account)).shouldShowBanner,false);
  assert.equal((await presentation('synthetic-b')).shouldShowList,true);
});
test('settings roll back after an unverified disable, instead of promising all reminders are off',async()=>{
  const app=harness();await app.lib.registerPushDevice(app.account);app.failUnregister();
  await assert.rejects(app.lib.saveReminderSettings(app.account,{...enabled,enabled:false}),/could not be turned off/);
  assert.equal((await app.lib.loadReminderSettings(app.account)).enabled,true);assert.equal(app.lib.getReminderStatus(app.account).push,'error');
});
test('missing push configuration and failed token acquisition stay visibly local-only',async()=>{
  for(const missingProject of [true,false]){
    const app=harness({projectId:missingProject?null:'synthetic-project'});if(!missingProject)app.failToken();
    await app.lib.syncLocalReminders(app.account,clock);await app.lib.registerPushDevice(app.account);
    assert.equal(app.lib.getReminderStatus(app.account).local,'ready');assert.equal(app.lib.getReminderStatus(app.account).push,'unavailable');assert.equal(app.rpcs.length,0);
  }
});
test('each reminder read and push RPC is pinned to its originating account; stale caller cannot use a new session',async()=>{
  const app=harness();await app.lib.syncLocalReminders(app.account,clock);await app.lib.registerPushDevice(app.account);
  for(const call of app.reads){assert.equal(call.headers.Authorization,'Bearer token-synthetic-a');assert(call.filters.some(([key,value])=>key==='user_id'&&value===app.account));}
  app.setUser('synthetic-b');await assert.rejects(app.lib.registerPushDevice(app.account),{code:'ACCOUNT_CHANGED'});assert.equal(app.rpcs.filter(row=>row.name==='register_push_device_confirmed').length,1);
});
test('a transient Expo token failure re-verifies the saved token with edited server preferences',async()=>{
  const app=harness();await app.lib.registerPushDevice(app.account);assert.equal(app.serverTokens.size,1);app.failToken();
  await app.lib.saveReminderSettings(app.account,{...enabled,weeklyRecap:false});
  assert.equal(app.serverTokens.size,1);assert.equal(app.lib.getReminderStatus(app.account).push,'ready');
  assert.equal(app.rpcs.filter(call=>call.name==='unregister_push_device').length,0);
  assert.equal(app.rpcs.at(-1).args.p_weekly_recap,false);
  assert.equal((await app.lib.loadReminderSettings(app.account)).weeklyRecap,false);
});
test('a successful push registration cannot erase a local scheduling failure',async()=>{
  const app=harness();app.failSchedule();await assert.rejects(app.lib.syncLocalReminders(app.account,clock));
  await app.lib.registerPushDevice(app.account);const status=app.lib.getReminderStatus(app.account);
  assert.equal(status.push,'ready');assert.equal(status.local,'error');assert.match(status.message,/Local reminders could not refresh/);
});
test('a check-in row with nullable energy suppresses its UTC-day reminder',async()=>{
  const app=harness();const when=new Date(clock);when.setHours(20,0,0,0);app.rows.check_ins=[{day:when.toISOString().slice(0,10),energy:null}];
  await app.lib.syncLocalReminders(app.account,clock);
  assert(![...app.scheduled.values()].some(row=>row.content.data.kind==='check-in'&&row.trigger.date.toISOString().slice(0,10)===when.toISOString().slice(0,10)));
});
test('a scheduler error clears partially scheduled reminders and is visible for retry',async()=>{
  const app=harness();app.failSchedule();await assert.rejects(app.lib.syncLocalReminders(app.account,clock),/scheduler failure/);assert.equal(app.scheduled.size,0);assert.equal(app.lib.getReminderStatus(app.account).local,'error');
  app.failSchedule(false);await app.lib.syncLocalReminders(app.account,clock);assert.equal(app.lib.getReminderStatus(app.account).local,'ready');
});

test('a successful HTTP registration without the exact owner, generation and choices never becomes verified',async()=>{
  for(const receiptPatch of [{user_id:'different-owner'},{registration_id:undefined},{registration_id:'------------------------------------'},{timezone:'Wrong/Timezone'},{weekly_recap:false},{confirmed_at:'invalid'}]){
    const app=harness({receiptPatch});await assert.rejects(app.lib.registerPushDevice(app.account),/could not verify/);
    assert.equal(app.lib.getReminderStatus(app.account).push,'error');
    await assert.rejects(app.lib.sendReminderTest(app.account),/Refresh reminder status/);
  }
});

test('confirmed deletion cleans locally after Auth is gone and permanently retires late token requests',async()=>{
  const app=harness();await app.lib.syncLocalReminders(app.account,clock);await app.lib.registerPushDevice(app.account);
  app.gates.token=deferred();const registering=app.lib.registerPushDevice(app.account);await tick();
  app.setUser(null);app.serverTokens.clear();const count=app.rpcs.length;
  const clearing=app.lib.clearRemindersAfterAccountDeletion(app.account);await tick();app.gates.token.resolve();await Promise.all([registering,clearing]);
  assert.equal(app.scheduled.size,0);assert.equal(app.rpcs.length,count,'no Auth RPC after server deletion');
  assert(!app.storage.has(`forme.reminders.v1.${app.account}`));assert(!app.storage.has(`forme.push-token.v1.${app.account}`));
  app.setUser(app.account);app.lib.resumeReminderWork(app.account);await app.lib.registerPushDevice(app.account);assert.equal(app.rpcs.length,count);
  await assert.rejects(app.lib.saveReminderSettings(app.account,enabled),/Reopen reminders/);
});

test('deleting an old owner cannot clear the new owner schedule or settings',async()=>{
  const app=harness();await app.lib.syncLocalReminders(app.account,clock);
  app.setUser('synthetic-b');app.lib.resumeReminderWork('synthetic-b');app.storage.set('forme.reminders.v1.synthetic-b',JSON.stringify(enabled));
  await app.lib.syncLocalReminders('synthetic-b',clock);const count=app.scheduled.size;
  await app.lib.clearRemindersAfterAccountDeletion(app.account);
  assert.equal(app.scheduled.size,count);assert([...app.scheduled.values()].every(row=>row.content.data.account==='synthetic-b'));
  assert(app.storage.has('forme.reminders.v1.synthetic-b'));
});

test('device test acceptance stays distinct from a matching received event',async()=>{
  const app=harness();await app.lib.registerPushDevice(app.account);await Promise.all([app.lib.sendReminderTest(app.account),app.lib.sendReminderTest(app.account)]);
  assert.equal(app.lib.getReminderStatus(app.account).test,'accepted');
  const call=app.rpcs.find(row=>row.name==='push-test');assert.deepEqual(Object.keys(call.args).sort(),['registration_id','request_id']);
  assert.equal(app.rpcs.filter(row=>row.name==='push-test').length,1,'same-tick callers share one explicit test');
  for(const data of [{account:'other',kind:'test',request_id:call.args.request_id},{account:app.account,kind:'test',request_id:'different'}])app.lib.recordReminderReceived(app.account,data);
  assert.equal(app.lib.getReminderStatus(app.account).test,'accepted');
  app.lib.recordReminderReceived(app.account,{account:app.account,kind:'test',request_id:call.args.request_id});
  assert.equal(app.lib.getReminderStatus(app.account).test,'received');
});

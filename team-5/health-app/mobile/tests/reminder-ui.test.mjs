import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import ts from 'typescript';
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const deferred=()=>{let resolve;const promise=new Promise(done=>{resolve=done;});return{promise,resolve};};
const flatten=node=>Array.isArray(node)?node.flatMap(flatten):node&&typeof node==='object'?[node,...flatten(node.props?.children)]:[];
function evaluate(path,deps){const exports={};const code=ts.transpileModule(fs.readFileSync(new URL(path,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText;new Function('exports','require',code)(exports,key=>{assert(key in deps,`Unexpected dependency ${key}`);return deps[key];});return exports;}
function hooks(){const cells=[],effects=[];let cursor=0;const react={__esModule:true,default:{createElement:(type,props,...children)=>typeof type==='function'?type({...props,children}):({type,props:{...props,children}})},useState(initial){const i=cursor++;if(!(i in cells))cells[i]=typeof initial==='function'?initial():initial;return[cells[i],value=>{cells[i]=typeof value==='function'?value(cells[i]):value;}];},useRef(value){const i=cursor++;if(!(i in cells))cells[i]={current:value};return cells[i];},useEffect(callback,deps){const i=cursor++;if(!cells[i]||deps.some((d,n)=>d!==cells[i].deps[n])){effects.push(()=>{cells[i]?.cleanup?.();cells[i]={deps,cleanup:callback()};});}}};return{react,render(component,props){cursor=0;const tree=component(props);while(effects.length)effects.shift()();return tree;},unmount(){for(const cell of cells)cell?.cleanup?.();}};}
const settings={enabled:true,checkIn:{on:true,minutes:1200},workout:{on:true,minutes:480},comeback:true,weeklyRecap:true};
test('reminders center exposes working destinations without mounting account notification controls in preview', () => {
 const state=hooks(),routes=[];let mounted=0,language='en';
 const component=evaluate('../src/components/RemindersCenter.tsx',{react:state.react,'react-native':{Text:'Text',View:'View'},'../theme':{useAppTheme:()=>({colors:{},styles:{}})},'../lib/i18n':{useI18n:()=>({t:(en,zh)=>language==='zh'?zh:en})},'./MotionPressable':{MotionPressable:'Pressable'},'./navigation/NavigationSymbol':{NavigationSymbol:'Symbol'},'./ReminderPreferences':{ReminderPreferences:()=>{mounted++;return null;}}}).RemindersCenter;
 const preview=state.render(component,{preview:true,checkedIn:true,onToday:()=>routes.push('today'),onTrain:()=>routes.push('train')});
 for(const label of ['Open daily check-in','Open training plans'])flatten(preview).find(node=>node.props.accessibilityLabel===label).props.onPress();
 assert.deepEqual(routes,['today','train']);assert.equal(mounted,0);
 assert(flatten(preview).some(node=>node.props.children?.includes('Recorded · Review your energy')));
 assert(flatten(preview).some(node=>node.props.children?.includes('This sample preview does not schedule or deliver notifications. Reminders stay off until you turn them on.')));
 state.render(component,{onToday(){},onTrain(){}});assert.equal(mounted,1,'authenticated destination uses the existing real settings component');
 language='zh';const translated=state.render(component,{preview:true,onToday(){},onTrain(){}});
 assert(flatten(translated).some(node=>node.props.accessibilityLabel==='打开每日签到'));
 assert(flatten(translated).some(node=>node.props.children?.includes('通知设置')));
});
function preferences({loadError=false,saveError=false,permissionGate=null}={}){
 const state=hooks(),saves=[];let saved=settings,asks=0;
 const lib={getReminderStatus:()=>({local:'ready',push:'unavailable',message:'Server reminders are unavailable.'}),onReminderStatus:()=>()=>{},loadReminderSettings:async()=>{if(loadError)throw Error('load');return saved;},remindersSupported:true,requestReminderPermission:async()=>{asks++;if(permissionGate)await permissionGate.promise;return'granted';},saveReminderSettings:async(_,value)=>{saves.push(value);if(saveError)throw Error('Server reminders could not be turned off. Reconnect and retry.');saved=value;},syncLocalReminders:async()=>{},registerPushDevice:async()=>{},resumeReminderWork(){}};
 const component=evaluate('../src/components/ReminderPreferences.tsx',{react:state.react,'react-native':{StyleSheet:{create:v=>v},Switch:'Switch',Text:'Text',View:'View',Linking:{openSettings:async()=>{}}},'../lib/session':{useSession:()=>({session:{user:{id:'owner'}}})},'../lib/notifications':lib,'../lib/reminder-schedule':{REMINDER_TIMES:[],formatReminderTime:v=>String(v)},'../theme':{useAppTheme:()=>({colors:{},styles:{}})},'./MotionPressable':{MotionPressable:'Pressable'},'./ui':{Button:'Button',Message:'Message',errorText:e=>e.message},'./WheelPicker':{WheelPicker:'WheelPicker'}}).ReminderPreferences;
 return{render:()=>state.render(component),unmount:state.unmount,saves,setSettings:value=>{saved=value;},get asks(){return asks;}};
}
test('reminder settings show local-only status and roll back a failed off action with a visible retry',async()=>{
 const app=preferences({saveError:true});app.render();await tick();let tree=app.render();
 assert(flatten(tree).some(node=>node.props?.children?.includes('Server reminders · Not connected')));
 const off=flatten(tree).find(node=>node.type==='Pressable'&&flatten(node).some(child=>child.props?.children?.includes('Turn off all reminders')));assert(off);off.props.onPress();await tick();tree=app.render();
 assert.equal(app.saves.length,1);assert.equal(app.saves[0].enabled,false);
 assert(flatten(tree).some(node=>node.type==='Switch'),'last confirmed enabled settings remain visible');
 assert(flatten(tree).some(node=>node.props?.title==='Retry change'));
 assert(flatten(tree).some(node=>node.type==='Message'&&/could not be turned off/.test(node.props.text)));
});
test('a load failure is explicit and does not offer a turn-on button with invented default settings',async()=>{
 const app=preferences({loadError:true});app.render();await tick();const tree=app.render();assert(flatten(tree).some(node=>node.props?.title==='Retry loading reminders'));assert(!flatten(tree).some(node=>node.props?.title==='Turn on reminders'));
});
test('turn-on permission is guarded against duplicate taps and cannot save after unmount',async()=>{
 const gate=deferred(),app=preferences({permissionGate:gate});app.setSettings({...settings,enabled:false});app.render();await tick();const tree=app.render();const button=flatten(tree).find(node=>node.props?.title==='Turn on reminders');button.props.onPress();button.props.onPress();assert.equal(app.asks,1);app.unmount();gate.resolve();await tick();assert.equal(app.saves.length,0);
});
test('ReminderSync queues one forced refresh during a run and blocks late registration and taps after unmount',async()=>{
 const state=hooks(),gate=deferred();let syncs=0,registers=0,stops=0,resync,tap;const routes=[];
 const component=evaluate('../src/components/ReminderSync.tsx',{react:state.react,'react-native':{AppState:{addEventListener:()=>({remove(){}})}},'expo-notifications':{addPushTokenListener:()=>({remove(){}}),addNotificationReceivedListener:()=>({remove(){}}),getLastNotificationResponseAsync:async()=>null,addNotificationResponseReceivedListener:fn=>{tap=fn;return{remove(){}};}},'expo-router':{router:{navigate:href=>routes.push(href)}},'../lib/notifications':{getReminderStatus:()=>({local:'ready',push:'ready'}),recordReminderReceived(){},remindersSupported:true,resumeReminderWork(){},stopReminderWork:async()=>{stops++;},syncLocalReminders:async()=>{syncs++;if(syncs===1)await gate.promise;},registerPushDevice:async()=>{registers++;},onReminderResync:fn=>{resync=fn;return()=>{};}}}).ReminderSync;
 state.render(component,{account:'owner'});resync();resync();assert.equal(syncs,1);gate.resolve();await tick();assert.equal(syncs,2);assert.equal(registers,2);
 state.unmount();tap({notification:{request:{content:{data:{url:'/train',account:'owner'}}}}});assert.deepEqual(routes,[]);assert.equal(stops,1);
 const other=hooks(),waiting=deferred();let lateRegisters=0;
 const pending=evaluate('../src/components/ReminderSync.tsx',{react:other.react,'react-native':{AppState:{addEventListener:()=>({remove(){}})}},'expo-notifications':{addPushTokenListener:()=>({remove(){}}),addNotificationReceivedListener:()=>({remove(){}}),getLastNotificationResponseAsync:async()=>null,addNotificationResponseReceivedListener:()=>({remove(){}})},'expo-router':{router:{navigate(){}}},'../lib/notifications':{getReminderStatus:()=>({local:'ready',push:'ready'}),recordReminderReceived(){},remindersSupported:true,resumeReminderWork(){},stopReminderWork:async()=>{},syncLocalReminders:()=>waiting.promise,registerPushDevice:async()=>{lateRegisters++;},onReminderResync:()=>()=>{}}}).ReminderSync;
 other.render(pending,{account:'owner'});other.unmount();waiting.resolve();await tick();assert.equal(lateRegisters,0);
});

test('native token fetch events settle, duplicate tokens stay quiet and real rotations use the newest payload',async()=>{
 const state=hooks(),registrations=[];let token,resync,localSyncs=0,nativeFetches=0,gate=null;
 const first={type:'ios',data:'synthetic-native-a'};
 const component=evaluate('../src/components/ReminderSync.tsx',{react:state.react,'react-native':{AppState:{currentState:'active',addEventListener:()=>({remove(){}})}},'expo-notifications':{addPushTokenListener:fn=>{token=fn;return{remove(){}};},addNotificationReceivedListener:()=>({remove(){}}),getLastNotificationResponseAsync:async()=>null,addNotificationResponseReceivedListener:()=>({remove(){}})},'expo-router':{router:{navigate(){}}},'../lib/notifications':{getReminderStatus:()=>({local:'ready',push:'ready'}),recordReminderReceived(){},remindersSupported:true,resumeReminderWork(){},stopReminderWork:async()=>{},syncLocalReminders:async()=>{localSyncs++;},registerPushDevice:async(account,settings,native)=>{
  registrations.push(native);
  // Match Expo iOS: requesting a native token emits that token again. Bound the
  // old regression so a failing implementation cannot hang the test process.
  if(!native){nativeFetches++;if(nativeFetches<8)token(first);}
  if(gate)await gate.promise;
 },onReminderResync:fn=>{resync=fn;return()=>{};}}}).ReminderSync;
 state.render(component,{account:'owner'});await tick();
 assert.equal(nativeFetches,1);assert.equal(registrations.length,2);assert.deepEqual(registrations[1],first);
 token({...first});token({...first});await tick();assert.equal(registrations.length,2);
 state.render(component,{account:'owner'});await tick();assert.equal(registrations.length,2,'rerenders do not restart the effect');
 gate=deferred();token({type:'ios',data:'synthetic-native-b'});await tick();
 token({type:'ios',data:'synthetic-native-c'});token({type:'ios',data:'synthetic-native-d'});
 gate.resolve();gate=null;await tick();
 assert.equal(registrations.length,4);assert.equal(registrations[2].data,'synthetic-native-b');assert.equal(registrations[3].data,'synthetic-native-d');
 assert.equal(nativeFetches,1,'rotation processing never re-enters native token acquisition');
 resync();await tick();assert.equal(registrations.length,5,'explicit refresh still verifies registration');
 assert.equal(localSyncs,5);state.unmount();token({type:'ios',data:'synthetic-native-e'});await tick();assert.equal(registrations.length,5,'late native events cannot revive an unmounted owner');
});

test('a cold-start notification response is consumed once and cannot reopen its route on remount',async()=>{
 const state=hooks(),routes=[];let tap,cleared=0;
 const response={actionIdentifier:'default',notification:{date:1792609200000,request:{identifier:'check-in-2026-10-21',content:{data:{url:'/today',account:'owner'}}}}};
 const component=evaluate('../src/components/ReminderSync.tsx',{react:state.react,'react-native':{AppState:{addEventListener:()=>({remove(){}})}},'expo-notifications':{addPushTokenListener:()=>({remove(){}}),addNotificationReceivedListener:()=>({remove(){}}),getLastNotificationResponseAsync:async()=>response,clearLastNotificationResponseAsync:async()=>{cleared++;},addNotificationResponseReceivedListener:fn=>{tap=fn;return{remove(){}};}},'expo-router':{router:{navigate:href=>routes.push(href)}},'../lib/notifications':{getReminderStatus:()=>({local:'ready',push:'ready'}),recordReminderReceived(){},remindersSupported:true,resumeReminderWork(){},stopReminderWork:async()=>{},syncLocalReminders:async()=>{},registerPushDevice:async()=>{},onReminderResync:()=>()=>{}}}).ReminderSync;
 state.render(component,{account:'owner'});await tick();tap(response);assert.deepEqual(routes,['/today']);assert.equal(cleared,1);
 state.render(component,{account:'another-owner'});await tick();assert.deepEqual(routes,['/today']);
});

test('tap deduplication tracks actual occurrences and only routes notifications owned by the current account',async()=>{
 const state=hooks(),routes=[];let tap;
 const component=evaluate('../src/components/ReminderSync.tsx',{react:state.react,'react-native':{AppState:{addEventListener:()=>({remove(){}})}},'expo-notifications':{addPushTokenListener:()=>({remove(){}}),addNotificationReceivedListener:()=>({remove(){}}),getLastNotificationResponseAsync:async()=>null,clearLastNotificationResponseAsync:async()=>{},addNotificationResponseReceivedListener:fn=>{tap=fn;return{remove(){}};}},'expo-router':{router:{navigate:href=>routes.push(href)}},'../lib/notifications':{getReminderStatus:()=>({local:'ready',push:'ready'}),recordReminderReceived(){},remindersSupported:true,resumeReminderWork(){},stopReminderWork:async()=>{},syncLocalReminders:async()=>{},registerPushDevice:async()=>{},onReminderResync:()=>()=>{}}}).ReminderSync;
 const response=(date,account='owner',url='/today')=>({actionIdentifier:'default',notification:{date,request:{identifier:'comeback',content:{data:{url,...(account?{account}:{})}}}}});
 state.render(component,{account:'owner'});await tick();
 const first=response(1000),second=response(2000);tap(first);tap(first);tap(second);tap(first);
 assert.deepEqual(routes,['/today','/today'],'separate deliveries open, repeated cold/listener events do not');
 tap(response(3000,'old-owner'));tap(response(4000,null));tap(response(5000,'owner','https://outside.example'));tap(response(undefined));
 assert.equal(routes.length,2,'missing owner, wrong owner, malformed date and unapproved routes stay inert');
 const oldTap=tap;state.render(component,{account:'new-owner'});await tick();
 oldTap(response(6000));tap(response(7000));tap(response(8000,'new-owner','/train'));
 assert.deepEqual(routes,['/today','/today','/train']);state.unmount();
});

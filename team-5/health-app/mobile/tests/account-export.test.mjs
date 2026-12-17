import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import {randomUUID} from 'node:crypto';

const tick=()=>new Promise(resolve=>setImmediate(resolve));
function load(path,deps,globals={}){
 const module={exports:{}};const code=ts.transpileModule(fs.readFileSync(new URL(path,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText;
 vm.runInNewContext(code,{module,exports:module.exports,require:name=>{assert(name in deps,name);return deps[name];},AbortSignal,AbortController,TextEncoder,Date,Error,Blob,console,...globals});return module.exports;
}
const record=(key,owner='alice')=>({table:'plans',key,data:{user_id:owner,title:'Synthetic private title'}});
const page=(records,complete=true,next_cursor=null)=>({version:1,generated_at:new Date().toISOString(),snapshot_consistent:false,scope:'public_business_data',records,complete,next_cursor});
function exporter(responses){
 let owner='alice',retired=false;const calls=[];
 const db={rpc:(name,args)=>{const call={name,args};calls.push(call);return{setHeader:(header,value)=>{call.header=header;call.authorization=value;return{abortSignal:async signal=>{call.signal=signal;const result=responses(calls.length-1);return await result;}};}};}};
 const account={db,userId:'alice',authorization:'Bearer synthetic-alice'};
 const api=load('../src/lib/account-export.ts',{'./account-request':{accountRequest:async()=>account,assertRequestAccount:async()=>{if(owner!==account.userId)throw Error('account changed');}},'./supabase':{isAccountSessionRetired:()=>retired}});
 return{api,calls,switch:()=>{owner='bob';},retire:()=>{retired=true;}};
}
test('export follows every owner-pinned page and returns all records only on completion',async()=>{
 const records=Array.from({length:105},(_,i)=>record(String(i).padStart(4,'0'))),progress=[];
 const app=exporter(index=>({data:index===0?page(records.slice(0,100),false,{table:4,key:'0099'}):page(records.slice(100))}));
 const controller=new AbortController(),result=await app.api.prepareAccountExport('alice',controller.signal,n=>progress.push(n));
 const saved=JSON.parse(result.json);assert.equal(saved.records.length,105);assert.equal(saved.owner_id,'alice');assert.equal(saved.snapshot_consistent,false);assert.deepEqual(progress,[100,105]);
 assert.equal(app.calls.length,2);assert.deepEqual(JSON.parse(JSON.stringify(app.calls[1].args)),{p_cursor:{table:4,key:'0099'},p_limit:100});
 assert(app.calls.every(c=>c.name==='export_account_data'&&c.authorization==='Bearer synthetic-alice'&&c.signal===controller.signal));
});
test('foreign, deleted, malformed and duplicate records or nonadvancing cursors fail without returning partial JSON',async()=>{
 for(const first of [page([record('a','bob')]),page([{...record('a'),table:'auth.users'}]),page([{table:'body_records',key:'a',data:{user_id:'alice',deleted_at:'2026-01-01'}}]),page([record('a'),record('a')]),page([],false,{table:4,key:'a'}),{...page([]),scope:'all_data'},page([],true,{table:0,key:''})]){
  const app=exporter(()=>({data:first}));await assert.rejects(app.api.prepareAccountExport('alice',new AbortController().signal),/verified/);assert.equal(app.calls.length,1);
 }
 for(const next of [{table:4,key:'a'},{table:3,key:'z'}]){
  const app=exporter(index=>({data:page([record(index?'b':'a')],false,index?next:{table:4,key:'a'})}));await assert.rejects(app.api.prepareAccountExport('alice',new AbortController().signal),/verified/);assert.equal(app.calls.length,2);
 }
});
test('export stops on cancellation, switched or retired account and explicit page limits never truncate',async()=>{
 const controller=new AbortController();const cancelled=exporter(()=>({data:page([record('a')],false,{table:4,key:'a'})}));
 await assert.rejects(cancelled.api.prepareAccountExport('alice',controller.signal,()=>controller.abort()),/abort/i);assert.equal(cancelled.calls.length,1);
 for(const change of ['switch','retire']){let app;app=exporter(()=>{app[change]();return{data:page([record('a')])};});await assert.rejects(app.api.prepareAccountExport('alice',new AbortController().signal),/changed|verified/);}
 const wrong=exporter(()=>{throw Error('must not request');});await assert.rejects(wrong.api.prepareAccountExport('bob',new AbortController().signal));assert.equal(wrong.calls.length,0);
 const endless=exporter(index=>({data:page([record(String(index).padStart(5,'0'))],false,{table:4,key:String(index).padStart(5,'0')})}));await assert.rejects(endless.api.prepareAccountExport('alice',new AbortController().signal),/device limit.*No partial/);assert.equal(endless.calls.length,1000);
 const oversized=exporter(()=>({error:{code:'54000'}}));await assert.rejects(oversized.api.prepareAccountExport('alice',new AbortController().signal),/too large.*complete export/);
});

function files({web=false,available=true,writeFail=false,shareFail=false,hold=false,accountFailAt=0,clickFail=false}={}){
 const stored=new Map(),shares=[],revoked=[],links=[],blobs=[];let checks=0,release,folderExists=false;
 const shared=hold?new Promise(resolve=>{release=resolve;}):Promise.resolve();
 class File{constructor(directory,name){this.name=name;this.uri=directory.uri+'/'+name;}get exists(){return stored.has(this.uri);}create(){if(this.exists)throw Error('collision');stored.set(this.uri,'');}write(value){if(writeFail)throw Error('write failure');stored.set(this.uri,value);}delete(){stored.delete(this.uri);}}
 class Directory{constructor(base,name){this.uri=base+'/'+name;}get exists(){return folderExists;}create(){folderExists=true;}list(){return [...stored.keys()].filter(uri=>uri.startsWith(this.uri+'/')).map(uri=>new File(this,uri.slice(this.uri.length+1)));}}
 const api=load('../src/lib/account-export-file.ts',{'react-native':{Platform:{OS:web?'web':'ios'}},'expo-file-system':{File,Directory,Paths:{cache:'cache://private'}},'expo-crypto':{randomUUID},'expo-sharing':{isAvailableAsync:async()=>available,shareAsync:async(uri,options)=>{shares.push({uri,options});if(shareFail)throw Error('share failure');await shared;}},'./account-export':{assertExportAccount:async()=>{if(++checks===accountFailAt)throw Error('account changed');}}},{Date:{now:()=>123},URL:{createObjectURL:blob=>{blobs.push(blob);return'blob:local';},revokeObjectURL:url=>revoked.push(url)},document:{createElement:()=>{const a={click:()=>{if(clickFail)throw Error('download failed');a.clicked=true;},remove:()=>{a.removed=true;}};links.push(a);return a;},body:{appendChild:()=>{}}},setTimeout:fn=>fn(),fetch:()=>{throw Error('Exports must never upload');}});
 const result={account:{userId:'alice'},json:'{"synthetic_private_data":true}'};
 return{api,result,stored,shares,revoked,links,blobs,release:()=>release?.(),seed:name=>{folderExists=true;stored.set('cache://private/forme-account-exports-v1/'+name,'old');}};
}
test('native export removes its temporary file after success, write/share failure or account change',async()=>{
 for(const options of [{},{writeFail:true},{shareFail:true},{accountFailAt:3},{accountFailAt:4},{available:false}]){
  const app=files(options),run=app.api.saveAccountExport(app.result,new AbortController().signal);
  if(Object.keys(options).length)await assert.rejects(run);else await run;
  assert.equal(app.stored.size,0);if(options.accountFailAt===3||options.available===false)assert.equal(app.shares.length,0);
 }
});
test('aborting while the native share dialog is open removes the file immediately and reports no success',async()=>{
 const app=files({hold:true}),controller=new AbortController();const result=app.api.saveAccountExport(app.result,controller.signal);await tick();assert.equal(app.stored.size,1);assert.equal(app.shares.length,1);
 controller.abort();assert.equal(app.stored.size,0);app.release();await assert.rejects(result,/abort/i);assert.equal(app.stored.size,0);
});
test('cache cleanup is confined to owned export names and skips concurrent active files',async()=>{
 const app=files({hold:true});app.seed('forme-data-100.json');app.seed('other-private.json');
 const a=app.api.saveAccountExport(app.result,new AbortController().signal),b=app.api.saveAccountExport(app.result,new AbortController().signal);await tick();
 assert.equal(app.shares.length,2);assert.notEqual(app.shares[0].uri,app.shares[1].uri);app.api.clearTemporaryAccountExports();assert.equal(app.stored.size,3);assert(![...app.stored.keys()].some(uri=>uri.endsWith('forme-data-100.json')));
 app.release();await Promise.all([a,b]);assert.equal(app.stored.size,1);assert([...app.stored.keys()][0].endsWith('other-private.json'));
});
test('web export uses a local Blob download with revocation even on click failure and never native sharing',async()=>{
 for(const fail of [false,true]){const app=files({web:true,clickFail:fail}),run=app.api.saveAccountExport(app.result,new AbortController().signal);if(fail)await assert.rejects(run);else await run;
  assert.equal(await app.blobs[0].text(),app.result.json);assert.equal(app.links[0].href,'blob:local');assert.match(app.links[0].download,/^forme-data-123-[0-9a-f-]+\.json$/);assert.equal(app.links[0].removed,true);assert.deepEqual(app.revoked,['blob:local']);assert.equal(app.shares.length,0);assert.equal(app.stored.size,0);
 }
});

const element=(type,props,...children)=>({type,props:{...props,children}});
const flatten=node=>Array.isArray(node)?node.flatMap(flatten):node&&typeof node==='object'?[node,...flatten(node.props?.children)]:[];
function component({fail=false,anonymous=false}={}){
 const cells=[],effects=[],prepares=[],saves=[];let cursor=0,resolve;
 const react={__esModule:true,default:{createElement:element,Fragment:'Fragment'},useState:initial=>{const i=cursor++;if(!(i in cells))cells[i]=initial;return[cells[i],v=>{cells[i]=v;}];},useRef:initial=>{const i=cursor++;if(!(i in cells))cells[i]={current:initial};return cells[i];},useEffect:fn=>{const i=cursor++;if(!(i in cells)){cells[i]=true;effects.push(fn());}}};
 const ready=new Promise(r=>{resolve=r;});const api=load('../src/components/ExportAccountData.tsx',{react,'react-native':{Modal:'Modal',Platform:{OS:'ios'},ScrollView:'ScrollView',Text:'Text',View:'View'},'react-native-safe-area-context':{SafeAreaView:'SafeAreaView'},'../lib/session':{useSession:()=>({session:{user:{id:'alice',is_anonymous:anonymous}}})},'../lib/account-export':{prepareAccountExport:async(account,signal,progress)=>{prepares.push({account,signal});await ready;progress(105);if(fail)throw Error('Synthetic export failure');return{account,json:'synthetic'};}},'../lib/account-export-file':{clearTemporaryAccountExports:()=>{},saveAccountExport:async(result,signal)=>{saves.push({result,signal});}},'../theme':{useAppTheme:()=>({styles:{}})},'./ui':{Button:'Button',Message:'Message'}});
 const render=()=>{cursor=0;return api.AccountDataExport({account:'alice'});};const press=title=>{const button=flatten(render()).find(n=>n.type==='Button'&&n.props.title===title);assert(button,title);button.props.onPress();};
 return{api,prepares,saves,render,press,release:resolve,unmount:()=>effects.forEach(fn=>fn?.())};
}
test('export UI prevents duplicate requests, cancels on close/unmount and hides anonymous entry',async()=>{
 assert.equal(component({anonymous:true}).api.ExportAccountData(),null);
 for(const unmount of [false,true]){const app=component();app.press('Choose where to save');app.press('Preparing…');assert.equal(app.prepares.length,1);if(unmount)app.unmount();else app.press('Cancel export');assert.equal(app.prepares[0].signal.aborted,true);app.release();await tick();assert.equal(app.saves.length,0);}
 const failed=component({fail:true});failed.press('Choose where to save');failed.release();await tick();assert.equal(failed.saves.length,0);assert(flatten(failed.render()).some(n=>n.type==='Message'&&n.props.text==='Synthetic export failure'));
});

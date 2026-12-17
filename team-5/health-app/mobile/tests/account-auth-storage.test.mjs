import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import {createClient,processLock} from '@supabase/supabase-js';

const module={exports:{}};
vm.runInNewContext(ts.transpileModule(fs.readFileSync(new URL('../src/lib/account-auth-storage.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{module,exports:module.exports,Error});
const {createAccountAuthStorage,createMemoryAuthStorage}=module.exports;
const A='10000000-0000-4000-8000-000000000001',B='20000000-0000-4000-8000-000000000002',key='sb-synthetic-auth-token';
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const defer=()=>{let resolve;const promise=new Promise(done=>{resolve=done;});return{promise,resolve};};
function backing(){const values=new Map();return{values,getItem:name=>values.get(name)??null,setItem:(name,value)=>{values.set(name,value);},removeItem:name=>{values.delete(name);}};}
function session(id){return{user:{id,email:'synthetic@example.invalid',aud:'authenticated'},access_token:'synthetic-access-'+id,refresh_token:'synthetic-refresh-'+id,token_type:'bearer',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600};}
const storedOwner=store=>JSON.parse(store.values.get(key)??'null')?.user?.id??null;
function managed(store,options){
 const auth=createAccountAuthStorage(store,key,options);let storage=auth.createStorage();
 auth.subscribeGeneration(()=>{storage=auth.createStorage();});
 return{...auth,get storage(){return storage;}};
}

test('owner comparison and removal exclude a sign-in writing during guest cleanup',async()=>{
 const store=backing(),auth=managed(store),wait=defer(),started=defer();
 await auth.storage.setItem(key,JSON.stringify(session(A)));
 const deleting=auth.retire(A,async()=>{started.resolve();await wait.promise;});await started.promise;
 const switching=auth.storage.setItem(key,JSON.stringify(session(B)));await tick();assert.equal(storedOwner(store),A);
 wait.resolve();await Promise.all([deleting,switching]);assert.equal(storedOwner(store),B);
 await auth.retire(A,async()=>assert.fail('must not clear B guest intake'));assert.equal(storedOwner(store),B);
});

test('late deleted-owner writes fail and persistent retirement survives a new adapter',async()=>{
 const store=backing(),auth=managed(store);await auth.storage.setItem(key,JSON.stringify(session(B)));const previous=auth.storage;await auth.retire(A);
 await previous.removeItem(key);assert.equal(storedOwner(store),B);assert.equal(await previous.getItem(key),null);
 await assert.rejects(auth.storage.setItem(key,JSON.stringify(session(A))),/ACCOUNT_DELETED/);assert.equal(storedOwner(store),B);
 const restarted=managed(store);await assert.rejects(restarted.storage.setItem(key,JSON.stringify(session(A))),/ACCOUNT_DELETED/);
 assert.equal(storedOwner(store),B);assert.equal(store.values.get(key+'.deleted.'+A),'1');
});

test('independent browser adapters share their lock and persist a cross-tab retirement fence',async()=>{
 let lock=Promise.resolve();const exclusive=work=>{const result=lock.catch(()=>{}).then(work);lock=result;return result;};
 const store=backing(),one=managed(store,{exclusive,crossTab:true}),two=managed(store,{exclusive,crossTab:true}),wait=defer(),started=defer();
 await one.storage.setItem(key,JSON.stringify(session(A)));
 const deleting=one.retire(A,async()=>{started.resolve();await wait.promise;});await started.promise;
 two.observeStorageChange(key+'.generation',store.values.get(key+'.generation'));
 const switching=two.storage.setItem(key,JSON.stringify(session(B)));wait.resolve();await Promise.all([deleting,switching]);
 assert.equal(storedOwner(store),B);await assert.rejects(two.storage.setItem(key,JSON.stringify(session(A))),/ACCOUNT_DELETED/);
 const events=[];two.subscribe(id=>events.push(id));two.observeStorageChange(key+'.deleted.'+B,'1');assert.deepEqual(events,[B]);
});

test('unavailable cross-tab locking and malformed storage fail closed without removing another session',async()=>{
 const store=backing();store.values.set(key,JSON.stringify(session(B)));
 await assert.rejects(createAccountAuthStorage(store,key,{crossTab:true}).retire(A),/AUTH_STORAGE_LOCK_UNAVAILABLE/);assert.equal(storedOwner(store),B);
 store.values.set(key,'invalid');await assert.rejects(createAccountAuthStorage(store,key).retire(A),/DEVICE_SESSION_CLEANUP_PENDING/);assert.equal(store.values.get(key),'invalid');
});

test('a partial session cleanup remains retryable without deleting a replacement owner',async()=>{
 const store=backing(),auth=managed(store);await auth.storage.setItem(key,JSON.stringify(session(A)));
 await assert.rejects(auth.retire(A,async()=>{throw Error('synthetic device error');}));assert.equal(await auth.storage.getItem(key),null);
 await auth.storage.setItem(key,JSON.stringify(session(B)));await auth.retire(A,async()=>assert.fail('B is current'));assert.equal(storedOwner(store),B);
});

test('a failed durable retirement still fences old SDK removals before a replacement sign-in',async()=>{
 const store=backing(),auth=managed(store);await auth.storage.setItem(key,JSON.stringify(session(B)));const previous=auth.storage;
 const save=store.setItem;store.setItem=(name,value)=>{if(name.includes('.deleted.'))throw Error('synthetic unavailable disk');save(name,value);};
 await assert.rejects(auth.retire(A),/unavailable disk/);
 await previous.removeItem(key);assert.equal(storedOwner(store),B);
 await auth.storage.setItem(key,JSON.stringify(session(B)));assert.equal(storedOwner(store),B);
});

function sdkHarness(fetch){
 const store=backing(),clients=[],mod={exports:{}};
 const dependencies={
  'react-native-url-polyfill/auto':{},'react-native':{Platform:{OS:'ios'},AppState:{}},
  'expo-secure-store':{getItemAsync:store.getItem,setItemAsync:store.setItem,deleteItemAsync:store.removeItem},
  './auth-links':{},'./account-auth-storage':{createAccountAuthStorage,createMemoryAuthStorage},
  '@supabase/supabase-js':{processLock,createClient(url,publishable,options){const client=createClient(url,publishable,{...options,auth:{...options.auth,autoRefreshToken:false},global:{fetch}});clients.push(client);return client;}},
 };
 vm.runInNewContext(ts.transpileModule(fs.readFileSync(new URL('../src/lib/supabase.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,{module:mod,exports:mod.exports,URL,process:{env:{EXPO_PUBLIC_SUPABASE_URL:'https://synthetic.supabase.co',EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'synthetic-public'}},require:name=>{assert(name in dependencies,name);return dependencies[name];}});
 return{api:mod.exports,store,clients,dispose:()=>Promise.all(clients.map(client=>client.auth.dispose()))};
}

test('actual Supabase boundary rotates fenced SDK clients while a concurrent sign-in preserves B',async()=>{
 const late=defer(),app=sdkHarness(async(_url,options)=>{
  const {email}=JSON.parse(options.body);if(email==='late@example.invalid')await late.promise;
  return new Response(JSON.stringify(session(email==='b@example.invalid'?B:A)),{status:200,headers:{'content-type':'application/json'}});
 });
 try{
  await app.api.supabase.auth.getSession();await app.api.supabase.auth.signInWithPassword({email:'a@example.invalid',password:'synthetic-password'});
  const oldClient=app.api.supabase,old=oldClient.auth.signInWithPassword({email:'late@example.invalid',password:'synthetic-password'});await tick();
  const wait=defer(),started=defer();const deleting=app.api.retireDeletedAccountSession(A,async()=>{started.resolve();await wait.promise;});await started.promise;
  assert.notEqual(app.api.supabase,oldClient);
  const switching=app.api.supabase.auth.signInWithPassword({email:'b@example.invalid',password:'synthetic-password'});await tick();wait.resolve();
  await Promise.all([deleting,switching]);late.resolve();await assert.rejects(old,/AUTH_CLIENT_RETIRED/);
  assert.equal((await app.api.supabase.auth.getSession()).data.session.user.id,B);assert.equal(storedOwner(app.store),B);
 }finally{await app.dispose();}
});

test('an in-flight old SDK refresh failure cannot remove the replacement account session',async()=>{
 const wait=defer(),started=defer(),app=sdkHarness(async(url,options)=>{
  if(url.includes('refresh_token')){started.resolve();await wait.promise;return new Response(JSON.stringify({msg:'Synthetic expired refresh',code:'refresh_token_not_found'}),{status:400,headers:{'content-type':'application/json'}});}
  return new Response(JSON.stringify(session(JSON.parse(options.body).email==='b@example.invalid'?B:A)),{status:200,headers:{'content-type':'application/json'}});
 });
 try{
  await app.api.supabase.auth.getSession();await app.api.supabase.auth.signInWithPassword({email:'a@example.invalid',password:'synthetic-password'});
  const old=app.api.supabase.auth.refreshSession();await started.promise;
  await app.api.retireDeletedAccountSession(A);
  await app.api.supabase.auth.signInWithPassword({email:'b@example.invalid',password:'synthetic-password'});
  wait.resolve();assert((await old).error);
  assert.equal((await app.api.supabase.auth.getSession()).data.session.user.id,B);assert.equal(storedOwner(app.store),B);
 }finally{await app.dispose();}
});

test('B sign-in fences A refresh before the delayed deletion receipt is received',async()=>{
 const wait=defer(),started=defer(),app=sdkHarness(async(url,options)=>{
  if(url.includes('refresh_token')){started.resolve();await wait.promise;return new Response(JSON.stringify({msg:'Synthetic deleted account',code:'refresh_token_not_found'}),{status:400,headers:{'content-type':'application/json'}});}
  return new Response(JSON.stringify(session(JSON.parse(options.body).email==='b@example.invalid'?B:A)),{status:200,headers:{'content-type':'application/json'}});
 });
 try{
  await app.api.supabase.auth.getSession();await app.api.supabase.auth.signInWithPassword({email:'a@example.invalid',password:'synthetic-password'});
  const old=app.api.supabase.auth.refreshSession();await started.promise;
  await app.api.supabase.auth.signInWithPassword({email:'b@example.invalid',password:'synthetic-password'});
  assert.equal(storedOwner(app.store),B);
  wait.resolve();assert((await old).error);
  await app.api.retireDeletedAccountSession(A,async()=>assert.fail('B guest intake must survive'));
  assert.equal((await app.api.supabase.auth.getSession()).data.session.user.id,B);
 }finally{await app.dispose();}
});

test('web credentials stay in memory, legacy tokens are purged without importing, and reload starts signed out',async()=>{
 const persistent=backing(),tab=backing(),prefix=key+'.deleted.';
 for(const store of [persistent,tab])for(const suffix of ['','-user','-code-verifier'])store.values.set(key+suffix,'synthetic old credential');
 persistent.values.set('unrelated.preference','keep');
 const store=createMemoryAuthStorage(key,()=>[persistent,tab],prefix),webKey=key+'.tab.synthetic';
 assert.equal(await store.getItem(webKey),null);
 await store.setItem(webKey,JSON.stringify(session(A)));assert.equal(JSON.parse(await store.getItem(webKey)).user.id,A);
 assert.deepEqual([...persistent.values],[['unrelated.preference','keep']]);assert.equal(tab.values.size,0);
 const reloaded=createMemoryAuthStorage(key,()=>[persistent,tab],prefix);assert.equal(await reloaded.getItem(webKey),null);
});

test('web cleanup failure is visible and cannot silently reuse a persistent credential',async()=>{
 const legacy=backing();legacy.values.set(key,JSON.stringify(session(A)));legacy.removeItem=()=>{throw Error('synthetic cleanup denied');};
 const store=createMemoryAuthStorage(key,()=>[legacy],key+'.deleted.');
 await assert.rejects(store.getItem(key),/cleanup denied/);
 await assert.rejects(store.setItem(key,JSON.stringify(session(B))),/cleanup denied/);
 assert.equal(storedOwner(legacy),A);
});

test('independent memory tabs retain owner fences and share only deletion tombstones',async()=>{
 const persistent=backing(),prefix=key+'.deleted.';
 const one=managed(createMemoryAuthStorage(key,()=>[persistent],prefix),{retirementPrefix:prefix});
 const two=managed(createMemoryAuthStorage(key,()=>[persistent],prefix),{retirementPrefix:prefix});
 await one.storage.setItem(key,JSON.stringify(session(A)));await two.storage.setItem(key,JSON.stringify(session(B)));
 const previous=one.storage;await one.retire(A);
 await previous.removeItem(key);assert.equal(await previous.getItem(key),null);
 assert.equal(JSON.parse(await two.storage.getItem(key)).user.id,B);
 await assert.rejects(two.storage.setItem(key,JSON.stringify(session(A))),/ACCOUNT_DELETED/);
 assert.deepEqual([...persistent.values],[[prefix+A,'1']]);
});

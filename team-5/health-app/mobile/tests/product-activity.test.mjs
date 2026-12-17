import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function activity({os='android',state='active',visibility='visible',owner='alice',anonymous=false}={}){
 let session=owner?{user:{id:owner,is_anonymous:anonymous}}:null,cleanup,previousAccount,serial=0;
 const timers=new Map(),appListeners=new Set(),visibilityListeners=new Set(),events=[];
 const appState={currentState:state,addEventListener:(_type,fn)=>{appListeners.add(fn);return{remove:()=>appListeners.delete(fn)};}};
 const document={visibilityState:visibility,addEventListener:(_type,fn)=>visibilityListeners.add(fn),removeEventListener:(_type,fn)=>visibilityListeners.delete(fn)};
 const modules={react:{useEffect:(fn,deps)=>{if(deps[0]!==previousAccount){cleanup?.();previousAccount=deps[0];cleanup=fn();}}},'react-native':{AppState:appState,Platform:{OS:os}},'../lib/session':{useSession:()=>({session})},'../lib/product-analytics':{recordAnalyticsEvent:async(...args)=>{events.push(args);}}};
 const module={exports:{}};const source=fs.readFileSync(new URL('../src/components/ProductActivity.tsx',import.meta.url),'utf8');
 const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 vm.runInNewContext(code,{module,exports:module.exports,require:name=>{assert(name in modules,name);return modules[name];},document,setInterval:(fn,ms)=>{assert.equal(ms,60000);timers.set(++serial,fn);return serial;},clearInterval:id=>timers.delete(id)});
 const render=()=>module.exports.ProductActivity();render();
 return{events,timers,appListeners,visibilityListeners,render,unmount:()=>{cleanup?.();cleanup=undefined;},switch:(id,isAnonymous=false)=>{session=id?{user:{id,is_anonymous:isAnonymous}}:null;render();},state:value=>{appState.currentState=value;for(const listener of [...appListeners])listener(value);},visibility:value=>{document.visibilityState=value;for(const listener of [...visibilityListeners])listener();},tick:()=>{for(const timer of [...timers.values()])timer();}};
}
test('foreground lifecycle emits only fixed account-bound actions and stops when backgrounded',()=>{
 const app=activity();assert.deepEqual(app.events,[['form_app_opened','alice']]);assert.equal(app.timers.size,1);
 app.render();app.state('active');assert.equal(app.events.length,1);assert.equal(app.timers.size,1);
 app.tick();assert.deepEqual(app.events.at(-1),['form_foreground_minute','alice']);
 app.state('inactive');assert.equal(app.timers.size,0);app.tick();assert.equal(app.events.length,2);
 app.state('background');assert.equal(app.events.length,2);app.state('active');assert.deepEqual(app.events.at(-1),['form_app_opened','alice']);assert.equal(app.timers.size,1);
 app.unmount();assert.equal(app.timers.size,0);assert.equal(app.appListeners.size,0);
});
test('hidden web tabs never accrue foreground minutes and visibility restoration resumes once',()=>{
 const app=activity({os:'web',visibility:'hidden'});assert.equal(app.events.length,0);assert.equal(app.timers.size,0);
 app.visibility('visible');app.visibility('visible');assert.equal(app.events.length,1);assert.equal(app.timers.size,1);
 app.tick();app.visibility('hidden');app.tick();assert.equal(app.events.length,2);assert.equal(app.timers.size,0);
 app.visibility('visible');assert.equal(app.events.length,3);app.unmount();assert.equal(app.visibilityListeners.size,0);
});
test('guest/anonymous users have no listeners; account switches and stale queued callbacks cannot collect for the prior account',()=>{
 for(const config of [{owner:null},{anonymous:true}]){const app=activity(config);assert.equal(app.events.length,0);assert.equal(app.appListeners.size,0);assert.equal(app.timers.size,0);}
 const app=activity(),staleTick=[...app.timers.values()][0],staleResume=[...app.appListeners][0];
 app.switch('bob');assert.deepEqual(app.events.at(-1),['form_app_opened','bob']);const count=app.events.length;
 staleTick();staleResume();assert.equal(app.events.length,count);assert.equal(app.timers.size,1);
 app.tick();assert.deepEqual(app.events.at(-1),['form_foreground_minute','bob']);app.switch(null);assert.equal(app.timers.size,0);assert.equal(app.appListeners.size,0);
 const final=app.events.length;staleTick();staleResume();assert.equal(app.events.length,final);
});

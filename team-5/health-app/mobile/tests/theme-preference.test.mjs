import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const moduleUrl=source=>'data:text/javascript;base64,'+Buffer.from(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText).toString('base64');
const preferenceUrl=moduleUrl(readFileSync(new URL('../src/lib/theme-preference.ts',import.meta.url),'utf8'));
const {createThemePreferenceStore,isThemePreference,resolveTheme,timeThemeFrame,mixHex,localMinutes}=await import(preferenceUrl);
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};};
const tick=()=>new Promise(resolve=>setImmediate(resolve));

test('System follows live OS changes while explicit choices remain stable',()=>{
 for(const os of ['light','dark','unspecified',null]){assert.equal(resolveTheme('light',os),'light');assert.equal(resolveTheme('dark',os),'dark');}
 assert.equal(resolveTheme('system','dark'),'dark');assert.equal(resolveTheme('system','light'),'light');assert.equal(resolveTheme('system',null),'light');
 assert.equal(isThemePreference('system'),true);
 for(const invalid of [null,{},'auto','Dark','',false])assert.equal(isThemePreference(invalid),false);
});
test('stored legacy choices remain intact; new or unavailable storage defaults to local Time',async()=>{
 for(const stored of ['time','system','dark','light','bad',null]){const store=createThemePreferenceStore({getItem:async()=>stored,setItem:async()=>{}});assert.equal(store.getSnapshot(),'time');await store.load();assert.equal(store.getSnapshot(),isThemePreference(stored)?stored:'time');}
 const store=createThemePreferenceStore({getItem:async()=>{throw Error('offline');},setItem:async()=>{}});await store.load();assert.equal(store.getSnapshot(),'time');
});
test('time frames use local clock, interpolate within a period and wrap midnight',()=>{
 assert.equal(localMinutes(new Date(2026,11,2,8,30,30)),510.5);
 assert.equal(isThemePreference('time'),true);
 assert.deepEqual(timeThemeFrame(1440),timeThemeFrame(0));
 assert.deepEqual(timeThemeFrame(-1),timeThemeFrame(1439));
 assert.deepEqual(timeThemeFrame(600),{from:'morning',to:'midday',progress:0.5});
 assert.equal(mixHex('#000000','#ffffff',0.5),'#808080');
 assert.equal(resolveTheme('time','light',60),'dark');
 assert.equal(resolveTheme('time','dark',720),'light');
});
test('late storage hydration cannot overwrite a newer user selection',async()=>{
 const read=deferred();const store=createThemePreferenceStore({getItem:()=>read.promise,setItem:async()=>{}});
 const loading=store.load();await store.setPreference('dark');read.resolve('light');await loading;assert.equal(store.getSnapshot(),'dark');
});
test('rapid choices persist serially and retain latest visible preference',async()=>{
 const first=deferred(),calls=[];let persisted='system';
 const store=createThemePreferenceStore({getItem:async()=>null,setItem:async(_key,value)=>{calls.push(value);if(value==='dark')await first.promise;persisted=value;}});
 const dark=store.setPreference('dark'),light=store.setPreference('light');assert.equal(store.getSnapshot(),'light');await tick();assert.deepEqual(calls,['dark']);first.resolve();await Promise.all([dark,light]);assert.deepEqual(calls,['dark','light']);assert.equal(persisted,'light');
});
test('failed latest choice restores last saved preference and a later retry works',async()=>{
 let reject=true;const store=createThemePreferenceStore({getItem:async()=> 'dark',setItem:async()=>{if(reject)throw Error('disk');}});await store.load();await assert.rejects(store.setPreference('light'),/disk/);assert.equal(store.getSnapshot(),'dark');reject=false;await store.setPreference('light');assert.equal(store.getSnapshot(),'light');
});
test('failure of an older queued write does not roll back a newer choice',async()=>{
 const first=deferred();const store=createThemePreferenceStore({getItem:async()=>null,setItem:async(_key,value)=>{if(value==='dark')await first.promise;}});
 const old=store.setPreference('dark'),rejected=assert.rejects(old,/disk/),latest=store.setPreference('light');first.reject(Error('disk'));await rejected;await latest;assert.equal(store.getSnapshot(),'light');
});
test('late hydration restores the saved baseline after a failed cold-start choice',async()=>{
 const read=deferred();const store=createThemePreferenceStore({getItem:()=>read.promise,setItem:async()=>{throw Error('disk');}});const loading=store.load();await assert.rejects(store.setPreference('light'));read.resolve('dark');await loading;assert.equal(store.getSnapshot(),'dark');
});
test('subscriptions deliver changes and stop after cleanup; invalid choices never write',async()=>{
 let count=0,writes=0;const store=createThemePreferenceStore({getItem:async()=>null,setItem:async()=>{writes++;}});const cleanup=store.subscribe(()=>count++);await store.setPreference('dark');cleanup();await store.setPreference('light');assert.equal(count,1);await assert.rejects(store.setPreference('invalid'));await store.setPreference('system');assert.equal(store.getSnapshot(),'system');assert.equal(writes,3);
});

const theme=readFileSync(new URL('../src/theme.ts',import.meta.url),'utf8');
const ast=ts.createSourceFile('theme.ts',theme,ts.ScriptTarget.Latest,true);
const paletteSource=ast.statements.filter(node=>ts.isVariableStatement(node)&&node.declarationList.declarations.some(declaration=>['lightColors','darkColors'].includes(declaration.name.getText(ast)))).map(node=>node.getText(ast)).join('\n');
const {lightColors,darkColors}=await import(moduleUrl(paletteSource));
function luminance(hex){const channels=hex.slice(1).match(/../g).map(value=>parseInt(value,16)/255).map(value=>value<=0.04045?value/12.92:((value+0.055)/1.055)**2.4);return channels[0]*0.2126+channels[1]*0.7152+channels[2]*0.0722;}
function contrast(a,b){const values=[luminance(a),luminance(b)].sort((x,y)=>y-x);return(values[0]+0.05)/(values[1]+0.05);}
for(const [name,palette]of Object.entries({light:lightColors,dark:darkColors}))test(`${name} text, action, error and status palettes meet 4.5:1 contrast`,()=>{
 for(const [text,bg]of [['ink','paper'],['muted','card'],['muted','surfaceContainer'],['onAccent','accent'],['onAction','action'],['onAccentContainer','accentContainer'],['error','errorSoft'],['success','successSoft'],['warning','warningSoft']])assert.ok(contrast(palette[text],palette[bg])>=4.5,`${name} ${text}/${bg} contrast ${contrast(palette[text],palette[bg]).toFixed(2)}`);
 assert(contrast(palette.onAction,mixHex(palette.action,'#ffffff',0.08))>=4.5,'primary label stays readable at the brightest gradient stop');
});
const timeSource=ast.statements.filter(node=>(ts.isVariableStatement(node)&&node.declarationList.declarations.some(declaration=>['timePalettes'].includes(declaration.name.getText(ast))))||(ts.isFunctionDeclaration(node)&&node.name?.text==='timeColors')).map(node=>node.getText(ast)).join('\n');
const {timeColors}=await import(moduleUrl(`import {contrastRatio,mixHex,readableColor,resolveTheme,timeThemeFrame} from ${JSON.stringify(preferenceUrl)};\n${paletteSource}\n${timeSource}`));
test('07:00 has reached the mist-blue page and cream card, while midnight stays dark',()=>{
 assert.equal(timeColors(420).paper,lightColors.paper.toLowerCase());
 assert.equal(timeColors(420).card,lightColors.card.toLowerCase());
 assert.equal(timeColors(0).paper,darkColors.paper.toLowerCase());
});
test('every minute keeps reading and action surfaces legible throughout the local day',()=>{
 for(let minute=0;minute<1440;minute++){
  const palette=timeColors(minute);
  for(const text of ['ink','muted'])for(const bg of ['paper','card','soft','surfaceContainer','successSoft','warningSoft','errorSoft'])assert(contrast(palette[text],palette[bg])>=4.5,`${minute} ${text}/${bg}: ${contrast(palette[text],palette[bg])}`);
  assert(contrast(palette.onHero,palette.hero)>=4.5);
  assert(contrast(palette.onAction,palette.action)>=4.5);
 }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const module=source=>'data:text/javascript;base64,'+Buffer.from(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText).toString('base64');
const shared=module(fs.readFileSync(new URL('../../shared/nutrition.ts',import.meta.url),'utf8'));
const {emptyNutrients}=await import(shared);
const source=fs.readFileSync(new URL('../src/lib/nutrition-api.ts',import.meta.url),'utf8').replace("from '../../../shared/nutrition'",`from '${shared}'`);
let serial=0;
async function load(client){const key=`__nutritionApi${++serial}`;globalThis[key]=client;try{return await import(module(source.replace("import { supabase } from './supabase';",`const supabase=globalThis['${key}'];`)));}finally{delete globalThis[key];}}
const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222';
const facts={schemaVersion:1,foodId:'synthetic:1',name:'Oats',brand:null,barcode:null,serving:{amount:100,unit:'g',household:null},state:'raw',nutrients:{...emptyNutrients(),kcal:389,proteinG:16.9,carbsG:66.3,fatG:6.9},source:{kind:'cnf',reference:'Synthetic fixture',retrievedAt:null},notes:null};
const entry={id:'33333333-3333-4333-8333-333333333333',user_id:a,local_date:'2026-10-12',meal_slot:'breakfast',quantity:50,unit:'g',facts,nutrients:{...emptyNutrients(),kcal:194.5,proteinG:8.45,carbsG:33.15,fatG:3.45},note:'',created_at:'2026-10-12T12:00:00Z',deleted_at:null};
function mock(response){const state={user:a,anonymous:false,noSession:false,switchAtDispatch:false,calls:[],tokens:[]};
 const client={auth:{getSession:async()=>({data:{session:state.noSession?null:{access_token:state.user===a?'token-a':'token-b',user:{id:state.user}}},error:null}),getUser:async token=>{state.tokens.push(token);return {data:{user:{id:token==='token-a'?a:b,is_anonymous:state.anonymous}},error:null};}},from:name=>query(name),rpc:(name,payload)=>query(name,payload)};
 function query(name,payload){const call={name,payload,filters:[],headers:{},range:null};const q={select:()=>q,is:()=>q,order:()=>q,maybeSingle:()=>q,eq:(k,v)=>{call.filters.push([k,v]);return q;},gte:(k,v)=>{call.filters.push([k,v]);return q;},lte:(k,v)=>{call.filters.push([k,v]);return q;},lt:(k,v)=>{call.filters.push([k,v]);return q;},range:(start,end)=>{call.range=[start,end];return q;},setHeader:(k,v)=>{call.headers[k]=v;return q;},then:async(resolve,reject)=>{if(state.switchAtDispatch)state.user=b;state.calls.push(call);try{return resolve(await response(call,state));}catch(e){return reject(e);}}};return q;}
 return {client,state};
}
test('day combines legacy meals and independent food entries once and tracks partial nutrient coverage',async()=>{
 const {client,state}=mock(call=>({error:null,data:call.name==='nutrition_targets'?null:call.range[0]>0?[]:call.name==='food_entries'?[entry]:[{id:'legacy',kcal:100,protein_g:5,carbs_g:10,fat_g:4,logged_at:'2026-10-12T11:00:00Z'}]}));
 const api=await load(client),day=await api.loadNutritionDay('2026-10-12');assert.equal(day.foodEntries.length,1);assert.equal(day.legacyMeals.length,1);assert.equal(day.totals.known.kcal,294.5);assert.equal(day.totals.entryCount,2);assert.equal(day.totals.known.sodiumMg,null);assert.equal(day.totals.complete.sodiumMg,false);
 assert.equal(state.tokens.length,1);for(const call of state.calls){assert.equal(call.headers.Authorization,'Bearer token-a');assert(call.filters.some(([k,v])=>k==='user_id'&&v===a));}
});
test('pagination advances by returned page size even when server maximum is below 500',async()=>{
 const {client,state}=mock(call=>({error:null,data:call.range[0]<3?[{...entry,id:String(call.range[0])}]:[]}));const api=await load(client);const rows=await api.loadFoodEntries('2026-10-12');assert.equal(rows.length,3);assert.deepEqual(state.calls.map(c=>c.range[0]),[0,1,2,3]);
});
test('account switch at request dispatch never retargets the saved facts to a second user',async()=>{
 for(const mode of ['read','write']){const {client,state}=mock(()=>({data:mode==='read'?[]:entry,error:null}));state.switchAtDispatch=true;const api=await load(client);await assert.rejects(mode==='read'?()=>api.loadFoodEntries('2026-10-12'):()=>api.logFoodEntry({id:entry.id,localDate:entry.local_date,mealSlot:entry.meal_slot,quantity:50,unit:'g',facts,note:''}),/account changed/);assert.equal(state.calls.length,1);assert.equal(state.calls[0].headers.Authorization,'Bearer token-a');}
});
test('unsigned/anonymous requests and mismatched label units stop before database mutation',async()=>{
 for(const mode of ['unsigned','anonymous','units']){const {client,state}=mock(()=>({data:entry,error:null}));state.noSession=mode==='unsigned';state.anonymous=mode==='anonymous';const api=await load(client);await assert.rejects(()=>api.logFoodEntry({id:entry.id,localDate:'2026-10-12',mealSlot:'lunch',quantity:50,unit:mode==='units'?'ml':'g',facts,note:''}));assert.equal(state.calls.length,0);}
});
test('unknown save outcome retries the identical stable entry ID and payload',async()=>{
 let attempt=0;const {client,state}=mock(()=>++attempt===1?{data:null,error:{message:'Network request failed'}}:{data:entry,error:null});const api=await load(client),draft={id:entry.id,localDate:entry.local_date,mealSlot:entry.meal_slot,quantity:50,unit:'g',facts,note:''};await assert.rejects(()=>api.logFoodEntry(draft));assert.equal((await api.logFoodEntry(draft)).id,entry.id);assert.deepEqual(state.calls[0].payload,state.calls[1].payload);
});
test('malformed, foreign-account and wrong-ID receipts cannot clear the pending entry',async()=>{
 for(const data of [null,{},[],{...entry,id:'other'},{...entry,user_id:b}]){const {client}=mock(()=>({data,error:null}));const api=await load(client);await assert.rejects(()=>api.logFoodEntry({id:entry.id,localDate:entry.local_date,mealSlot:entry.meal_slot,quantity:50,unit:'g',facts,note:''}),/receipt/);}
});

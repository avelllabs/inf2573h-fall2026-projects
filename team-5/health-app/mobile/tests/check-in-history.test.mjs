import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

class Clock extends Date { constructor(...args) { super(...(args.length ? args : ['2026-12-02T15:30:00Z'])); } }
function evaluate(relative, dependencies = {}) {
 const module={exports:{}};
 const code=ts.transpileModule(fs.readFileSync(new URL(relative,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText;
 vm.runInNewContext(code,{module,exports:module.exports,Date:Clock,require:name=>{assert(name in dependencies,name);return dependencies[name];}});return module.exports;
}
const history=evaluate('../src/lib/check-in-history.ts');
const plain=value=>JSON.parse(JSON.stringify(value));
test('history preserves UTC month boundaries and rejects invalid, duplicate and future energy records',()=>{
 assert.equal(history.checkInMonth(new Date('2026-12-31T23:30:00-05:00')),'2027-01');
 assert.deepEqual(plain(history.checkInMonthRange('2026-12')),{start:'2026-12-01',end:'2027-01-01'});
 assert.throws(()=>history.checkInMonthRange('2026-13'),/valid/);
 const rows=[{day:'2026-12-01',energy:2},{day:'2026-12-02',energy:4},{day:'2026-12-02',energy:5},{day:'2026-12-03',energy:3},{day:'2026-12-00',energy:3},{day:'2026-11-30',energy:3},{day:'2026-12-01',energy:0}];
 assert.deepEqual(plain(history.checkInHistoryForMonth(rows,'2026-12')),[{day:'2026-12-02',energy:4},{day:'2026-12-01',energy:2}]);
 assert.equal(history.checkInHistoryForMonth([{day:'2026-02-30',energy:3}],'2026-02').length,0);
});
test('history queries only the signed-in owner and UTC month, bounded and read-only',async()=>{
 const calls=[];const q={};for(const name of ['select','eq','gte','lt','order','limit'])q[name]=(...args)=>{calls.push([name,...args]);return q;};q.then=resolve=>resolve({data:[{day:'2026-12-01',energy:4}],error:null});
 const api=evaluate('../src/lib/check-in.ts',{'./check-in-history':history,'./supabase':{supabase:{from:name=>{calls.push(['from',name]);return q;}}}});
 assert.deepEqual(plain(await api.loadCheckInHistory('owner-a','2026-12')),[{day:'2026-12-01',energy:4}]);
 assert.deepEqual(plain(calls),[['from','check_ins'],['select','day,energy'],['eq','user_id','owner-a'],['gte','day','2026-12-01'],['lt','day','2027-01-01'],['order','day',{ascending:false}],['limit',32]]);
 const count=calls.length;await assert.rejects(()=>api.loadCheckInHistory('','2026-12'),/Sign in/);await assert.rejects(()=>api.loadCheckInHistory('owner-a','2027-01'),/Future/);assert.equal(calls.length,count);
 q.then=resolve=>resolve({data:null,error:{message:'offline'}});await assert.rejects(()=>api.loadCheckInHistory('owner-a','2026-12'),/offline/);
});
const nodes=node=>Array.isArray(node)?node.flatMap(nodes):node&&typeof node==='object'?[node,...nodes(node.props?.children)]:[];
const text=node=>typeof node==='string'?node:Array.isArray(node)?node.map(text).join(''):node?.props?text(node.props.children):'';
const press=(tree,name)=>{const n=nodes(tree).find(n=>n.props.accessibilityLabel===name||n.props.title===name);assert(n,name);n.props.onPress();};
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function harness(initial={}){
 const cells=[],effects=[];let cursor=0,effectCursor=0,pending=[];const element=(type,props,...children)=>({type,props:{...props,children}});
 const react={__esModule:true,default:{createElement:element},useState(value){const i=cursor++;if(!(i in cells))cells[i]=typeof value==='function'?value():value;return[cells[i],next=>{cells[i]=typeof next==='function'?next(cells[i]):next;}];},useEffect(callback,deps){const i=effectCursor++,old=effects[i];if(!old||deps.some((x,n)=>!Object.is(x,old.deps[n])))pending.push(()=>{old?.cleanup?.();effects[i]={deps,cleanup:callback()};});}};
 const {CheckInHistory}=evaluate('../src/components/CheckInHistory.tsx',{react,'react-native':{ActivityIndicator:'Spinner',ScrollView:'ScrollView',Text:'Text',View:'View'},'react-native-svg':{__esModule:true,default:'Svg',Path:'Path'},'../lib/i18n':{useI18n:()=>({t:en=>en,locale:'en-CA'})},'../lib/check-in-history':history,'../lib/today-deck':{ENERGY_OPTIONS:[1,2,3,4,5].map(value=>({value,label:[`Energy ${value}`,'']}))},'../theme':{typography:{display:'Georgia'},useAppTheme:()=>({colors:{},styles:{}})},'./MotionPressable':{MotionPressable:'Pressable'},'./navigation/NavigationSymbol':{NavigationSymbol:'Symbol'},'./ui':{Button:'Button'}});
 let props={ownerKey:'a',onClose(){},...initial};return{render(next={}){props={...props,...next};cursor=0;effectCursor=0;const tree=CheckInHistory(props);const run=pending;pending=[];run.forEach(f=>f());return tree;},unmount(){effects.forEach(e=>e.cleanup?.());}};
}
test('month and account changes reject stale history responses; errors retry without fabricating empty records',async()=>{
 const requests=[];const loader=month=>new Promise((resolve,reject)=>requests.push({month,resolve,reject}));const app=harness({loadMonth:loader});
 assert.match(text(app.render()),/Loading check-ins/);assert.equal(requests[0].month,'2026-12');
 press(app.render(),'Previous check-in month');app.render();assert.equal(requests[1].month,'2026-11');
 requests[0].resolve([{day:'2026-12-01',energy:5}]);await tick();assert(!text(app.render()).includes('Energy 5'));
 requests[1].reject(new Error('offline'));await tick();assert.match(text(app.render()),/could not load/);assert(!text(app.render()).includes('No check-ins'));
 press(app.render(),'Retry history');app.render();requests[2].resolve([{day:'2026-11-29',energy:4}]);await tick();assert.match(text(app.render()),/Energy 4/);
 app.render({ownerKey:'b'});assert(!text(app.render()).includes('Energy 4'));requests[3].resolve([]);await tick();assert.match(text(app.render()),/No check-ins/);
 app.unmount();
});
test('sample history stays local, exposes saved values and leaves previous months honestly empty',()=>{
 const app=harness({preview:true,records:[{day:'2026-12-02',energy:3}]});let tree=app.render();assert.match(text(tree),/Sample records/);assert.match(text(tree),/Energy 3/);
 assert(nodes(tree).find(n=>n.props.accessibilityLabel==='Next check-in month').props.disabled);
 press(tree,'Previous check-in month');tree=app.render();assert.match(text(tree),/No check-ins/);assert(!text(tree).includes('Energy 3'));
});

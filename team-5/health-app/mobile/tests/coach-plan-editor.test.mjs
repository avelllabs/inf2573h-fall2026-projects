import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import ts from 'typescript';
import { readMobile, moduleUrl, mobileModule, catalog } from './helpers/workout-modules.mjs';
const workout=await import(mobileModule('src/lib/workout-editor.ts'));
const editor=await import(moduleUrl(readMobile('src/features/coach/plan-editor-draft.ts').replace("from '../../lib/workout-editor'",`from '${mobileModule('src/lib/workout-editor.ts')}'`)));
const planId='11111111-1111-4111-8111-111111111111';
const proposalId='22222222-2222-4222-8222-222222222222';
const fixture=()=>({id:proposalId,user_id:'owner',turn_id:'turn',status:'pending',summary:'Review',scope:'Today',rationale:'Synthetic',results:null,created_at:'2026-12-02T12:00:00Z',decided_at:null,
 changes:[{plan_id:planId,expected_version:0,before:null,title:'Synthetic curls',kind:'workout',instructions:'Synthetic instructions.',structured_payload:{schema_version:1,period:'2026-12-02',time_commitment:'20 min',expectations:'Review first',items:[{label:'Dumbbell curl',day:'2026-12-02',details:'Comfortable pace.',minutes:null,exercise:{exercise_id:'dumbbell_biceps_curl',catalog_version:'2026-10-09.1',sets:3,reps:8,rest_seconds:60,load_kg:4,side:'both',load:{basis:'per_dumbbell',source:'coach_estimate',equipmentId:'dumbbells',equipmentInstance:null,historySessionId:null,guidance:'Starting suggestion.'}}}]}}]});
const flat=node=>Array.isArray(node)?node.flatMap(flat):node&&typeof node==='object'?[node,...flat(node.props?.children)]:[];
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function deferred(){let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};}

test('editing a planned weight preserves basis and equipment but clears historical/estimated provenance',()=>{
 const p=fixture(),draft=editor.proposalDraft(p),item=draft[0].workout.items[0];
 const changed=editor.patchDraftItem(item,{load_kg:'6'});
 assert.equal(changed.exercise.load.basis,'per_dumbbell');assert.equal(changed.exercise.load.source,'user');assert.equal(changed.exercise.load.historySessionId,null);
 const result=editor.finishDraft([{...draft[0],workout:{...draft[0].workout,items:[changed]}}],'en');
 assert.equal(result[0].structured_payload.items[0].exercise.load_kg,6);
 assert.match(result[0].instructions,/6 kg per dumbbell/);assert.equal(p.changes[0].structured_payload.items[0].exercise.load_kg,4);
 const cleared=editor.patchDraftItem(changed,{load_kg:''});assert.equal(cleared.exercise.load.source,'clarification');
 assert.equal(editor.finishDraft([{...draft[0],workout:{...draft[0].workout,items:[cleared]}}],'en')[0].structured_payload.items[0].exercise.load_kg,null);
});
test('opening an editor does not rewrite original data and invalid values cannot be serialized',()=>{
 const p=fixture(),draft=editor.proposalDraft(p);assert.deepEqual(editor.finishDraft(draft,'en'),editor.editableChanges(p.changes));
 assert.equal(editor.draftChanged(draft,editor.proposalDraft(p)),false);
 draft[0].workout.items[0].sets='0';assert.throws(()=>editor.finishDraft(draft,'en'));
});

/** Actual editor state and events; only platform widgets and remote boundaries are replaced. */
function harness({reducedMotion=true}={}){
 const cells=[],effects=[];let cursor=0,dirty=false;const calls={ask:[],save:[],reply:[],saved:[],closed:[]};const ask=deferred(),save=deferred();
 const animations=[];
 const react={__esModule:true,default:{createElement:(type,props,...children)=>({type,props:{...props,children}}),Fragment:'Fragment'},
  useState(initial){const i=cursor++;if(!(i in cells))cells[i]=typeof initial==='function'?initial():initial;return[cells[i],next=>{cells[i]=typeof next==='function'?next(cells[i]):next;dirty=true;}];},
  useRef(value){const i=cursor++;return cells[i]??(cells[i]={current:value});},
  useEffect(callback){const i=cursor++;if(!(i in cells)){cells[i]={};effects.push(()=>{cells[i].cleanup=callback();});}},
 };
 const native=Object.fromEntries(['ActivityIndicator','KeyboardAvoidingView','Modal','ScrollView','Text','TextInput','View'].map(name=>[name,name]));
 const deps={react,'react-native-reanimated':{__esModule:true,default:{View:'AnimatedView'},cancelAnimation(){},Easing:{out:x=>x,inOut:x=>x,cubic:'cubic'},useAnimatedStyle:f=>f(),useSharedValue:value=>react.useRef({value,set(next){this.value=next;}}).current,withTiming:(value,_config,callback)=>{if(callback)animations.push(callback);return value;}},'react-native-worklets':{scheduleOnRN:fn=>fn()},'react-native':{...native,Platform:{OS:'web'},StyleSheet:{create:x=>x,absoluteFill:{}},useWindowDimensions:()=>({height:844,width:390})},'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:0,bottom:0})},'expo-crypto':{randomUUID:()=> 'request-id'},
  '../../../../shared/exercises':{exerciseCatalog:catalog,findExercise:()=>({trainingMode:'strength',equipmentIds:['dumbbells']})},
  '../../components/ui':{Button:'Button',Field:'Field',Message:'Message',errorText:e=>e.message},'../../components/MotionPressable':{MotionPressable:'MotionPressable'},'../../components/LiquidGlassSurface':{LiquidGlassSurface:'LiquidGlassSurface'},'../../components/ExerciseCatalog':{ExerciseCatalog:'ExerciseCatalog'},'../../components/ExerciseThumbnail':{ExerciseThumbnail:'ExerciseThumbnail'},'../../components/WorkoutLoadField':{WorkoutLoadField:'WorkoutLoadField'},'../../components/WorkoutLoadSetup':{WorkoutLoadSetup:'WorkoutLoadSetup'},'../../components/PlanOverview':{PlanOverview:'PlanOverview'},
  '../../lib/i18n':{useI18n:()=>({t:en=>en,language:'en'})},'../../lib/apple-design':{useAppleDesign:()=>({reducedMotion,reducedTransparency:false,highContrast:false})},'../../lib/session':{useSession:()=>({session:{user:{id:'owner'}}})},'../../lib/journal-data':{localDate:()=> '2026-12-02'},'../../lib/workout-editor':workout,'../../lib/workout-load-presentation':{loadBasisLabel:()=> 'per dumbbell'},'../../theme':{typography:{display:'Georgia'},useAppTheme:()=>({colors:{},styles:{}}),useThemeStyles:f=>f({},44)},'./plan-editor-draft':editor};
 const module={exports:{}};vm.runInNewContext(ts.transpileModule(readMobile('src/features/coach/CoachPlanEditor.tsx'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText,{module,exports:module.exports,AbortController,require:name=>{assert(name in deps,name);return deps[name];}});
 const props={proposal:fixture(),onClose:value=>calls.closed.push(value),onAsk:(...args)=>{calls.ask.push(args);return ask.promise;},onReply:value=>calls.reply.push(value),onSave:(...args)=>{calls.save.push(args);return save.promise;},onSaved:value=>calls.saved.push(value)};
 function render(){let tree,count=0;do{assert(count++<10);cursor=0;dirty=false;tree=module.exports.default(props);while(effects.length)effects.shift()();}while(dirty);return tree;}
 return{calls,ask,save,render,completeAnimations:()=>{while(animations.length)animations.shift()(true);},field:label=>flat(render()).find(n=>n.type==='Field'&&n.props.label===label)?.props,
  input:label=>flat(render()).find(n=>n.type==='TextInput'&&n.props.accessibilityLabel===label)?.props,
  press:label=>{const n=flat(render()).find(n=>n.props.onPress&&(n.props.title===label||n.props.accessibilityLabel===label));assert(n,label);assert(!n.props.disabled,label+' disabled');n.props.onPress();},
  unmount:()=>{for(const value of cells)value?.cleanup?.();}};
}
test('card geometry uses a real visible origin and bounded fallback when that origin is unavailable',()=>{
 const frame={x:20,y:100,width:350,height:600},viewport={width:390,height:844};
 assert.deepEqual(editor.editorMotionGeometry({x:20,y:150,width:350,height:180},frame,viewport),{x:0,y:-160,scaleX:1,scaleY:.3});
 const fallback=editor.editorMotionGeometry({x:0,y:-800,width:350,height:180},frame,viewport);
 assert.deepEqual(fallback,{x:0,y:32,scaleX:.92,scaleY:.92});
});

test('saved return motion starts only after confirmation and calls onSaved only when that transition finishes',async()=>{
 const app=harness({reducedMotion:false});app.render();app.press('Confirm & save');app.completeAnimations();assert.equal(app.calls.saved.length,0);
 const saved={...fixture(),status:'accepted'};app.save.resolve(saved);await tick();
 assert.equal(app.calls.saved.length,0);assert(flat(app.render()).some(n=>n.props.testID==='coach-centered-plan-editor'));
 app.completeAnimations();assert.equal(app.calls.saved.length,1);assert.equal(app.calls.saved[0],saved);
});

test('undo cannot move a new draft onto an existing saved plan identity',async()=>{
 const app=harness();app.input('Ask AI to adjust this draft').onChangeText('Adjust it');app.press('Send plan adjustment');
 const revised=fixture();revised.changes[0]={...revised.changes[0],plan_id:'44444444-4444-4444-8444-444444444444',expected_version:2,before:{id:'44444444-4444-4444-8444-444444444444'}};
 app.ask.resolve({turn:{assistant_message:'Changed'},proposal:revised});await tick();
 assert.equal(flat(app.render()).find(n=>n.props.title==='Undo').props.disabled,true);
});

test('AI receives current manual edits; cancelled or unmounted responses never replace them',async()=>{
 for(const unmount of [false,true]){
  const app=harness();app.field('Sets').onChangeText('5');app.input('Ask AI to adjust this draft').onChangeText('Add a movement');app.press('Send plan adjustment');
  assert.equal(app.calls.ask.length,1);assert.equal(app.calls.ask[0][1][0].structured_payload.items[0].exercise.sets,5);
  assert(flat(app.render()).some(n=>n.props.testID==='coach-plan-updating'));
  if(unmount)app.unmount();else app.press('Cancel');
  assert.equal(app.calls.ask[0][4].aborted,true);
  const revised=fixture();revised.changes[0].structured_payload.items[0].exercise.sets=8;
  app.ask.resolve({turn:{assistant_message:'Changed'},proposal:revised});await tick();
  assert.equal(app.calls.reply.length,0);if(!unmount)assert.equal(app.field('Sets').value,'5');
 }
});
test('AI modifications remain unsaved and undo restores the manually edited version',async()=>{
 const app=harness();app.field('Sets').onChangeText('5');app.input('Ask AI to adjust this draft').onChangeText('Adjust it');app.press('Send plan adjustment');
 const revised=fixture();revised.id='33333333-3333-4333-8333-333333333333';revised.changes[0].plan_id='44444444-4444-4444-8444-444444444444';revised.changes[0].structured_payload.items[0].exercise.sets=8;
 app.ask.resolve({turn:{assistant_message:'Changed'},proposal:revised});await tick();assert.equal(app.field('Sets').value,'8');assert.equal(app.calls.saved.length,0);
 app.press('Undo');assert.equal(app.field('Sets').value,'5');app.press('Confirm & save');
 assert.equal(app.calls.save[0][1][0].plan_id,revised.changes[0].plan_id);assert.equal(app.calls.save[0][1][0].structured_payload.items[0].exercise.sets,5);
 assert.equal(app.calls.saved.length,0);app.save.resolve({...revised,status:'accepted'});await tick();assert.equal(app.calls.saved.length,1);
});
test('failed confirmation keeps the draft and dirty close offers explicit retention',async()=>{
 const app=harness();app.field('Reps').onChangeText('12');app.press('Confirm & save');app.save.reject(new Error('Synthetic offline save'));await tick();
 assert.equal(app.calls.saved.length,0);assert.equal(app.field('Reps').value,'12');
 assert(flat(app.render()).some(n=>n.type==='Message'&&n.props.error&&n.props.text==='Synthetic offline save'));
 app.press('Close plan editor');app.press('Keep draft & close');assert.equal(app.calls.closed.length,1);assert.equal(app.calls.closed[0].draft[0].workout.items[0].reps,'12');
});

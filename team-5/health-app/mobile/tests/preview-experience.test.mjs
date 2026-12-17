import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const cache=new Map();
function loadLocal(url) {
  if(cache.has(url.href))return cache.get(url.href);
  if(url.pathname.endsWith('.json'))return JSON.parse(fs.readFileSync(url,'utf8'));
  const module={exports:{}};cache.set(url.href,module.exports);
  const code=ts.transpileModule(fs.readFileSync(url,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
  vm.runInNewContext(code,{module,exports:module.exports,Date,require:name=>{assert(name.startsWith('.'),'sample helpers have no service dependencies');return loadLocal(new URL(/\.(ts|json)$/.test(name)?name:`${name}.ts`,url));}});
  return module.exports;
}
const local=relative=>loadLocal(new URL(relative,import.meta.url));
const dashboard=local('../src/lib/plan-dashboard.ts'),records=local('../src/lib/preview-records.ts');

function harness({plans=local('../src/lib/preview-plans.ts').previewPlans('2026-10-22')}={}) {
  const cells=[];let cursor=0,id=0,now=Date.parse('2026-10-22T12:00:00Z'),motionPaused=false,preference='system';
  class Clock extends Date {constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}}
  const element=(type,props,...children)=>({type,props:{...props,children}});
  const react={__esModule:true,default:{createElement:element},useState(value){const i=cursor++;if(!(i in cells))cells[i]=typeof value==='function'?value():value;return[cells[i],next=>{cells[i]=typeof next==='function'?next(cells[i]):next;}];},useRef(value){const i=cursor++;if(!(i in cells))cells[i]={current:value};return cells[i];},useMemo(fn,deps){const i=cursor++;if(!cells[i]||deps.some((dep,n)=>dep!==cells[i].deps[n]))cells[i]={deps,value:fn()};return cells[i].value;},useCallback:value=>value,useEffect(){}};
  const dependencies={
    react,'react-native':{Animated:{View:'AnimatedView',Value:class{}},Modal:'Modal',Platform:{OS:'web'},ScrollView:'ScrollView',StyleSheet:{create:value=>value},Text:'Text',View:'View'},
    'react-native-safe-area-context':{SafeAreaView:'SafeAreaView'},'expo-router':{useLocalSearchParams:()=>({})},'expo-crypto':{randomUUID:()=> `10000000-0000-4000-8000-${String(++id).padStart(12,'0')}`},
    '../theme':{useAppTheme:()=>({colors:{},styles:{},preference,setPreference:async value=>{preference=value;},motionPaused,setMotionPaused:value=>{motionPaused=value;}}),useThemeStyles:factory=>factory({},48)},'../lib/apple-design':{useAppleDesign:()=>({reducedMotion:true})},
    '../lib/preview-plans':{previewPlans:()=>plans},'../lib/onboarding-profile':{answersFromProfile:()=>({age:'',weight_kg:''}),presenterFromProfile:()=> 'none'},
    '../lib/plan-dashboard':dashboard,'../lib/journal-data':{...local('../src/lib/journal-data.ts'),localDate:()=> '2026-10-22'},
    '../lib/preview-records':records,'../lib/workout-day-state':local('../src/lib/workout-day-state.ts'),
    '../lib/exercise-favorites-context':{ExerciseFavoritesProvider:'ExerciseFavoritesProvider'},
    '../lib/workout-milestones':local('../src/lib/workout-milestones.ts'),
    '../components/WorkoutMilestones':{NextMilestoneCard:'NextMilestoneCard',BadgeCollection:'BadgeCollection'},
    '../../../shared/exercises':local('../../shared/exercises.ts'),'../../../shared/workout':local('../../shared/workout.ts'),'../lib/workout-engine':local('../src/lib/workout-engine.ts'),'../lib/workout-defaults':local('../src/lib/workout-defaults.ts'),
    '../components/ExerciseThumbnail':{ExerciseThumbnail:'ExerciseThumbnail',PresenterContext:{Provider:'PresenterProvider'}},
    '../components/ExerciseCatalog':{ExerciseReferenceDetails:'ExerciseReferenceDetails'},
    '../components/navigation/NavigationSymbol':{NavigationSymbol:'NavigationSymbol'},'../components/navigation/FormeDock':{FormeDock:'FormeDock'},
    '../components/ui':{Button:'Button',Card:'Card',Field:'Field'},'./Onboarding':{__esModule:true,default:'Onboarding'},
    './coach/CoachPlanEditor':{__esModule:true,default:'CoachPlanEditor'},
    './coach/ProposalCard':{__esModule:true,default:'ProposalCard'},
    '../components/CoachConversation':{CoachConversationHeader:'CoachConversationHeader',CoachWelcome:'CoachWelcome'},
    '../components/AccountCategories':{AccountCategories:'AccountCategories',accountCategories:[{id:'app',title:'App preferences'},{id:'help',title:'Help & legal'},{id:'privacy',title:'Privacy & account'}]},
    '../components/PrivacyNotice':{PrivacyNotice:'PrivacyNotice'},
  };
  for(const name of ['RemindersCenter','TodayHome','CheckInCard','MealsHome','TrainHome','PlanFoodImage','WorkoutSessionScreen','WorkoutPreparation','SubscriptionPlans','RoutineEditor','PlanOverview','MealRecipeDetails','CoachAvatar','CoachComposer','CoachMessage','MotionPressable','PreviewJournal','RecoverySupport','AmbientBackground'])dependencies[`../components/${name}`]={[name]:name};
  const module={exports:{}};
  const code=ts.transpileModule(fs.readFileSync(new URL('../src/features/PreviewExperience.tsx',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText;
  dependencies['../components/CheckInHistory']={CheckInHistory:'CheckInHistory'};
  dependencies['../components/JournalCard']={JournalCard:'JournalCard'};
  vm.runInNewContext(code,{module,exports:module.exports,Date:Clock,setTimeout,clearTimeout,require:name=>{assert(name in dependencies,`Unexpected dependency: ${name}`);return dependencies[name];}});
  // Execute the local preview body beneath its new isolation provider; mocked
  // shared screens stay boundaries, exactly as before the wrapper was added.
  const renderLocal=node=>Array.isArray(node)?node.map(renderLocal):node&&typeof node==='object'?(typeof node.type==='function'?renderLocal(node.type(node.props)):{...node,props:{...node.props,children:renderLocal(node.props.children)}}):node;
  const render=()=>{cursor=0;return renderLocal(module.exports.default());};render.advance=ms=>{now+=ms;};return render;
}
const nodes=node=>Array.isArray(node)?node.flatMap(nodes):node&&typeof node==='object'?[node,...nodes(node.props?.children),...nodes(node.props?.checkIn)]:[];
const one=(tree,type)=>{const found=nodes(tree).filter(node=>node.type===type);assert.equal(found.length,1,type);return found[0];};
const text=node=>typeof node==='string'?node:Array.isArray(node)?node.map(text).join(''):node?.type==='CoachMessage'?node.props.text:node?.props?text(node.props.children):'';
const button=(tree,title)=>{const result=nodes(tree).find(node=>node.type==='Button'&&node.props.title===title);assert(result,title);return result.props;};
const pressRow=(tree,title)=>{const result=nodes(tree).find(node=>node.type==='MotionPressable'&&text(node).startsWith(title));assert(result,title);return result.props;};
const editable=proposal=>JSON.parse(JSON.stringify(proposal.changes.map(({plan_id,title,instructions,structured_payload})=>({plan_id,title,instructions,structured_payload}))));
function openSampleEditor(render){
  one(render(),'CoachWelcome').props.onPlan();
  one(render(),'CoachComposer').props.onSend();
  one(render(),'ProposalCard').props.onModify();
  return render();
}

test('sample welcome waits for explicit Send and current plans change only after editor save',async()=>{
  const render=harness();let tree=render();const original=JSON.stringify(one(tree,'TodayHome').props.items);
  one(tree,'FormeDock').props.onSelect('index');tree=render();
  assert.equal(nodes(tree).filter(node=>node.type==='ProposalCard').length,0);
  assert.equal(nodes(tree).filter(node=>node.type==='CoachPlanEditor').length,0);
  one(tree,'CoachWelcome').props.onPlan();tree=render();
  assert.equal(one(tree,'CoachComposer').props.value,'Plan a workout using my goal and preferences.');
  assert.equal(one(tree,'CoachConversationHeader').props.entries.length,0);
  assert.equal(nodes(tree).filter(node=>node.type==='CoachMessage').length,0);
  assert.equal(nodes(tree).filter(node=>node.type==='ProposalCard').length,0,'prefilling does not create a draft receipt');
  one(tree,'FormeDock').props.onSelect('today');tree=render();assert.equal(JSON.stringify(one(tree,'TodayHome').props.items),original);
  one(tree,'FormeDock').props.onSelect('index');tree=render();one(tree,'CoachComposer').props.onSend();tree=render();
  const card=one(tree,'ProposalCard');assert.equal(card.props.proposal.status,'pending');
  assert.equal(one(tree,'CoachConversationHeader').props.entries.length,1);
  assert.equal(nodes(tree).filter(node=>node.type==='CoachPlanEditor').length,0,'sending shows one review card, not an open editor');
  one(tree,'FormeDock').props.onSelect('today');tree=render();assert.equal(JSON.stringify(one(tree,'TodayHome').props.items),original,'a received draft is not an active plan');
  one(tree,'FormeDock').props.onSelect('index');tree=render();one(tree,'ProposalCard').props.onModify();tree=render();
  const editor=one(tree,'CoachPlanEditor').props,changes=editable(editor.proposal);changes[0].title='Explicitly saved sample';
  const saved=await editor.onSave(editor.proposal,changes);editor.onSaved(saved);tree=render();
  assert.equal(one(tree,'ProposalCard').props.proposal.status,'accepted');
  one(tree,'FormeDock').props.onSelect('today');tree=render();
  const changed=one(tree,'TodayHome').props.items.filter(row=>row.plan.id===changes[0].plan_id);
  assert(changed.length>0);assert(changed.every(row=>row.plan.title==='Explicitly saved sample'&&row.plan.version===2));
});

test('shared sample editor preserves manual changes through canned updates and never sends arbitrary requests',async()=>{
  const render=harness();let tree=render();const original=JSON.stringify(one(tree,'TodayHome').props.items);
  one(tree,'FormeDock').props.onSelect('index');tree=openSampleEditor(render);
  const editor=one(tree,'CoachPlanEditor').props;assert.equal(editor.proposal.user_id,'preview');assert.equal(editor.proposal.changes[0].expected_version,1);
  const changes=editable(editor.proposal);changes[0].title='My manual sample';const move=changes[0].structured_payload.items[0];
  move.day='2026-10-23';move.exercise.sets=9;move.exercise.load_kg=10;
  move.exercise.load={basis:'per_dumbbell',source:'completed_history',equipmentId:'dumbbells',equipmentInstance:'Sample pair',historySessionId:'old-history',guidance:'Historical value'};
  const controller=new AbortController();const result=await editor.onAsk(editor.proposal,changes,'make lighter','sample-lighter',controller.signal);
  assert.equal(result.turn.user_id,'preview');assert.equal(result.proposal.changes[0].title,'My manual sample');
  const lighter=result.proposal.changes[0].structured_payload.items[0];assert.equal(lighter.exercise.load_kg,8);assert.equal(lighter.exercise.sets,9);assert.equal(lighter.day,'2026-10-23');
  assert.equal(lighter.exercise.load.basis,'per_dumbbell');assert.equal(lighter.exercise.load.equipmentInstance,'Sample pair');assert.equal(lighter.exercise.load.historySessionId,null);assert.equal(lighter.exercise.load.source,'user');
  assert.equal(move.exercise.load_kg,10,'the callback never mutates the editor draft');
  const latest=editable(result.proposal);latest[0].structured_payload.items[1].exercise.reps=7;
  const added=await editor.onAsk(result.proposal,latest,'add push-up','sample-add',controller.signal);
  assert.equal(added.proposal.changes[0].structured_payload.items.length,5);assert.equal(added.proposal.changes[0].structured_payload.items[1].exercise.reps,7);
  assert.equal(added.proposal.changes[0].structured_payload.items[4].exercise.exercise_id,'push_up');assert.equal(added.proposal.changes[0].structured_payload.items[4].day,'2026-10-23');
  const unchanged=JSON.stringify(latest);const unsupported=await editor.onAsk(result.proposal,latest,'invent an injury rehabilitation program','sample-unsupported',controller.signal);
  assert.equal(unsupported.proposal,null);assert.match(unsupported.turn.assistant_message,/no changes/);assert.equal(JSON.stringify(latest),unchanged);
  const cancelled=new AbortController();cancelled.abort();await assert.rejects(editor.onAsk(result.proposal,latest,'make lighter','cancelled',cancelled.signal),/cancelled/);
  editor.onClose();tree=render();one(tree,'FormeDock').props.onSelect('today');tree=render();assert.equal(JSON.stringify(one(tree,'TodayHome').props.items),original,'reviewing and asking do not save sample plans');
});

test('sample editor saves only its plan once, returns the same card as Saved and leaves actual records empty',async()=>{
  const render=harness();let tree=render();one(tree,'FormeDock').props.onSelect('index');tree=openSampleEditor(render);
  const editor=one(tree,'CoachPlanEditor').props,changes=editable(editor.proposal);changes[0].title='Saved manual title';changes[0].structured_payload.items[0].exercise.sets=2;
  const saved=await editor.onSave(editor.proposal,changes);assert.equal(saved.status,'accepted');assert.equal(saved.results[0].version,2);
  assert.equal(await editor.onSave(editor.proposal,changes),saved,'a duplicate callback returns its existing local receipt');
  editor.onSaved(saved);tree=render();assert.equal(nodes(tree).filter(node=>node.type==='CoachPlanEditor').length,0);assert.equal(one(tree,'ProposalCard').props.proposal.status,'accepted');
  one(tree,'FormeDock').props.onSelect('train');tree=render();const rows=one(tree,'TrainHome').props.items;
  const changed=rows.filter(row=>row.plan.id===changes[0].plan_id);assert.equal(changed.length,4);assert(changed.every(row=>row.date==='2026-10-22'&&row.plan.version===2&&row.plan.title==='Saved manual title'));assert.equal(changed[0].item.exercise.sets,2);
  assert(rows.filter(row=>row.plan.id!==changes[0].plan_id).every(row=>row.plan.version===1),'other dates and meals retain their versions');
  one(tree,'TrainHome').props.onHistory('2026-10-22');tree=render();assert.equal(one(tree,'PreviewJournal').props.workouts.length,0);assert.equal(one(tree,'PreviewJournal').props.meals.length,0);
});

test('saved sample cards open the earliest scheduled date, including a future rest day',async()=>{
  for(const restDay of [false,true]){
    const render=harness();let tree=render();one(tree,'FormeDock').props.onSelect('index');tree=openSampleEditor(render);
    const editor=one(tree,'CoachPlanEditor').props,changes=editable(editor.proposal);
    changes[0].structured_payload.items=restDay
      ?[{label:'Rest day',day:'2026-10-24',details:'Synthetic recovery day.',minutes:0,exercise:null}]
      :changes[0].structured_payload.items.map((item,index)=>({...item,day:index===1?'2026-10-23':'2026-10-25'}));
    const saved=await editor.onSave(editor.proposal,changes);editor.onSaved(saved);tree=render();
    one(tree,'ProposalCard').props.onOpenSavedPlan(saved.changes[0]);tree=render();
    const train=one(tree,'TrainHome').props,expected=restDay?'2026-10-24':'2026-10-23';
    assert.equal(train.date,expected);
    const rows=train.items.filter(row=>row.plan.id===changes[0].plan_id&&row.date===expected);
    assert.equal(rows.length,1,'the saved plan has an item on the date opened');
    assert.equal(rows[0].plan.version,2);
    if(restDay)assert.equal(rows[0].item.label,'Rest day');
  }
});

test('sample saved-plan opening validates dates and falls back to today when none are valid',()=>{
  const render=harness();let tree=render();one(tree,'FormeDock').props.onSelect('index');tree=openSampleEditor(render);
  one(tree,'CoachPlanEditor').props.onClose();tree=render();
  const card=one(tree,'ProposalCard').props,change=card.proposal.changes[0];
  const cases=[
    {days:['2026-02-30',' 2026-10-24 ','2026-10-23'],expected:'2026-10-23'},
    {days:['2026-02-30','not-a-date',''],expected:'2026-10-22'},
    {days:[],expected:'2026-10-22'},
    {days:null,expected:'2026-10-22'},
  ];
  for(const {days,expected} of cases){
    card.onOpenSavedPlan({...change,structured_payload:days?{...change.structured_payload,items:days.map(day=>({label:'Sample item',day}))}:null});
    tree=render();assert.equal(one(tree,'TrainHome').props.date,expected);
  }
});

test('sample editor keeps a retained draft and refuses to overwrite a newer preset version',async()=>{
  const render=harness();let tree=render();one(tree,'FormeDock').props.onSelect('index');tree=openSampleEditor(render);
  const original=one(tree,'CoachPlanEditor').props;const snapshot={proposal:original.proposal,draft:[],message:'my unsent draft'};
  original.onClose(snapshot);tree=render();button(tree,'Resume sample draft').onPress();tree=render();const resumed=one(tree,'CoachPlanEditor').props;assert.equal(resumed.retained,snapshot);
  resumed.onClose();tree=render();one(tree,'CoachComposer').props.onChangeText('I only have 5 minutes today.');tree=render();one(tree,'CoachComposer').props.onSend();tree=render();button(tree,'Update sample plan').onPress();render();
  await assert.rejects(original.onSave(original.proposal,editable(original.proposal)),/plan changed/);
  tree=render();one(tree,'FormeDock').props.onSelect('train');tree=render();const rows=one(tree,'TrainHome').props.items.filter(row=>row.plan.id===original.proposal.changes[0].plan_id);assert.equal(rows.length,1);assert.equal(rows[0].plan.version,2);assert.equal(rows[0].item.minutes,5);
});

test('preview appearance exposes time mode and the shared ambient pause preference',async()=>{
  const render=harness();let tree=render();one(tree,'FormeDock').props.onSelect('me');tree=render();one(tree,'AccountCategories').props.onOpen('app');tree=render();await button(tree,'Follow time').onPress();tree=render();button(tree,'Follow time · selected');
  const pause=nodes(tree).find(node=>node.props?.accessibilityLabel==='Pause ambient motion');assert.equal(pause.props.accessibilityRole,'switch');assert.equal(pause.props.accessibilityState.checked,false);pause.props.onPress();tree=render();assert.equal(nodes(tree).find(node=>node.props?.accessibilityLabel==='Pause ambient motion').props.accessibilityState.checked,true);
});

test('sample eaten records are explicit, dated, duplicate-safe and reflected in a stable intake prop',()=>{
  const render=harness();let tree=render();
  one(tree,'FormeDock').props.onSelect('meals');tree=render();
  let meals=one(tree,'MealsHome').props;assert.equal(meals.previewIntake.totals.entryCount,0);
  const stable=meals.previewIntake;assert.equal(one(render(),'MealsHome').props.previewIntake,stable);
  const row=meals.items.find(row=>row.date==='2026-10-22'&&row.plan.kind==='meal');
  meals.onMarkEaten(row);meals.onMarkEaten(row);tree=render();meals=one(tree,'MealsHome').props;
  assert.equal(meals.previewIntake.totals.entryCount,1);assert(meals.previewIntake.totals.known.kcal>0);
  const originalCalories=meals.previewIntake.totals.known.kcal;
  meals.onDate('2026-10-21');tree=render();assert.equal(one(tree,'MealsHome').props.previewIntake.totals.entryCount,0);
  one(tree,'FormeDock').props.onSelect('me');tree=render();one(tree,'JournalCard').props.onPress();tree=render();
  const journal=one(tree,'PreviewJournal').props;assert.equal(journal.meals.length,1);assert.equal(journal.meals[0].nutrients.kcal,originalCalories);
  assert.equal(journal.workouts.length,0,'marking food cannot manufacture a workout');
});

test('a completed sample workout retains actual sets in Journal and cannot start again',()=>{
  const render=harness();let tree=render();const today=one(tree,'TodayHome').props;
  const rows=today.items.filter(row=>row.date==='2026-10-22'&&row.plan.kind==='workout');today.onStart(rows);tree=render();
  one(tree,'WorkoutPreparation').props.onStart();tree=render();
  for(const exercise of one(tree,'WorkoutSessionScreen').props.session.exercises)one(tree,'WorkoutSessionScreen').props.onCompleteExercise(exercise.id);
  render.advance(2100);tree=render();one(tree,'WorkoutSessionScreen').props.onReview();tree=render();
  const live=one(tree,'WorkoutSessionScreen').props;assert.equal(live.session.status,'review');live.onSave();live.onSave();tree=render();
  assert.equal(nodes(tree).filter(node=>node.type==='WorkoutSessionScreen').length,0);
  assert(one(tree,'TodayHome').props.items.filter(row=>row.date==='2026-10-22'&&row.plan.kind==='workout').every(row=>row.progress.status==='done'));
  one(tree,'JournalCard').props.onPress();tree=render();let journal=one(tree,'PreviewJournal').props;
  assert.equal(journal.workouts.length,1,'same save callback is idempotent');assert.equal(journal.workouts[0].summary.completedWorkingSets,12);
  const saved=journal.workouts[0];assert.equal(saved.activity_id,saved.id,'the synthetic saved receipt follows the real identity contract');
  const rewards=local('../src/lib/workout-milestones.ts').selectWorkoutMilestones(journal.workouts,'preview',Date.parse(saved.created_at));
  assert.equal(rewards.squatReps,30);assert.equal(rewards.sessions,1);assert(rewards.badges.find(badge=>badge.id==='squat_30').earnedAt,'completed sample squats unlock through the production selector');
  assert.equal(local('../src/lib/workout-milestones.ts').selectWorkoutMilestones(journal.workouts,'another-account').sessions,0,'sample receipts never belong to an account');
  assert.equal(journal.workouts[0].exercises.length,4);assert(Object.isFrozen(journal.workouts[0].exercises[0].sets));
  button(tree,'Close').onPress();tree=render();one(tree,'TodayHome').props.onStart(rows);tree=render();
  journal=one(tree,'PreviewJournal').props;assert.equal(journal.date,'2026-10-22');assert.equal(nodes(tree).filter(node=>node.type==='RoutineEditor').length,0);
});

test('sample history records partial work, protects past workouts and clears with explicit reset',()=>{
  const plans=local('../src/lib/preview-plans.ts').previewPlans('2026-10-22');
  const prior=JSON.parse(JSON.stringify(plans.find(plan=>plan.kind==='workout')));prior.id='previous';prior.structured_payload.items.forEach(item=>item.day='2026-10-21');plans.push(prior);
  const render=harness({plans});let tree=render();let today=one(tree,'TodayHome').props;
  today.onStart(today.items.filter(row=>row.plan.id==='previous'));tree=render();assert.equal(one(tree,'PreviewJournal').props.date,'2026-10-21');
  assert.equal(nodes(tree).filter(node=>node.type==='RoutineEditor').length,0);button(tree,'Close').onPress();tree=render();today=one(tree,'TodayHome').props;
  today.onStart(today.items.filter(row=>row.plan.kind==='workout'&&row.date==='2026-10-22'));tree=render();one(tree,'WorkoutPreparation').props.onStart();tree=render();
  let session=one(tree,'WorkoutSessionScreen').props;const exercise=session.session.exercises[0];session.onToggleSet(exercise.id,exercise.sets[0].id);render.advance(1200);tree=render();one(tree,'WorkoutSessionScreen').props.onReview();tree=render();one(tree,'WorkoutSessionScreen').props.onSave();tree=render();
  const changed=one(tree,'TodayHome').props.items.filter(row=>row.plan.kind==='workout'&&row.date==='2026-10-22');assert.equal(changed[0].progress.status,'partial');assert(changed.slice(1).every(row=>!row.progress));
  one(tree,'JournalCard').props.onPress();tree=render();assert.equal(one(tree,'PreviewJournal').props.workouts[0].summary.completedSets,1);button(tree,'Close').onPress();tree=render();
  one(tree,'FormeDock').props.onSelect('me');tree=render();one(tree,'AccountCategories').props.onOpen('help');tree=render();button(tree,'Reset sample').onPress();tree=render();button(tree,'Confirm reset sample').onPress();tree=render();
  one(tree,'JournalCard').props.onPress();tree=render();const journal=one(tree,'PreviewJournal').props;assert.equal(journal.workouts.length,0);assert.equal(journal.meals.length,0);assert.equal(journal.energy,null);
});

test('low energy opens an editable rest draft and sample confirmation creates a rest day without a fake workout',()=>{
  const render=harness();let tree=render();one(tree,'CheckInCard').props.onCheckIn(2);tree=render();
  const recovery=one(tree,'RecoverySupport').props;assert.equal(recovery.energy,2);assert.equal(recovery.hasTraining,true);
  recovery.onAskCoach('I want a rest day today.');tree=render();assert.equal(one(tree,'CoachComposer').props.value,'I want a rest day today.');assert(!text(tree).includes('Sample reply:'));
  one(tree,'CoachComposer').props.onSend();tree=render();assert(text(tree).includes('canned replies'));button(tree,'Update sample plan').onPress();tree=render();
  one(tree,'FormeDock').props.onSelect('train');tree=render();const train=one(tree,'TrainHome').props;
  const today=train.items.filter(row=>row.plan.kind==='workout'&&row.date==='2026-10-22');assert.equal(today.length,1);assert.equal(today[0].item.label,'Rest day');assert.equal(today[0].item.minutes,0);
  train.onStart(today);tree=render();assert.equal(nodes(tree).filter(node=>node.type==='RoutineEditor').length,0);
  one(tree,'TrainHome').props.onHistory('2026-10-21');tree=render();assert.equal(one(tree,'PreviewJournal').props.workouts.length,0);
});

test('sample shorter-workout preset keeps its requested time distinct from rest and discloses its limits',()=>{
  const render=harness();let tree=render();one(tree,'FormeDock').props.onSelect('index');tree=render();
  one(tree,'CoachComposer').props.onChangeText('I have 5 minutes for my workout including rest. Keep meals unchanged.');tree=render();one(tree,'CoachComposer').props.onSend();tree=render();
  assert(text(tree).includes('5-minute version'));assert(text(tree).includes('does not personalize to injury'));button(tree,'Update sample plan').onPress();tree=render();one(tree,'FormeDock').props.onSelect('train');tree=render();
  const rows=one(tree,'TrainHome').props.items.filter(row=>row.date==='2026-10-22'&&row.plan.kind==='workout');assert.equal(rows.reduce((sum,row)=>sum+row.item.minutes,0),5);assert.notEqual(rows[0].item.label,'Rest day');
});

test('sample reminders explain that scheduling and delivery require the native signed-in app',()=>{
  const render=harness();let tree=render();one(tree,'RecoverySupport').props.onReminders();tree=render();
  assert.equal(one(tree,'RemindersCenter').props.preview,true);
  assert(!nodes(tree).some(node=>node.type==='Button'&&/Turn on reminders/.test(node.props.title)));
});

test('clean headers retain reminder settings and saved check-in history without account calls',()=>{
  const render=harness();let tree=render();
  assert.equal(one(tree,'TodayHome').props.onNotifications,undefined);
  one(tree,'CheckInCard').props.onHistory();tree=render();
  assert.equal(one(tree,'CheckInHistory').props.records.length,0);
  assert.equal(one(tree,'CheckInHistory').props.loadMonth,undefined);
  one(tree,'CheckInHistory').props.onClose();tree=render();
  assert.equal(one(tree,'CheckInCard').props.onCheckIn(4),true);tree=render();
  assert.equal(one(tree,'CheckInCard').props.checkedInToday,true);
  one(tree,'CheckInCard').props.onHistory();tree=render();
  assert.deepEqual(JSON.parse(JSON.stringify(one(tree,'CheckInHistory').props.records)),[{day:'2026-10-22',energy:4}]);
  one(tree,'CheckInHistory').props.onClose();tree=render();
  one(tree,'CheckInCard').props.onCheckIn(3);tree=render();one(tree,'CheckInCard').props.onHistory();tree=render();
  assert.deepEqual(JSON.parse(JSON.stringify(one(tree,'CheckInHistory').props.records)),[{day:'2026-10-22',energy:3}]);
  one(tree,'CheckInHistory').props.onClose();tree=render();
  one(tree,'FormeDock').props.onSelect('index');tree=render();
  assert.equal(one(tree,'CoachConversationHeader').props.onReminders,undefined);
  one(tree,'FormeDock').props.onSelect('me');tree=render();one(tree,'AccountCategories').props.onOpen('app');tree=render();pressRow(tree,'Reminders').onPress();tree=render();
  assert.equal(one(tree,'RemindersCenter').props.checkedIn,true);
  one(tree,'RemindersCenter').props.onTrain();tree=render();
  assert.equal(one(tree,'TrainHome').props.date,'2026-10-22');
  one(tree,'FormeDock').props.onSelect('today');tree=render();
  assert.equal(one(tree,'CheckInCard').props.todayEnergy,3);
});

test('preview uses the same energy control with an explicit in-memory confirmation and no service dependency',()=>{
  const render=harness();let tree=render();
  const card=one(tree,'CheckInCard');assert.equal(card.props.compact,true);assert.notEqual(card.props.hideAfterSuccess,true);assert.equal(card.props.checkedInToday,false);
  assert.equal(card.props.onCheckIn(4),true);tree=render();assert.equal(one(tree,'CheckInCard').props.todayEnergy,4);
  one(tree,'FormeDock').props.onSelect('meals');tree=render();
  const meals=one(tree,'MealsHome').props;assert.equal(meals.preview,true);assert.equal(meals.previewTarget.user_id,'preview');assert.match(meals.previewTarget.rationale,/Fictional/);
});

test('preview keeps the shared growing composer outside conversation scrolling and welcome actions only prefill',()=>{
  const render=harness();let tree=render();one(tree,'FormeDock').props.onSelect('index');tree=render();
  one(tree,'CoachWelcome').props.onPlan();tree=render();assert.equal(one(tree,'CoachComposer').props.value,'Plan a workout using my goal and preferences.');
  assert.equal(one(tree,'CoachConversationHeader').props.entries.length,0);assert.equal(nodes(tree).filter(node=>node.type==='ProposalCard').length,0);
  const composer=one(tree,'CoachComposer');
  for(const scroll of nodes(tree).filter(node=>node.type==='ScrollView'))assert(!nodes(scroll).includes(composer),'composer must stay above the dock independently of message scrolling');
  const long='A longer synthetic editable message. '.repeat(80);composer.props.onChangeText(long);tree=render();assert.equal(one(tree,'CoachComposer').props.value,long);
  one(tree,'CoachComposer').props.onSend();tree=render();assert.equal(one(tree,'CoachComposer').props.value,'');assert(text(tree).includes(long.trim()));
});

test('sample photo waits for a question and explicit Send without touching plans or services',()=>{
  const render=harness();let tree=render();const before=JSON.stringify(one(tree,'TodayHome').props.items);
  one(tree,'FormeDock').props.onSelect('index');tree=render();one(tree,'CoachWelcome').props.onPhoto();tree=render();
  assert.match(text(tree),/No camera, photo library or AI service/);button(tree,'Use sample photo').onPress();tree=render();
  assert.equal(one(tree,'CoachComposer').props.canSend,false);one(tree,'CoachComposer').props.onSend();tree=render();
  assert.equal(one(tree,'CoachConversationHeader').props.entries.length,0);
  one(tree,'CoachComposer').props.onChangeText('What is in this sample?');tree=render();
  assert.equal(one(tree,'CoachComposer').props.sendAccessibilityLabel,'Send sample photo and question');
  one(tree,'CoachComposer').props.onSend();tree=render();assert.match(text(tree),/Sample photo reply:/);
  assert.equal(one(tree,'CoachComposer').props.value,'');assert.equal(nodes(tree).filter(node=>node.type==='ProposalCard').length,0);
  one(tree,'FormeDock').props.onSelect('today');tree=render();assert.equal(JSON.stringify(one(tree,'TodayHome').props.items),before);
});

test('sample menu uses exact sourced library recipes so its nutrition and meal images share identity',()=>{
  const cache=new Map();
  function load(url) {
    if(cache.has(url.href))return cache.get(url.href);
    if(url.pathname.endsWith('.json'))return JSON.parse(fs.readFileSync(url,'utf8'));
    const module={exports:{}};cache.set(url.href,module.exports);
    const code=ts.transpileModule(fs.readFileSync(url,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
    vm.runInNewContext(code,{module,exports:module.exports,Date,require:name=>{assert(name.startsWith('.'),'sample data has no service dependencies');return load(new URL(/\.(ts|json)$/.test(name)?name:`${name}.ts`,url));}});
    return module.exports;
  }
  const {previewPlans}=load(new URL('../src/lib/preview-plans.ts',import.meta.url));
  const {getMealTemplate,mealTemplateFacts}=load(new URL('../../shared/meal-catalog.ts',import.meta.url));
  const meals=previewPlans('2026-10-22').find(plan=>plan.kind==='meal').structured_payload.items;
  assert.equal(meals.length,21);
  assert.deepEqual([...new Set(meals.map(item=>getMealTemplate(item.recipe).id))],['yogurt-berries','lemon-chicken-bowl','salmon-greens']);
  for(const item of meals){
    assert.equal(item.label,getMealTemplate(item.recipe).name);
    const facts=mealTemplateFacts(item.recipe);assert.equal(facts.source.kind,'recipe_estimate');
    for(const key of ['kcal','proteinG','carbsG','fatG'])assert.equal(typeof facts.nutrients[key],'number');
  }
});

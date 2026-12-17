import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import {mealCatalogApi} from './helpers/meal-catalog.mjs';

function compile(path,dependencies){
 const code=ts.transpileModule(readFileSync(new URL(path,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText;
 const exports={};new Function('exports','require',code)(exports,name=>{assert(name in dependencies,`Unexpected dependency: ${name}`);return dependencies[name];});return exports;
}
const flatten=node=>Array.isArray(node)?node.flatMap(flatten):node&&typeof node==='object'?[node,...flatten(node.props?.children)]:[];
const text=node=>Array.isArray(node)?node.map(text).join(' '):node&&typeof node==='object'?text(node.props?.children):node==null||typeof node==='boolean'?'':String(node);
const calendar=compile('../src/lib/journal-data.ts',{});
const workoutDays=compile('../src/lib/workout-day-state.ts',{'./journal-data':calendar,'./daily-rhythm':compile('../src/lib/daily-rhythm.ts',{})});
const overviewDays=compile('../src/lib/plan-overview-days.ts',{'./journal-data':calendar,'./workout-day-state':workoutDays});
const nutrition=compile('../../shared/nutrition.ts',{});
const structure={schema_version:1,period:'Oct 21–22',time_commitment:'20 min each day',expectations:'Comfortable effort.',items:[{label:'Walk',day:'2026-10-21',details:'Start gently.',minutes:20},{label:'Stretch',day:'2026-10-22',details:'Stay in a comfortable range.',minutes:10}]};
function harness(){
 const cells=[];let cursor=0;const routes=[];let accepts=0,rejects=0,modifies=0;
 const react={__esModule:true,useRef:value=>{const i=cursor++;if(!(i in cells))cells[i]={current:value};return cells[i];},default:{createElement:(type,props,...children)=>({type,props:{...props,children}})},useState:initial=>{const i=cursor++;if(!(i in cells))cells[i]=initial;return[cells[i],value=>{cells[i]=value;}];}};
 const native={StyleSheet:{create:value=>value},Text:'Text',View:'View',ScrollView:'ScrollView'};
 const theme={typography:{display:'Georgia'},useAppTheme:()=>({colors:{},styles:{}}),useThemeStyles:factory=>factory({},48)};
 const i18n={useI18n:()=>({t:en=>en,locale:'en-CA',language:'en'})};
 const overview=compile('../src/components/PlanOverview.tsx',{
  react,'react-native':native,'../lib/i18n':i18n,'../theme':theme,'../lib/journal-data':calendar,
  '../../../shared/meal-catalog':mealCatalogApi,'../../../shared/nutrition':nutrition,'./NutritionFactsTable':{nutrientAmount:value=>value??'—'},
  '../lib/plan-overview-days':overviewDays,'./ExerciseThumbnail':{ExerciseThumbnail:'ExerciseThumbnail'},'./PlanFoodImage':{PlanFoodImage:'PlanFoodImage'},
  '../lib/meal-slots':compile('../src/lib/meal-slots.ts',{}),
  '../lib/workout-editor':{parseWorkoutInstructions:()=>null,prescriptionSummary:()=>''},'../lib/meal-editor':{parseMealInstructions:()=>null},
  './MealRecipeDetails':{MealRecipeDetails:'MealRecipeDetails'},'./PlanExerciseDetails':{PlanExerciseDetails:'PlanExerciseDetails'},'./MotionPressable':{MotionPressable:'Pressable'},'./navigation/NavigationSymbol':{NavigationSymbol:'NavigationSymbol'},
 });
 const card=compile('../src/features/coach/ProposalCard.tsx',{
  react,'react-native':native,'../../lib/i18n':i18n,'../../theme':theme,'../../lib/journal-data':calendar,
  '../../components/ExerciseThumbnail':{ExerciseThumbnail:'ExerciseThumbnail'},
  'expo-router':{router:{navigate:route=>routes.push(route)}},'../../components/ui':{Button:'Button',Card:'Card'},'../../components/PlanOverview':{PlanOverview:'PlanOverview'},'../../components/MotionPressable':{MotionPressable:'Pressable'},'../../components/navigation/NavigationSymbol':{NavigationSymbol:'NavigationSymbol'},
 }).default;
 return {routes,renderProposal(proposal,busy=false){cursor=0;const tree=card({proposal,busy,onAccept:()=>accepts++,onReject:()=>rejects++,onModify:()=>modifies++});return flatten(tree).flatMap(node=>typeof node.type==='function'?flatten(node.type(node.props)):node);},renderOverview(plan){cursor=0;return overview.PlanOverview({plan,initialDate:'2026-10-21'});},get decisions(){return{accepts,rejects,modifies};}};
}
const proposal=(status='pending',kind='workout')=>({id:'proposal-a',turn_id:'turn-a',status,summary:'A manageable two-day plan',rationale:'Fits the time you shared.',scope:'One plan',results:status==='accepted'?[{plan_id:'plan-a',version:2}]:null,changes:[{plan_id:'plan-a',kind,title:'Gentle week',instructions:'Respect your comfort.',structured_payload:structure,before:null}]});

test('structured AI content renders dated actionable cards rather than a prose-only placeholder',()=>{
 const app=harness();let tree=app.renderOverview(proposal().changes[0]);
 assert.match(text(tree),/Gentle week/);assert.match(text(tree),/Oct 21/);assert.match(text(tree),/Oct 22/);assert.match(text(tree),/Walk/);assert.doesNotMatch(text(tree),/Stretch/);assert.match(text(tree),/20\s+min/);
 const expand=flatten(tree).find(node=>node.props?.accessibilityLabel==='Show full plan details');assert(expand);expand.props.onPress();
 tree=app.renderOverview(proposal().changes[0]);assert.match(text(tree),/Start gently/);assert.doesNotMatch(text(tree),/Stay in a comfortable range/);
 flatten(tree).find(node=>node.props?.accessibilityRole==='tab'&&node.props.accessibilityLabel.includes('Oct 22')).props.onPress();
 tree=app.renderOverview(proposal().changes[0]);assert.match(text(tree),/Stretch/);assert.match(text(tree),/Stay in a comfortable range/);assert.doesNotMatch(text(tree),/Start gently/);
});

test('collapsed workout overview exposes full numeric starting guidance without a line limit',()=>{
 const guidance=`Assumed dumbbell availability. ${'Adjust to an available comfortable weight. '.repeat(12)}Confirm the actual setup before lifting.`;
 for(const load_kg of [0,4]){
  const load={basis:'per_dumbbell',source:'coach_estimate',equipmentId:'dumbbells',equipmentInstance:null,historySessionId:null,guidance};
  const item={label:'Dumbbell curl',day:'2026-10-21',details:'Separate movement instructions.',minutes:5,exercise:{exercise_id:'dumbbell_biceps_curl',catalog_version:'test',sets:2,reps:8,rest_seconds:45,load_kg,side:'both',load}};
  const plan={kind:'workout',title:'Starting workout',instructions:'',structured_payload:{...structure,items:[item]}};
  const app=harness();const tree=app.renderOverview(plan);
  const visible=flatten(tree).filter(node=>node.type==='Text'&&text(node)===guidance);
  assert.equal(visible.length,1,`${load_kg} kg guidance must be visible before expanding details`);
  assert.equal(visible[0].props.numberOfLines,undefined);
  assert.doesNotMatch(text(tree),/Separate movement instructions/);
  item.exercise.load={...load,source:'user'};
  assert(!flatten(app.renderOverview(plan)).some(node=>node.type==='Text'&&text(node)===guidance),'confirmed loads do not acquire a starting-suggestion explanation');
 }
});

test('dated workout gaps become selectable Rest days without fabricating meals or recurring dates',()=>{
 const structure={schema_version:1,items:[{label:'A',day:'2026-10-21'},{label:'B',day:'2026-10-23'}]};
 const days=overviewDays.overviewDays(structure,'workout');assert.deepEqual(days.map(d=>d.day),['2026-10-21','2026-10-22','2026-10-23']);assert.equal(days[1].rows.length,0);assert.equal(days[2].rows[0].index,1);
 assert.equal(overviewDays.overviewDays(structure,'meal').length,2);
 assert.equal(overviewDays.overviewDays({...structure,items:[{day:'Day 1'},{day:'Day 3'}]},'workout').length,2);
 const app=harness();let tree=app.renderOverview({kind:'workout',title:'Week',instructions:'',structured_payload:structure});flatten(tree).find(n=>n.props?.accessibilityLabel?.includes('Rest day')).props.onPress();tree=app.renderOverview({kind:'workout',title:'Week',instructions:'',structured_payload:structure});assert.match(text(tree),/No training scheduled/);
});

test('an explicit rest note remains a dated rest card and retains its guidance without becoming a zero-minute move',()=>{
 const rest={...structure,items:[{label:'Rest day',day:'2026-10-21',minutes:0,exercise:null,details:'Recover today. You can return when ready.'}]};
 const days=overviewDays.overviewDays(rest,'workout');assert.equal(days.length,1);assert.equal(days[0].rows.length,0);assert.equal(days[0].restNotes[0],rest.items[0].details);
 const app=harness();const plan={kind:'workout',title:'Recovery',instructions:'',structured_payload:rest};let tree=app.renderOverview(plan);
 assert.match(text(tree),/Rest day/);assert.doesNotMatch(text(tree),/0\s+min/);
 flatten(tree).find(node=>node.props?.accessibilityLabel==='Show full plan details').props.onPress();
 tree=app.renderOverview(plan);assert.match(text(tree),/Recover today/);
 assert.equal(overviewDays.overviewDays({...rest,items:[{...rest.items[0],label:'Unknown move'}]},'workout')[0].rows.length,1);
});
test('collapsed meal plan exposes portion-derived calories and all macros, preserving unknown legacy values',()=>{
 const recipe=mealCatalogApi.mealTemplateRecipe('chicken-rice-bowl','Lunch',1.5),facts=mealCatalogApi.mealTemplateFacts(recipe);
 const plan={kind:'meal',title:'Lunch plan',instructions:'',structured_payload:{...structure,items:[{label:'Chicken rice bowl',day:'2026-10-21',details:'',minutes:15,recipe}]}};
 const render=node=>Array.isArray(node)?node.map(render):node&&typeof node==='object'?(typeof node.type==='function'?render(node.type(node.props)):{...node,props:{...node.props,children:render(node.props.children)}}):node;
 const app=harness();const copy=text(render(app.renderOverview(plan)));
 assert(copy.includes(`${facts.nutrients.kcal} kcal`));for(const [label,key]of[['P','proteinG'],['C','carbsG'],['F','fatG']])assert(copy.includes(`${label} ${facts.nutrients[key]} g`));
 assert(copy.includes('1.5 servings'));assert(!copy.includes('Forme library:'));
 plan.structured_payload.items[0].recipe=null;assert(text(render(app.renderOverview(plan))).includes('Nutrition not available'));
});
test('draft review, modify and cancel never implicitly confirm a plan',()=>{
 const app=harness();let nodes=app.renderProposal(proposal());assert.deepEqual(app.decisions,{accepts:0,rejects:0,modifies:0});
 assert(!nodes.some(node=>node.props?.title==='Confirm and save plan'),'saving is reserved for explicit confirmation inside the editor');
 nodes.find(node=>node.props?.accessibilityLabel==='Review plan changes').props.onPress();nodes=app.renderProposal(proposal());
 assert(nodes.some(node=>node.type==='PlanOverview'));assert.deepEqual(app.decisions,{accepts:0,rejects:0,modifies:0});
 nodes.find(node=>node.props?.title==='Open & edit').props.onPress();nodes.find(node=>node.type==='Pressable'&&text(node)==='Cancel draft').props.onPress();
 assert.deepEqual(app.decisions,{accepts:0,rejects:1,modifies:1});
 nodes=app.renderProposal(proposal(),true);for(const node of nodes.filter(node=>node.type==='Button'))assert.equal(node.props.disabled,true);
 assert.equal(nodes.find(node=>node.type==='Pressable'&&text(node)==='Cancel draft').props.disabled,true);
});
test('saved workout and meal cards open the exact current plan in its owning tab, including undated legacy plans',()=>{
 for(const kind of ['workout','meal'])for(const dated of [true,false]){
  const app=harness();const value=proposal('accepted',kind);if(!dated)value.changes[0].structured_payload={...structure,items:structure.items.map(row=>({...row,day:'Day 1'}))};
  let nodes=app.renderProposal(value);assert(!nodes.some(node=>node.props?.title==='Confirm and save plan'));assert(!nodes.some(node=>node.type==='PlanOverview'),'saved cards start compact');
  nodes.find(node=>node.props?.accessibilityLabel==='Review plan changes').props.onPress();nodes=app.renderProposal(value);
  const overview=nodes.find(node=>node.type==='PlanOverview');assert.equal(overview.props.version,2);
  nodes.find(node=>node.props?.title===(kind==='meal'?'Open in Meals':'Open in Train')).props.onPress();
  assert.deepEqual(app.routes,[{pathname:kind==='meal'?'/meals':'/train',params:{plan_id:'plan-a',section:'week',...(dated?{date:'2026-10-21'}:{})}}]);
  assert.deepEqual(app.decisions,{accepts:0,rejects:0,modifies:0});
 }
});

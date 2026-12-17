import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function evaluate(path,dependencies={},globals={}){
 const module={exports:{}};
 const code=ts.transpileModule(fs.readFileSync(new URL(path,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText;
 vm.runInNewContext(code,{module,exports:module.exports,...globals,require:name=>{assert(name in dependencies,`Unexpected dependency ${name}`);return dependencies[name];}});
 return module.exports;
}
const drafts=evaluate('../src/lib/onboarding-draft.ts',{'react-native':{Platform:{OS:'web'}},'expo-secure-store':{}});
const options=evaluate('../src/lib/onboarding-options.ts');
const flow=evaluate('../src/lib/onboarding-profile.ts',{'./onboarding-draft':drafts,'./onboarding-options':options});
const privacy=evaluate('../../shared/health-privacy.ts');
const initial=evaluate('../src/lib/initial-onboarding.ts',{'../../../shared/health-privacy':privacy,'./onboarding-profile':flow});
const flatten=node=>Array.isArray(node)?node.flatMap(flatten):node&&typeof node==='object'?[node,...flatten(node.props?.children)]:[];
const text=node=>Array.isArray(node)?node.map(text).join(''):node&&typeof node==='object'?text(node.props?.children):typeof node==='string'?node:'';
const nodes=(tree,type)=>flatten(tree).filter(node=>node.type===type);
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const plain=value=>JSON.parse(JSON.stringify(value));

function harness({profile=null,guest=null,progress=null,signedIn=false,editing=false,demo,onCancel,failSave=false,reduceMotion=true}={}){
 const cells=[],effects=[],writes=[],routes=[],saves=[],clears=[],previewSaves=[];
 let cursor=0,owner=signedIn?'synthetic-user':null,shouldFail=failSave;
 const timers=new Map();let nextTimer=1;
 const createElement=(type,props,...children)=>type?.name==='OnboardingEntry'?type({...props,children}):({type,props:{...props,children:type==='QuestionCard'?[props.title,...children]:children}});
 const react={__esModule:true,default:{createElement},useState(initial){const i=cursor++;if(!(i in cells))cells[i]=typeof initial==='function'?initial():initial;return[cells[i],next=>{cells[i]=typeof next==='function'?next(cells[i]):next;}];},useRef(initial){const i=cursor++;if(!(i in cells))cells[i]={current:initial};return cells[i];},useCallback:fn=>fn,useEffect(effect,deps){const i=cursor++,previous=cells[i];if(!previous||!deps||deps.some((value,index)=>!Object.is(value,previous.deps?.[index])))effects.push(()=>{previous?.cleanup?.();cells[i]={deps,cleanup:effect()};});}};
 class Value{setValue(){}stopAnimation(){}interpolate(){return new Value();}}
 const animation=()=>({start:done=>done?.({finished:true})});
 const native={...Object.fromEntries(['ActivityIndicator','KeyboardAvoidingView','Pressable','ScrollView','Text','TextInput','View'].map(name=>[name,name])),Platform:{OS:'web'},StyleSheet:{create:value=>value,hairlineWidth:1},useWindowDimensions:()=>({height:844,width:390,fontScale:1}),Keyboard:{dismiss(){}},AppState:{addEventListener:()=>({remove(){}})},AccessibilityInfo:{isReduceMotionEnabled:async()=>reduceMotion,addEventListener:()=>({remove(){}})},BackHandler:{addEventListener:()=>({remove(){}})},Animated:{Value,View:'Animated.View',timing:animation},Easing:{out:value=>value,cubic:()=>{}}};
 const demoProps=demo?{initialProfile:demo.initialProfile,onSave:async patch=>previewSaves.push(plain(patch))}:undefined;
 const Component=evaluate('../src/features/Onboarding.tsx',{
  react,'react-native':native,'react-native-svg':{__esModule:true,default:'Svg',Path:'Path'},'expo-router':{useFocusEffect(){},router:Object.fromEntries(['push','replace','back'].map(name=>[name,route=>routes.push({name,route})]))},
  '../components/MotionPressable':{MotionPressable:'Choice'},'../components/LiquidGlassSurface':{LiquidGlassSurface:'Glass'},'../components/ExerciseThumbnail':{ExerciseThumbnail:'Thumbnail'},
  '../components/OnboardingQuestionCard':{OnboardingQuestionCard:'QuestionCard'},'../components/WheelPicker':{WheelPicker:'Wheel'},
  '../components/OnboardingVisual':{OnboardingVisual:'OnboardingVisual'},
  '../components/DeleteAccount':{DeleteAccount:'DeleteAccount'},
  '../components/PrivacyNotice':{PrivacyNotice:'PrivacyNotice'},'../../../shared/health-privacy':privacy,'../lib/initial-onboarding':initial,
  '../lib/session':{useSession:()=>({session:owner?{user:{id:owner}}:null})},'../lib/profile':{useProfile:()=>({profile,ready:true,save:async patch=>{if(shouldFail){shouldFail=false;throw Error('TEST network');}saves.push(plain(patch));}})},
  '../lib/onboarding-draft':{...drafts,readDraft:async()=>guest,writeDraft:async value=>writes.push({kind:'legacy',draft:plain(value)}),clearDraft:async()=>clears.push('guest'),readOnboardingProgress:async id=>id?null:progress,writeOnboardingProgress:async(value,id)=>writes.push({kind:'progress',owner:id??'guest',...plain(value)}),clearOnboardingProgress:async id=>clears.push(id??'guest-progress')},
  '../lib/onboarding-profile':flow,'../theme':{typography:{display:'Georgia'},useAppTheme:()=>({colors:{},scheme:'light'}),useThemeStyles:factory=>factory({},48)},
 },{setTimeout:fn=>{const id=nextTimer++;timers.set(id,fn);return id;},clearTimeout:id=>timers.delete(id)}).default;
 const render=()=>{cursor=0;const tree=Component({editing,onCancel,demo:demoProps});effects.splice(0).forEach(effect=>effect());return tree;};
 const choose=label=>{const node=nodes(render(),'Choice').find(item=>item.props.accessibilityLabel===label);assert(node,label);node.props.onPress();};
 const press=label=>{const node=flatten(render()).find(item=>item.props.accessibilityLabel===label&&item.props.onPress);assert(node,label);node.props.onPress();};
 const input=(label,value)=>{const node=nodes(render(),'TextInput').find(item=>item.props.accessibilityLabel===label);assert(node,label);node.props.onChangeText(value);};
 const wheel=label=>{const node=nodes(render(),'Wheel').find(item=>item.props.label===label);assert(node,label);return node.props;};
 const spin=(label,value)=>wheel(label).onChange(value);
 const advance=async()=>{const node=nodes(render(),'Choice').find(item=>['Get started','Continue','Back to review','Sign in & save','Save my preferences','Save preview preferences'].includes(item.props.accessibilityLabel));assert(node,'primary action');node.props.onPress();await tick();return render();};
 const question=()=>nodes(render(),'QuestionCard')[0]?.props.questionId;
 const goTo=async id=>{for(let i=0;i<35;i++){const previous=question();if(previous===id)return render();await advance();assert.notEqual(question(),previous,`Could not leave ${previous} while navigating to ${id}`);}assert.fail(`Did not reach ${id}`);};
 const edit=id=>{const item=initial.initialOnboardingSteps.find(step=>step.id===id);assert(item,id);press('Edit '+item.review);assert.equal(question(),id);};
 const swipe=async direction=>{const card=nodes(render(),'QuestionCard')[0];assert(card);card.props.onNavigate(direction);await tick();return render();};
 const agree=async()=>{choose('I’m 18 or older');choose('I accept the terms and have read the privacy notice');await advance();};
 const skip=async()=>{const node=nodes(render(),'Pressable').find(item=>text(item)==='Skip for now');assert(node);node.props.onPress();await tick();return render();};
 const flush=async()=>{render();for(const[id,fn]of [...timers]){timers.delete(id);fn();}await tick();render();};
 return{render,choose,press,input,wheel,spin,question,edit,advance,goTo,agree,skip,swipe,flush,writes,routes,saves,clears,previewSaves,load:async()=>{render();await tick();return render();},changeOwner:async(id,nextProfile)=>{owner=id;profile=nextProfile;render();await tick();return render();}};
}



test('welcome requires eligibility and terms without automatic health opt-in',async()=>{
 const app=harness({signedIn:true});await app.load();await app.advance();assert.match(text(app.render()),/Confirm.*18/);assert.equal(nodes(app.render(),'PrivacyNotice').length,1);
 await app.agree();assert.equal(app.question(),'goal');assert.equal(nodes(app.render(),'TextInput').length,0);app.press('Review answers');await app.advance();
 const saved=flow.answersFromProfile(app.saves[0]);for(const key of ['age','gender','height_cm','weight_kg','health_storage_consent','health_ai_consent'])assert.equal(saved[key],'',key);
});

test('guest follows twelve single-question cards, preserves multiple goals, and explicitly signs in to save',async()=>{
 const app=harness();await app.load();await app.agree();const seen=[];
 const next=async id=>{assert.equal(app.question(),id);assert.equal(nodes(app.render(),'TextInput').length,0,id+' has no default text field');seen.push(id);await app.advance();};
 app.choose('Build strength');app.choose('Improve fitness');await next('goal');app.choose('New to training');await next('experience');app.spin('Age in years',34);await next('age');app.choose('Man');await next('gender');
 app.spin('Height in centimetres',170);await next('height');app.spin('Weight in kilograms',65);await next('weight');app.choose('I’m not sure');await next('health');app.choose('Mon');app.choose('Wed');await next('week');app.choose('Keep my days flexible');await next('flexible_days');app.choose('20 min');await next('minutes');app.choose('Dumbbells');await next('equipment');app.choose('Home');await next('location');
 assert.deepEqual(seen,['goal','experience','age','gender','height','weight','health','week','flexible_days','minutes','equipment','location']);assert.equal(app.question(),'review');assert.equal(app.routes.length,0);assert.equal(app.saves.length,0);
 await app.advance();assert.deepEqual(app.routes,[{name:'push',route:'/sign-in'}]);const saved=flow.answersFromProfile(app.writes.findLast(item=>item.kind==='legacy').draft);
 assert.equal(saved.goal,'Build strength\nImprove fitness');assert.equal(saved.age,'34');assert.equal(saved.gender,'Man');assert.equal(saved.physical_state,'Not sure');assert.equal(saved.weekdays,'Mon\nWed');assert.equal(saved.flexible_days,'Yes');assert.equal(saved.minutes,'20');assert.equal(saved.equipment,'Dumbbells');assert.equal(saved.location,'Home');
});

test('wheel anchors and ordinary Continue never become age or measurement answers',async()=>{
 const app=harness({signedIn:true});await app.load();await app.agree();await app.goTo('age');
 assert.equal(app.wheel('Age in years').value,null);assert.equal(app.wheel('Age in years').initialValue,30);assert.equal(nodes(app.render(),'TextInput').length,0);await app.advance();
 for(const label of ['Woman','Man','Non-binary','Another identity','Prefer not to share'])assert.equal(nodes(app.render(),'Choice').find(node=>node.props.accessibilityLabel===label).props.accessibilityState.checked,false);
 await app.advance();assert.equal(app.wheel('Height in centimetres').value,null);assert.equal(app.wheel('Height in centimetres').initialValue,170);await app.advance();assert.equal(app.wheel('Weight in kilograms').value,null);assert.equal(app.wheel('Weight in kilograms').initialValue,70);assert.doesNotMatch(text(app.render()),/Calculated BMI/);
 app.press('Review answers');app.choose('Save optional body & health details');await app.advance();const saved=flow.answersFromProfile(app.saves[0]);for(const key of ['age','gender','height_cm','weight_kg'])assert.equal(saved[key],'',key);
});

test('gender is optional, independently editable, and requires health storage consent to persist',async()=>{
 for(const allowHealth of [false,true]){
  const app=harness({signedIn:true});await app.load();await app.agree();await app.goTo('gender');assert.equal(nodes(app.render(),'Wheel').length,0);assert.equal(nodes(app.render(),'TextInput').length,0);app.choose('Woman');app.press('Review answers');if(allowHealth)app.choose('Save optional body & health details');await app.advance();const saved=flow.answersFromProfile(app.saves[0]);assert.equal(saved.gender,allowHealth?'Woman':'');assert.equal(saved.age,'');
 }
 const skipped=harness({signedIn:true});await skipped.load();await skipped.agree();await skipped.goTo('gender');await skipped.skip();assert.equal(skipped.question(),'height');skipped.press('Review answers');await skipped.advance();assert.equal(flow.answersFromProfile(skipped.saves[0]).gender,'');
});

test('optional health choices are independent from terms and disabling storage clears AI choice',async()=>{
 const app=harness({signedIn:true});await app.load();app.press('Optional health permissions');app.choose('Save optional body & health details');app.choose('Let AI use my saved health context');app.choose('Save optional body & health details');assert(!text(app.render()).includes('Let AI use my saved health context'));
 await app.agree();app.press('Review answers');await app.advance();assert.equal(privacy.healthPrivacy(app.saves[0]).healthAI,false);
});

test('legacy guest health data stays local unless storage is explicitly enabled under current terms',async()=>{
 const legacy=flow.profileDraftFromAnswers({...flow.freshAnswers(),adult_confirmed:'Yes',consent:'Yes',terms_version:'2026-10-01',health_storage_consent:'Yes',health_ai_consent:'Yes',goal:'Build strength',weight_kg:'65',age:'36',legacy_considerations:'TEST guest health note',food_allergies:'TEST guest allergy',sleep_hours:'6'},drafts.emptyDraft);
 const app=harness({signedIn:true,guest:legacy});await app.load();assert.equal(app.question(),'welcome');app.press('Optional health permissions');assert.equal(nodes(app.render(),'Choice').find(node=>node.props.accessibilityLabel==='Save optional body & health details').props.accessibilityState.checked,false);assert(!text(app.render()).includes('Let AI use my saved health context'));
 app.choose('I accept the terms and have read the privacy notice');await app.advance();app.press('Review answers');await app.advance();const saved=flow.answersFromProfile(app.saves[0]);assert.equal(saved.goal,'Build strength');assert.equal(saved.terms_version,privacy.HEALTH_PRIVACY_VERSION);for(const key of ['age','weight_kg','legacy_considerations','food_allergies','sleep_hours','health_storage_consent','health_ai_consent'])assert.equal(saved[key],'',key);
 const opted=harness({signedIn:true,guest:legacy});await opted.load();opted.press('Optional health permissions');opted.choose('Save optional body & health details');opted.choose('I accept the terms and have read the privacy notice');await opted.advance();opted.press('Review answers');await opted.advance();const allowed=flow.answersFromProfile(opted.saves[0]);assert.equal(allowed.weight_kg,'65');assert.equal(allowed.food_allergies,'TEST guest allergy');assert.equal(privacy.healthPrivacy(opted.saves[0]).healthStorage,true);assert.equal(privacy.healthPrivacy(opted.saves[0]).healthAI,false);
});

test('signed-in onboarding offers account deletion before intake; guest and preview stay isolated',async()=>{
 const app=harness({signedIn:true});await app.load();assert.equal(nodes(app.render(),'DeleteAccount').length,0);app.press('Account options');assert.equal(nodes(app.render(),'DeleteAccount').length,1);assert.equal(app.saves.length,0);await app.changeOwner('synthetic-next-user',null);assert.equal(nodes(app.render(),'DeleteAccount').length,0);
 for(const state of [{},{signedIn:true,demo:{}}]){const isolated=harness(state);await isolated.load();assert.equal(nodes(isolated.render(),'DeleteAccount').length,0);}
});

test('preview exit and cancel never store or save preferences',async()=>{
 let closed=0;const app=harness({demo:{},onCancel:()=>closed++});await app.load();app.press('Close onboarding');await tick();await app.agree();app.press('Review answers');app.press('Cancel changes');await tick();assert.equal(closed,2);assert.deepEqual(app.saves,[]);assert.deepEqual(app.previewSaves,[]);assert.deepEqual(app.writes,[]);
});

test('review edits return directly and failed saves retain multiple goals for retry',async()=>{
 const app=harness({signedIn:true,failSave:true});await app.load();await app.agree();app.press('Review answers');app.edit('goal');app.choose('Build strength');app.choose('Improve fitness');await app.advance();assert.equal(app.question(),'review');await app.advance();assert.match(text(app.render()),/Your preferences could not be saved/);assert.equal(app.routes.length,0);await app.advance();assert.equal(app.saves.length,1);assert.equal(app.saves[0].goal,'Build strength\nImprove fitness');
});

test('editing and skipping preserves existing optional health, food and sleep details across the expanded route',async()=>{
 const baseline=flow.onboardingProfilePatch({...flow.freshAnswers(),adult_confirmed:'Yes',consent:'Yes',terms_version:privacy.HEALTH_PRIVACY_VERSION,age:'28',goal:'TEST goal',legacy_considerations:'TEST body note',diet:'TEST diet'},drafts.emptyDraft,'2026-10-20T12:00:00Z');let closed=0;
 const app=harness({signedIn:true,editing:true,profile:{...baseline,usual_bedtime:'23:47',sleep_target_hours:7.25},onCancel:()=>closed++});await app.load();for(let i=0;i<30&&app.question()!=='review';i++)await app.skip();assert.equal(app.question(),'review');await app.advance();assert.deepEqual(Object.keys(app.saves[0]),['onboarding_completed_at']);assert.equal(closed,1);
});

test('old hidden draft question restores to review; completed accounts do not import guest answers',async()=>{
 const draft=flow.profileDraftFromAnswers({...flow.freshAnswers(),adult_confirmed:'Yes',consent:'Yes',terms_version:privacy.HEALTH_PRIVACY_VERSION,likes:'TEST draft food'},drafts.emptyDraft);
 const app=harness({progress:{draft,base:drafts.emptyDraft,step:11,questionId:'likes'}});await app.load();assert.equal(app.question(),'review');const account=harness({signedIn:true,profile:{goal:'TEST account goal',onboarding_completed_at:'2026-10-20'},guest:draft});await account.load();await account.agree();account.press('Review answers');assert.match(text(account.render()),/TEST account goal/);assert.doesNotMatch(text(account.render()),/TEST draft food/);
});

test('preview and account switches never leak answers or write account data',async()=>{
 const preview=harness({signedIn:true,profile:{goal:'TEST PRIVATE'},demo:{}});await preview.load();await preview.agree();preview.press('Review answers');assert.doesNotMatch(text(preview.render()),/TEST PRIVATE/);await preview.advance();await preview.flush();assert.equal(preview.previewSaves.length,1);assert.equal(preview.saves.length,0);assert.equal(preview.writes.length,0);
 const app=harness({signedIn:true,profile:{goal:'TEST A'}});await app.load();await app.agree();app.press('Review answers');await app.changeOwner('synthetic-b',{goal:'TEST B'});await app.agree();app.press('Review answers');assert.match(text(app.render()),/TEST B/);assert.doesNotMatch(text(app.render()),/TEST A/);
});

test('swipe cannot bypass welcome, skip consent, or submit a review',async()=>{
 const app=harness({demo:{}});await app.load();await app.swipe(1);assert.equal(app.question(),'welcome');await app.agree();app.choose('Build strength');await app.swipe(1);assert.equal(app.question(),'experience');await app.swipe(1);assert.equal(app.question(),'age');await app.swipe(-1);assert.equal(app.question(),'experience');app.press('Review answers');await app.swipe(1);assert.equal(app.previewSaves.length,0);await app.advance();assert.equal(app.previewSaves.length,1);
});

test('rapid navigation cannot skip questions or save during an arriving review',async()=>{
 const app=harness({demo:{},reduceMotion:false});await app.load();await app.agree();await app.swipe(1);await app.advance();assert.equal(app.question(),'goal');await app.flush();app.press('Review answers');await app.advance();assert.equal(app.previewSaves.length,0);await app.flush();await app.advance();assert.equal(app.previewSaves.length,1);
});

test('separate measurement cards calculate BMI from a valid pair and save only after review consent',async()=>{
 const app=harness({signedIn:true});await app.load();await app.agree();await app.goTo('height');assert.equal(nodes(app.render(),'Wheel').length,1);assert.equal(app.wheel('Height in centimetres').value,null);app.spin('Height in centimetres',170);assert.doesNotMatch(text(app.render()),/Calculated BMI/);await app.advance();assert.equal(app.question(),'weight');assert.equal(nodes(app.render(),'Wheel').length,1);assert.equal(app.wheel('Weight in kilograms').value,null);app.spin('Weight in kilograms',65);assert.match(text(app.render()),/Calculated BMI.*22\.5/);
 app.press('How these details are used');assert.match(text(app.render()),/do not determine a lifting weight or create a dated Body journal record/);app.press('Review answers');assert.match(text(app.render()),/New changes not saved/);assert.doesNotMatch(text(app.render()),/170 cm|65 kg/);app.choose('Save optional body & health details');assert.match(text(app.render()),/170 cm.*65 kg/);assert.match(text(app.render()),/won’t be added to AI requests/);assert.equal(nodes(app.render(),'Choice').find(node=>node.props.accessibilityLabel==='Let AI use my saved health context').props.accessibilityState.checked,false);app.choose('Let AI use my saved health context');await app.advance();
 const saved=flow.answersFromProfile(app.saves[0]);assert.equal(saved.height_cm,'170');assert.equal(saved.weight_kg,'65');assert.equal(privacy.healthPrivacy(app.saves[0]).healthAI,true);assert(!Object.keys(app.saves[0]).includes('bmi'));assert.deepEqual(app.routes,[{name:'replace',route:'/today'}]);
});

test('imperial height requires two explicit wheel choices and unit changes preserve canonical values',async()=>{
 const app=harness({signedIn:true});await app.load();await app.agree();await app.goTo('height');app.choose('Imperial · ft, in and lb');assert.equal(app.wheel('Height, feet').value,null);assert.equal(app.wheel('Height, inches').value,null);app.spin('Height, feet',5);await app.advance();assert.equal(app.question(),'height');assert.match(text(app.render()),/Enter both feet and inches/);app.press('Review answers');assert.equal(app.question(),'height');
 app.spin('Height, inches',8);for(let i=0;i<3;i++){app.choose('Metric · cm and kg');assert.equal(app.wheel('Height in centimetres').value,172.72);app.choose('Imperial · ft, in and lb');}await app.advance();assert.equal(app.question(),'weight');assert.equal(app.wheel('Weight in pounds').value,null);app.spin('Weight in pounds',150);assert.match(text(app.render()),/Calculated BMI.*22\.8/);app.choose('Metric · cm and kg');assert.equal(app.wheel('Weight in kilograms').value,68.04);
 app.press('Review answers');app.choose('Save optional body & health details');await app.advance();const saved=flow.answersFromProfile(app.saves[0]);assert.equal(saved.height_cm,'172.72');assert.equal(saved.weight_kg,'68.04');
});

test('a restored underage answer cannot bypass card or final validation despite accepted adult eligibility',async()=>{
 const restored=flow.profileDraftFromAnswers({...flow.freshAnswers(),adult_confirmed:'Yes',consent:'Yes',terms_version:privacy.HEALTH_PRIVACY_VERSION,age:'17'},drafts.emptyDraft);
 const app=harness({progress:{draft:restored,base:drafts.emptyDraft,step:1,questionId:'age'}});await app.load();assert.equal(app.question(),'age');assert.equal(app.wheel('Age in years').value,17);for(const action of [()=>app.advance(),()=>app.swipe(1),async()=>app.press('Review answers')]){await action();assert.equal(app.question(),'age');assert.match(text(app.render()),/18 or older/);}assert.equal(app.routes.length,0);app.spin('Age in years',34);await app.advance();assert.equal(app.question(),'gender');
 const final=harness({progress:{draft:restored,base:drafts.emptyDraft,step:16,questionId:'review'}});await final.load();await final.advance();assert.equal(final.saves.length,0);assert.equal(final.routes.length,0);assert.match(text(final.render()),/18 or older/);
});

test('selected movement considerations create separate relevant question cards with no default text entry',async()=>{
 const app=harness({signedIn:true});await app.load();await app.agree();await app.goTo('health');await app.advance();assert.equal(app.question(),'health');assert.match(text(app.render()),/Choose a movement consideration/);app.choose('Pain or an injury');app.choose('Movement adaptations');await app.advance();const seen=[];
 for(const [id,choice] of [['injury_area','Knee'],['injury_stage','Pain now'],['access_needs','Seated options'],['access_equipment','Chair'],['avoid_movements','Jumping'],['clinician_guidance','Keep intensity light']]){assert.equal(app.question(),id);assert.equal(nodes(app.render(),'TextInput').length,0);seen.push(id);app.choose(choice);await app.advance();}
 assert.deepEqual(seen,['injury_area','injury_stage','access_needs','access_equipment','avoid_movements','clinician_guidance']);assert.equal(app.question(),'week');app.press('Review answers');app.choose('Save optional body & health details');await app.advance();const saved=flow.answersFromProfile(app.saves[0]);assert.equal(saved.physical_state,'Pain or injury\nDisability or access needs');assert.equal(saved.injury_area,'Knee');assert.equal(saved.injury_stage,'Current');assert.equal(saved.access_needs,'Seated options');assert.equal(saved.access_equipment,'Chair');assert.equal(saved.avoid_movements,'Jumping');assert.equal(saved.clinician_guidance,'Keep intensity light');
});

test('unknown, withheld and none-known states remove obsolete detail cards without conflating their meaning',async()=>{
 for(const [choice,expected] of [['I’m not sure','Not sure'],['Prefer not to share','Prefer not to say'],['No known limitations','None known']]){
  const app=harness({signedIn:true});await app.load();await app.agree();await app.goTo('health');app.choose('Pain or an injury');await app.advance();app.choose('Knee');await app.advance();app.choose('Pain now');await app.advance();app.choose('Jumping');app.press('Review answers');app.edit('health');app.choose(choice);await app.advance();app.choose('Save optional body & health details');assert(!nodes(app.render(),'Pressable').some(node=>node.props.accessibilityLabel==='Edit Pain or injury area'));await app.advance();const saved=flow.answersFromProfile(app.saves[0]);assert.equal(saved.physical_state,expected);assert.equal(saved.injury_area,'');assert.equal(saved.injury_stage,'');assert.equal(saved.avoid_movements,'');
 }
});

test('skip clears only the current single answer and skipping movement is withheld rather than none-known',async()=>{
 const app=harness({signedIn:true});await app.load();await app.agree();app.choose('Build strength');await app.goTo('age');app.spin('Age in years',34);await app.skip();app.choose('Man');await app.advance();app.spin('Height in centimetres',170);await app.skip();app.spin('Weight in kilograms',65);await app.advance();await app.skip();assert.equal(app.question(),'week');app.press('Review answers');app.choose('Save optional body & health details');await app.advance();const saved=flow.answersFromProfile(app.saves[0]);assert.equal(saved.goal,'Build strength');assert.equal(saved.age,'');assert.equal(saved.gender,'Man');assert.equal(saved.height_cm,'');assert.equal(saved.weight_kg,'65');assert.equal(saved.physical_state,'Prefer not to say');
 const detail=harness({signedIn:true});await detail.load();await detail.agree();await detail.goTo('health');detail.choose('Pain or an injury');await detail.advance();detail.choose('Knee');await detail.skip();detail.choose('Recovering');detail.press('Review answers');detail.choose('Save optional body & health details');await detail.advance();const kept=flow.answersFromProfile(detail.saves[0]);assert.equal(kept.injury_area,'');assert.equal(kept.injury_stage,'Recovering');assert.equal(kept.physical_state,'Pain or injury');
});

test('review shows retained account measurements when storage is withdrawn instead of unsaved replacements',async()=>{
 const baseline=flow.onboardingProfilePatch({...flow.freshAnswers(),adult_confirmed:'Yes',consent:'Yes',terms_version:privacy.HEALTH_PRIVACY_VERSION,health_storage_consent:'Yes',health_ai_consent:'Yes',height_cm:'169',weight_kg:'66',physical_state:'None known'},drafts.emptyDraft,'2026-12-01T12:00:00Z');const app=harness({signedIn:true,editing:true,profile:baseline});await app.load();await app.goTo('height');app.spin('Height in centimetres',180);await app.advance();app.spin('Weight in kilograms',75);app.press('Review answers');app.choose('Save optional body & health details');assert.match(text(app.render()),/169 cm.*66 kg/);assert.doesNotMatch(text(app.render()),/180 cm|75 kg/);assert.match(text(app.render()),/New changes not saved/);assert(!text(app.render()).includes('Let AI use my saved health context'));await app.advance();const merged={...baseline,...app.saves[0]},saved=flow.answersFromProfile(merged);assert.equal(saved.height_cm,'169');assert.equal(saved.weight_kg,'66');assert.equal(privacy.healthPrivacy(merged).healthAI,false);
});

test('deselecting one movement branch removes only its details and preserves the other support answers',async()=>{
 const app=harness({signedIn:true});await app.load();await app.agree();await app.goTo('health');app.choose('Pain or an injury');app.choose('Movement adaptations');await app.advance();app.choose('Knee');await app.advance();app.choose('Pain now');await app.advance();app.choose('Seated options');await app.advance();app.choose('Chair');await app.advance();app.choose('Jumping');await app.advance();app.choose('Keep sessions short');app.press('Review answers');app.edit('health');app.choose('Pain or an injury');await app.advance();assert(!nodes(app.render(),'Pressable').some(node=>node.props.accessibilityLabel==='Edit Pain or injury area'));app.choose('Save optional body & health details');await app.advance();const saved=flow.answersFromProfile(app.saves[0]);assert.equal(saved.physical_state,'Disability or access needs');assert.equal(saved.injury_area,'');assert.equal(saved.injury_stage,'');assert.equal(saved.access_needs,'Seated options');assert.equal(saved.access_equipment,'Chair');assert.equal(saved.clinician_guidance,'Keep sessions short');
});

test('editing pounds preserves exact saved height and incomplete imperial input cannot leak to another owner',async()=>{
 const baseline=flow.onboardingProfilePatch({...flow.freshAnswers(),adult_confirmed:'Yes',consent:'Yes',terms_version:privacy.HEALTH_PRIVACY_VERSION,health_storage_consent:'Yes',height_cm:'169.257',weight_kg:'66.123'},drafts.emptyDraft,'2026-12-01T12:00:00Z');const app=harness({signedIn:true,editing:true,profile:baseline});await app.load();await app.goTo('weight');app.choose('Imperial · ft, in and lb');app.spin('Weight in pounds',150);app.press('Review answers');app.edit('height');app.choose('Metric · cm and kg');assert.equal(app.wheel('Height in centimetres').value,169.257);app.choose('Imperial · ft, in and lb');app.press('Clear height');app.spin('Height, feet',5);await app.advance();assert.match(text(app.render()),/Enter both feet and inches/);
 await app.changeOwner('synthetic-different',null);await app.agree();await app.goTo('height');assert.equal(app.wheel('Height in centimetres').value,null);await app.advance();assert.equal(app.wheel('Weight in kilograms').value,null);await app.advance();assert.equal(app.question(),'health');
});

test('health details use a separate choice card without requiring an invisible legacy status answer',async()=>{
 const app=harness({signedIn:true});await app.load();await app.agree();await app.goTo('health');app.choose('Health or clinician guidance');await app.advance();assert.equal(app.question(),'health_details');assert.equal(nodes(app.render(),'TextInput').length,0);app.choose('Asthma');await app.advance();assert.equal(app.question(),'avoid_movements');await app.skip();app.choose('Keep intensity light');app.press('Review answers');app.choose('Save optional body & health details');const row=nodes(app.render(),'Pressable').find(node=>node.props.accessibilityLabel==='Edit Movement considerations');assert.doesNotMatch(text(row),/Details to add/);assert.match(text(app.render()),/Asthma/);await app.advance();const saved=flow.answersFromProfile(app.saves[0]);assert.equal(saved.health_details,'Asthma');assert.equal(saved.clinician_guidance,'Keep intensity light');assert.equal(saved.health_context,'');
});

test('an optional gender description appears only after its own choice and explicit text-entry action',async()=>{
 const app=harness({signedIn:true});await app.load();await app.agree();await app.goTo('gender');app.choose('Another identity');assert.equal(nodes(app.render(),'TextInput').length,0);await app.advance();assert.equal(app.question(),'gender_detail');assert.equal(nodes(app.render(),'TextInput').length,0);app.press('Type a description (optional)');assert.equal(nodes(app.render(),'TextInput').length,1);assert.notEqual(nodes(app.render(),'TextInput')[0].props.autoFocus,true);app.input('Your description','TEST identity');app.press('Review answers');app.choose('Save optional body & health details');await app.advance();const saved=flow.answersFromProfile(app.saves[0]);assert.equal(saved.gender,'Another identity');assert.equal(saved.gender_detail,'TEST identity');assert.equal(saved.age,'');
});

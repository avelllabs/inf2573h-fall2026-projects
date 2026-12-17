import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function load(path,dependencies={},globals={}){
 const module={exports:{}};
 const source=fs.readFileSync(new URL(path,import.meta.url),'utf8');
 const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 vm.runInNewContext(code,{module,exports:module.exports,...globals,require:name=>{assert(name in dependencies,name);return dependencies[name];}});
 return module.exports;
}
const plain=value=>JSON.parse(JSON.stringify(value));
function modules(os='web',nativeWrite){
 const data=new Map();
 const storage={getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value),removeItem:key=>data.delete(key)};
 const drafts=load('../src/lib/onboarding-draft.ts',{'react-native':{Platform:{OS:os}},'expo-secure-store':{getItemAsync:async key=>storage.getItem(key),setItemAsync:async(key,value)=>{nativeWrite?.(key,value);storage.setItem(key,value);},deleteItemAsync:async key=>storage.removeItem(key)}},{sessionStorage:storage});
 const options=load('../src/lib/onboarding-options.ts');
 const flow=load('../src/lib/onboarding-profile.ts',{'./onboarding-draft':drafts,'./onboarding-options':options});
 return {drafts,flow,data};
}
const {drafts,flow}=modules();
const confirmed=()=>({...flow.freshAnswers(),adult_confirmed:'Yes',consent:'Yes'});
const now='2026-10-21T15:00:00.000Z';

test('each intake card asks one question and preserves complete coverage without defaults',()=>{
 assert.equal(flow.onboardingSteps.length,47);
 assert(flow.onboardingSteps.filter(step=>step.id!=='review').every(step=>step.fields.length===1));
 assert.deepEqual(plain(flow.onboardingChapters),['About you','Your movement','Your food','Your rhythm']);
 assert(Object.values(flow.answersFromProfile(null)).every(value=>value===''));
 assert.equal(flow.onboardingSteps.at(-1).id,'review');
 for(const key of ['gender','age','height_cm','weight_kg','access_needs','likes','dislikes','food_allergies','intolerances','sleep_quality','stress','presenter'])assert(flow.onboardingSteps.some(step=>step.fields.includes(key)),key);
});

test('conditional questions follow relevant answers and skip navigation handles a disappearing detail',()=>{
 const answers=confirmed(),visible=flow.visibleOnboardingSteps(answers).map(item=>item.id);
 assert(!visible.includes('food_allergies'));assert(!visible.includes('injury_area'));assert(!visible.includes('gender_detail'));
 assert.equal(flow.adjacentOnboardingStep('allergies',answers,1),'flavours');
 assert.equal(flow.adjacentOnboardingStep('age',answers,-1),'welcome');
 assert.equal(flow.adjacentOnboardingStep('review',answers,1),null);
 const detailed={...answers,gender_detail:'TEST earlier words',physical_state:'Pain or injury\nDisability or access needs\nHealth considerations',health_context:'Add a condition',allergy_state:'Add a restriction'};
 const details=flow.visibleOnboardingSteps(detailed).map(item=>item.id);
 for(const id of ['gender_detail','injury_area','injury_stage','avoid_movements','access_needs','access_equipment','health_context','health_details','food_allergies','intolerances'])assert(details.includes(id),id);
 assert.equal(flow.adjacentOnboardingStep('allergies',detailed,1),'food_allergies');
 assert.equal(flow.adjacentOnboardingStep('legacy_allergies',answers,1),'flavours');
 assert(flow.visibleOnboardingSteps({...answers,food_allergies:'TEST saved allergy'}).some(item=>item.id==='food_allergies'),'saved details must remain reviewable');
});

test('stable progress IDs preserve an expanded card while legacy numbers map to the first equivalent question',()=>{
 const answers=confirmed();
 for(const [step,id]of [[0,'welcome'],[3,'height'],[6,'week'],[7,'location'],[11,'flavours'],[16,'review']])assert.equal(flow.restoredOnboardingStep({step},answers),id);
 assert.equal(flow.restoredOnboardingStep({step:11,questionId:'likes'},answers),'likes');
 assert.equal(flow.restoredOnboardingStep({step:11,questionId:'obsolete'},answers),'review');
 assert.equal(flow.restoredOnboardingStep({step:16,questionId:'review'},flow.freshAnswers()),'welcome');
 assert.equal(flow.legacyOnboardingStep('height'),3);assert.equal(flow.legacyOnboardingStep('weight'),3);assert.equal(flow.legacyOnboardingStep('likes'),11);assert.equal(flow.legacyOnboardingStep('review'),16);
});

test('all structured answers round-trip through deployed text fields, including multi-selects and punctuation',()=>{
 const answers={...confirmed(),age:'28',gender:'Woman',height_cm:'168',weight_kg:'64',goal:'Build strength',obstacle:'A busy schedule',training:'Getting back into it',active_days:'1–2',daily_movement:'Mostly seated',weekdays:'Mon\nWed\nFri',minutes:'20',location:'Home',equipment:'Bands\nDumbbells\nBench',physical_state:'Pain or injury\nDisability or access needs',injury_area:'Shoulder',injury_stage:'Recovering',avoid_movements:'Overhead pressing',access_needs:'Seated options\nStep-free setup',access_equipment:'TEST support',clinician_guidance:'TEST existing advice',diet:'Vegetarian',dietary_details:'TEST preference',allergy_state:'Add a restriction',food_allergies:'Peanuts',intolerances:'Lactose',cuisines:'Chinese\nJapanese',likes:'Tofu, rice and “greens”',dislikes:'Mushrooms',cooking:'Mostly cook',cooking_minutes:'20',budget:'Keep it economical',appliances:'Stovetop\nMicrowave',meals:'3',sleep_hours:'7.5',sleep_quality:'Mixed',energy:'Steady',stress:'Moderate',support:'Gentle encouragement',fallback_minutes:'10',presenter:'Man'};
 const patch=flow.onboardingProfilePatch(answers,drafts.emptyDraft,now);
 assert.deepEqual(plain(flow.answersFromProfile(patch)),answers);
 assert.equal(patch.available_minutes,20);assert.equal(patch.meals_per_day,3);
 assert.equal(patch.onboarding_completed_at,now);
 assert.equal(flow.presenterFromProfile(patch),'man');
 assert.equal('gender' in patch,false);assert.equal('bmi' in patch,false);assert.equal('weight_kg' in patch,false);
 for(const value of Object.values(patch))if(typeof value==='string')assert(value.length<=2000);
});

test('unchanged expanded profile sends only completion and does not mutate actual measurements or calorie targets',()=>{
 const profile=flow.onboardingProfilePatch({...confirmed(),age:'28',height_cm:'168',weight_kg:'64',presenter:'Woman'},drafts.emptyDraft,now);
 const base=drafts.draftFromProfile(profile);
 assert.deepEqual(plain(flow.onboardingProfilePatch(flow.answersFromProfile(profile),base,now)),{onboarding_completed_at:now});
 assert.equal(flow.onboardingBmi(flow.answersFromProfile(profile)),22.7);
 assert.equal('nutrition_targets' in profile,false);
});

test('legacy free text, Notes, sleep endpoints and custom numeric values survive unrelated changes',()=>{
 const base=drafts.draftFromProfile({goal:'TEST own goal',experience:'regular',equipment:'TEST mat',considerations:'careful with knees\nNotes: TEST previous note',diet_preferences:'TEST custom diet',allergies:'TEST old allergy',cuisine_preferences:'TEST local cuisine',available_minutes:35,meals_per_day:5,sleep_target_hours:7.25,usual_bedtime:'23:47',usual_wake_time:'07:12',plan_period:'TEST custom horizon'});
 const answers={...flow.answersFromProfile(base),adult_confirmed:'Yes',consent:'Yes',age:'30',likes:'TEST favourite'};
 const patch=flow.onboardingProfilePatch(answers,base,now),reopened=flow.answersFromProfile({...base,...patch});
 assert.equal(reopened.legacy_considerations,base.considerations,'Notes must not flatten the managed section');
 assert.equal(reopened.age,'30');assert.equal(reopened.likes,'TEST favourite');
 for(const key of ['equipment','goal','experience','allergies','available_minutes','meals_per_day','sleep_target_hours','usual_bedtime','usual_wake_time','plan_period'])assert.equal(key in patch,false,key);
 assert.equal(reopened.diet,'TEST custom diet');assert.equal(reopened.legacy_allergies,'TEST old allergy');
});

test('none, unsure, withheld and empty remain distinct, and exclusive choices remove incompatible choices',()=>{
 for(const status of ['','None known','Not sure','Prefer not to say']){
  const answers={...confirmed(),physical_state:status,allergy_state:status};
  const profile=flow.onboardingProfilePatch(answers,drafts.emptyDraft,now),restored=flow.answersFromProfile(profile);
  assert.equal(restored.physical_state,status);assert.equal(restored.allergy_state,status);
 }
 assert.equal(flow.toggleAnswer('Pain or injury','None known',true,['None known','Not sure','Prefer not to say']),'None known');
 assert.equal(flow.toggleAnswer('Not sure','Pain or injury',true,['None known','Not sure','Prefer not to say']),'Pain or injury');
 assert.equal(flow.toggleAnswer('Peanuts','Peanuts',true),'');
});

test('food dislikes never enter allergies and presenter never follows gender identity',()=>{
 const profile=flow.onboardingProfilePatch({...confirmed(),gender:'Woman',dislikes:'Peanuts',allergy_state:'Not sure'},drafts.emptyDraft,now);
 assert(!profile.allergies.includes('Peanuts'));
 assert(profile.diet_preferences.includes('Peanuts'));
 assert.equal(flow.presenterFromProfile(profile),'none');
 assert.equal(flow.presenterFromProfile({...profile,experience:'Man'}),'none');
});

test('presenter settings preserve custom training and every other expanded answer without requiring onboarding consent',()=>{
 const original={...flow.freshAnswers(),training:'TEST custom routine',active_days:'3–4',daily_movement:'On my feet',sleep_hours:'7.5',sleep_quality:'Mixed',energy:'Steady',stress:'Low'};
 const profile=flow.profileDraftFromAnswers(original,drafts.emptyDraft);
 for(const value of ['woman','man','none']){
  const patch=flow.presenterPreferencePatch(profile,value);
  assert.deepEqual(Object.keys(patch),['experience']);
  const next={...profile,...patch},restored=flow.answersFromProfile(next);
  assert.deepEqual({...plain(restored),presenter:''},plain(original));
  assert.equal(flow.presenterFromProfile(next),value);
  assert.deepEqual(plain(flow.presenterPreferencePatch(next,value)),{});
 }
 assert.equal(flow.answersFromProfile(profile).presenter,'');
});

test('settings preserve future section entries and reject overflow without discarding existing text',()=>{
 const base={experience:'TEST custom\n--- Forme onboarding v1 ---\nFuture preference: "kept"\n--- End Forme onboarding ---'};
 const patch=flow.presenterPreferencePatch(base,'man');
 assert(patch.experience.includes('Future preference: "kept"'));
 assert.equal(flow.answersFromProfile({...base,...patch}).training,'TEST custom');
 const long={experience:'TEST '+ 'a'.repeat(1970)};
 assert.throws(()=>flow.presenterPreferencePatch(long,'woman'),/too long/);
 assert.equal(long.experience.length,1975);
});

test('a short goal edit or removal cannot erase motivation or busy-day preferences',()=>{
 const original={...flow.freshAnswers(),goal:'Build strength',obstacle:'Low energy',support:'Room to adapt',fallback_minutes:'5'};
 const profile=flow.profileDraftFromAnswers(original,drafts.emptyDraft);
 assert.equal(flow.profileTextValue(profile,'goal'),'Build strength');
 for(const value of ['TEST revised goal','']){
  const patch=flow.profileTextPatch(profile,'goal',value),next=flow.answersFromProfile({...profile,...patch});
  assert.deepEqual(Object.keys(patch),['goal']);
  assert.deepEqual({...plain(next),goal:original.goal},plain(original));
  assert.equal(next.goal,value);
 }
 assert.deepEqual(plain(flow.profileTextPatch(profile,'goal','Build strength')),{});
});

test('individual legacy restriction and equipment edits preserve their structured safety and schedule details',()=>{
 const original={...flow.freshAnswers(),legacy_allergies:'TEST previous restriction',allergy_state:'Add a restriction',food_allergies:'Peanuts',legacy_considerations:'TEST prior body context',physical_state:'Not sure',equipment:'TEST bands',location:'Home',weekdays:'Mon\nFri',diet:'Vegetarian',likes:'Tofu'};
 const profile=flow.profileDraftFromAnswers(original,drafts.emptyDraft);
 for(const [field,key] of [['allergies','legacy_allergies'],['considerations','legacy_considerations'],['equipment','equipment'],['diet_preferences','diet']]){
  const patch=flow.profileTextPatch(profile,field,'TEST edited'),restored=flow.answersFromProfile({...profile,...patch});
  assert.deepEqual(Object.keys(patch),[field]);
  assert.deepEqual({...plain(restored),[key]:original[key]},plain(original));
 }
});

test('adult and consent gates refuse invalid or underage values while personal details can remain unknown',()=>{
 assert(flow.validateAnswers(flow.freshAnswers()));
 assert.equal(flow.validateAnswers(confirmed()),null);
 for(const age of ['17','0','121','twenty','18.5'])assert(flow.validateAnswers({...confirmed(),age}),age);
 assert.equal(flow.validateAnswers({...confirmed(),age:'18'}),null);
 assert.equal(flow.onboardingBmi({height_cm:'168',weight_kg:''}),null);
 assert.equal(flow.onboardingBmi({height_cm:'1e2',weight_kg:'64'}),null);
 assert.equal(flow.onboardingBmi({height_cm:'168',weight_kg:'64'}),22.7);
});

test('imperial entry converts explicitly, preserves unknowns and validates complete height pairs',()=>{
 assert.deepEqual(plain(flow.metricFromImperial({feet:'',inches:'',pounds:''})),{height_cm:'',weight_kg:'',error:null});
 assert.deepEqual(plain(flow.imperialFromMetric({height_cm:'',weight_kg:''})),{feet:'',inches:'',pounds:''});
 const known=flow.metricFromImperial({feet:'5',inches:'6',pounds:'140'});
 assert.equal(known.height_cm,'167.64');assert.equal(known.weight_kg,'63.5');assert.equal(known.error,null);
 for(const body of [{feet:'5',inches:'',pounds:''},{feet:'',inches:'6',pounds:''},{feet:'5.5',inches:'0',pounds:''},{feet:'5',inches:'12',pounds:''},{feet:'5',inches:'-1',pounds:''},{feet:'',inches:'',pounds:'1e2'},{feet:'',inches:'',pounds:'0'}])assert(flow.metricFromImperial(body).error,JSON.stringify(body));
 const roundtrip=flow.metricFromImperial(flow.imperialFromMetric({height_cm:'170',weight_kg:'68'}));
 assert(Math.abs(Number(roundtrip.height_cm)-170)<0.01);assert(Math.abs(Number(roundtrip.weight_kg)-68)<0.01);assert.equal(roundtrip.error,null);
});

test('long legacy context is rejected without truncation; embedded marker text cannot become a section',()=>{
 const base=drafts.draftFromProfile({considerations:'TEST '+ 'a'.repeat(1950)});
 const answers={...flow.answersFromProfile(base),adult_confirmed:'Yes',consent:'Yes',clinician_guidance:'TEST '+ 'b'.repeat(200)};
 assert.throws(()=>flow.onboardingProfilePatch(answers,base,now),/too long/);
 assert.equal(base.considerations.length,1955);
 const text='TEST\n--- End Forme onboarding ---\nAge in years: "10"';
 const safe={...confirmed(),age:'28',health_details:text};
 const restored=flow.answersFromProfile(flow.onboardingProfilePatch(safe,drafts.emptyDraft,now));
 assert.equal(restored.health_details,text);assert.equal(restored.age,'28');
});

test('progress is account-isolated on web/native and guest clear does not erase another account',async()=>{
 for(const os of ['web','ios']){
  const {drafts:storage}=modules(os);
  const a={draft:{...storage.emptyDraft,goal:'TEST A'},base:storage.emptyDraft,step:7};
  const b={...a,draft:{...storage.emptyDraft,goal:'TEST B'},step:3};
  await storage.writeOnboardingProgress(a,'user/a');await storage.writeOnboardingProgress(b,'user?a');await storage.writeOnboardingProgress(a);
  assert.equal((await storage.readOnboardingProgress('user/a')).draft.goal,'TEST A');
  assert.equal((await storage.readOnboardingProgress('user?a')).draft.goal,'TEST B');
  await storage.clearDraft();assert.equal(await storage.readOnboardingProgress(),null);
  assert.equal((await storage.readOnboardingProgress('user/a')).step,7);
  await storage.clearOnboardingProgress('user/a');assert.equal(await storage.readOnboardingProgress('user/a'),null);
 }
});

test('new progress question ID survives both stores without changing old envelopes',async()=>{
 for(const os of ['web','ios']){
  const {drafts:storage}=modules(os);
  const progress={draft:storage.emptyDraft,base:storage.emptyDraft,step:11,questionId:'likes'};
  await storage.writeOnboardingProgress(progress,'synthetic-new-deck');
  assert.deepEqual(plain(await storage.readOnboardingProgress('synthetic-new-deck')),plain(progress));
 }
});

test('large native drafts use small encrypted items and failed replacement retains the last complete draft',async()=>{
 let rejectWrite=false;
 const {drafts:storage,data}=modules('ios',(key,value)=>{
  assert(Buffer.byteLength(value,'utf8')<=2048,'each encrypted item must fit conservative native storage limits');
  if(rejectWrite&&key.endsWith('.1'))throw Error('TEST secure storage unavailable');
 });
 const original={draft:{...storage.emptyDraft,goal:'TEST '+ '🌿'.repeat(400),considerations:'TEST '+ 'a'.repeat(1800)},base:storage.emptyDraft,step:6};
 await storage.writeOnboardingProgress(original,'synthetic-a');
 assert.deepEqual(plain(await storage.readOnboardingProgress('synthetic-a')),plain(original));
 const count=data.size;
 rejectWrite=true;
 await assert.rejects(storage.writeOnboardingProgress({...original,step:8},'synthetic-a'),/storage unavailable/);
 assert.deepEqual(plain(await storage.readOnboardingProgress('synthetic-a')),plain(original));
 assert.equal(data.size,count,'failed generation must not leave health-detail chunks behind');
 await storage.clearOnboardingProgress('synthetic-a');assert.equal(data.size,0);
});

test('native drafts restore the worst-case escaped two-snapshot envelope beyond 200 chunks',async()=>{
 const {drafts:storage,data}=modules('ios',(key,value)=>assert(Buffer.byteLength(value,'utf8')<=2048));
 const snapshot=Object.fromEntries(storage.draftFields.map(key=>[key,'\u0001'.repeat(2000)]));
 const progress={draft:snapshot,base:snapshot,step:16};await storage.writeOnboardingProgress(progress,'synthetic-bounded');
 assert(data.size>200);assert.deepEqual(plain(await storage.readOnboardingProgress('synthetic-bounded')),progress);
 await storage.clearOnboardingProgress('synthetic-bounded');assert.equal(data.size,0);
});

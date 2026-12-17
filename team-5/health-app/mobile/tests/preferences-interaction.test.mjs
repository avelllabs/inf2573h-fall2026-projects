import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function evaluate(path,dependencies={}){
 const module={exports:{}};
 const code=ts.transpileModule(fs.readFileSync(new URL(path,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText;
 vm.runInNewContext(code,{module,exports:module.exports,require:name=>{assert(name in dependencies,`Unexpected dependency ${name}`);return dependencies[name];}});
 return module.exports;
}
const plain=value=>JSON.parse(JSON.stringify(value));
const flatten=node=>Array.isArray(node)?node.flatMap(flatten):node&&typeof node==='object'?[node,...flatten(node.props?.children)]:[];
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const drafts=evaluate('../src/lib/onboarding-draft.ts',{'react-native':{Platform:{OS:'web'}},'expo-secure-store':{}});
const options=evaluate('../src/lib/onboarding-options.ts');
const flow=evaluate('../src/lib/onboarding-profile.ts',{'./onboarding-draft':drafts,'./onboarding-options':options});
const theme={typography:{display:'Georgia'},useAppTheme:()=>({colors:{},styles:{}}),useThemeStyles:factory=>factory({},48)};
const categories=evaluate('../src/components/AccountCategories.tsx',{react:{},'react-native':{},'../theme':theme,'./MotionPressable':{},'./navigation/NavigationSymbol':{}}).accountCategories;

function harness({profile={},ready=true,profileError='',fail=false,editor=false,page=false,category}={}){
 const cells=[],saves=[];let cursor=0,failed=fail,hold,done=0;
 const createElement=(type,props,...children)=>({type,props:{...props,children}});
 const react={__esModule:true,default:{createElement},useState(initial){const i=cursor++;if(!(i in cells))cells[i]=typeof initial==='function'?initial():initial;return[cells[i],next=>{cells[i]=typeof next==='function'?next(cells[i]):next;}];},useRef(initial){const i=cursor++;if(!(i in cells))cells[i]={current:initial};return cells[i];}};
 const profileHook={useProfile:()=>({profile,ready,error:profileError,refresh:async()=>{},save:async patch=>{saves.push(plain(patch));await hold;if(failed){failed=false;throw Error('TEST offline');}profile={...profile,...patch};}})};
 const native={StyleSheet:{create:value=>value,hairlineWidth:1},useWindowDimensions:()=>({width:390,height:844}),Text:'Text',View:'View'};
 const ui={Button:'Button',Message:'Message',Page:'Page',Card:'Card',Field:'Field'};
 const common={react,'react-native':native};
 const component=editor?evaluate('../src/components/PersonalDetailEditor.tsx',{
  ...common,'../lib/i18n':{useI18n:()=>({t:value=>value})},'../lib/profile':profileHook,'./ui':ui,'../theme':theme,'../lib/onboarding-profile':flow,
 }).PersonalDetailEditor:evaluate('../src/app/(main)/preferences.tsx',{
  ...common,'react-native-svg':{__esModule:true,default:'Svg',Path:'Path'},'expo-router':{router:{},useLocalSearchParams:()=>({category})},
  '../../lib/i18n':{useI18n:()=>({t:value=>value,language:'en'})},'../../lib/profile':profileHook,'../../components/ui':ui,
  '../../components/PersonalDetailEditor':{},'../../theme':theme,'../../lib/supabase':{supabase:null},'../../features/Onboarding':{__esModule:true,default:'Onboarding'},
  'react-native-safe-area-context':{SafeAreaView:'SafeAreaView'},'../../components/ChatTextSizePreferences':{ChatTextSizePreferences:'ChatTextSizePreferences'},
  '../../components/MotionPressable':{MotionPressable:'Choice'},'../../lib/onboarding-options':options,'../../lib/onboarding-profile':flow,'../../components/ExerciseThumbnail':{ExerciseThumbnail:'Thumbnail'},
  '../../components/ReminderPreferences':{ReminderPreferences:'ReminderPreferences'},'../../lib/notifications':{signOutAndClearReminders:async()=>undefined},'../../lib/session':{useSession:()=>({session:null})},
  '../../components/DeleteAccount':{DeleteAccount:'DeleteAccount'},
  '../../components/AnalyticsPreferences':{AnalyticsPreferences:'AnalyticsPreferences'},
  '../../components/HealthPrivacyPreferences':{HealthPrivacyPreferences:'HealthPrivacyPreferences',HealthCollectionGate:'HealthCollectionGate'},
  '../../components/AccountCategories':{AccountCategories:'AccountCategories',accountCategories:categories},
  '../../components/PrivacyNotice':{PrivacyNotice:'PrivacyNotice'},
  '../../components/ExportAccountData':{ExportAccountData:'ExportAccountData'},
 })[page?'default':'MovementDemoPreferences'];
 const render=()=>{cursor=0;return component(editor?{field:'goal',onCancel(){},onSaved(){done++;}}:{});};
 const choice=(tree,label)=>{const node=flatten(tree).find(item=>item.props?.accessibilityLabel===label);assert(node,label);return node.props;};
 const group=title=>{const node=flatten(render()).find(item=>item.props?.title===title&&typeof item.type==='function');assert(node,`Missing settings card: ${title}`);return node.type(node.props);};
 return{render,group,choice,saves,get profile(){return profile;},get done(){return done;},holdSave(){let resolve;hold=new Promise(done=>{resolve=done;});return()=>{hold=undefined;resolve();};}};
}

test('preferences exposes the separate analytics choice within Privacy without saving health preferences',()=>{
 const app=harness({page:true});
 const menu=flatten(app.render()).find(node=>node.type==='AccountCategories');assert(menu);
 assert(!flatten(app.render()).some(node=>node.type==='AnalyticsPreferences'));
 menu.props.onOpen('privacy');
 let analytics=app.group('Product analytics');
 assert(!flatten(analytics).some(node=>node.type==='AnalyticsPreferences'),'privacy cards begin collapsed');
 flatten(analytics).find(node=>node.type==='Choice').props.onPress();
 analytics=app.group('Product analytics');
 assert.equal(flatten(analytics).filter(node=>node.type==='AnalyticsPreferences').length,1);
 assert(!flatten(analytics).some(node=>node.type==='HealthPrivacyPreferences'),'product analytics remains a separate consent');
 assert.deepEqual(app.saves,[]);
});

test('account export is behind the Privacy Your data card and opening the card only mounts its explicit-action control',()=>{
 const app=harness({page:true});
 assert(!flatten(app.render()).some(node=>node.type==='ExportAccountData'));
 flatten(app.render()).find(node=>node.type==='AccountCategories').props.onOpen('privacy');
 let card=app.group('Your data');
 assert(!flatten(card).some(node=>node.type==='ExportAccountData'),'the data card starts collapsed');
 const disclosure=flatten(card).find(node=>node.type==='Choice');
 assert.equal(disclosure.props.accessibilityState.expanded,false);
 disclosure.props.onPress();
 card=app.group('Your data');
 assert.equal(flatten(card).filter(node=>node.type==='ExportAccountData').length,1);
 assert.equal(flatten(card).find(node=>node.type==='Choice').props.accessibilityState.expanded,true);
 assert(!flatten(card).some(node=>node.props?.title==='Download JSON'),'the category does not invoke or bypass the export confirmation screen');
 assert.deepEqual(app.saves,[]);
 flatten(card).find(node=>node.type==='Choice').props.onPress();
 assert(!flatten(app.group('Your data')).some(node=>node.type==='ExportAccountData'),'closing the card unmounts the export control');
});

test('presenter selection saves only after a tap, waits for receipt and shares a duplicate-press guard',async()=>{
 const source=flow.profileDraftFromAnswers({...flow.freshAnswers(),gender:'Woman',training:'TEST custom training',sleep_quality:'Mixed'},drafts.emptyDraft);
 const app=harness({profile:source}),tree=app.render();assert.deepEqual(app.saves,[]);
 assert.equal(app.choice(tree,'No presenter preference').accessibilityState.checked,true,'identity must not select a presenter');
 const release=app.holdSave(),man=app.choice(tree,'Man movement demo');man.onPress();man.onPress();
 assert.equal(app.saves.length,1);assert.deepEqual(Object.keys(app.saves[0]),['experience']);
 assert.equal(app.choice(app.render(),'Man movement demo').accessibilityState.checked,false,'the selection changes only after a server receipt');
 assert.equal(app.choice(app.render(),'Woman movement demo').disabled,true);
 release();await tick();assert.equal(app.choice(app.render(),'Man movement demo').accessibilityState.checked,true);
 const answers=flow.answersFromProfile(app.profile);assert.equal(answers.training,'TEST custom training');assert.equal(answers.sleep_quality,'Mixed');assert.equal(answers.gender,'Woman');
 app.choice(app.render(),'No presenter preference').onPress();await tick();assert.equal(flow.presenterFromProfile(app.profile),'none');
});

test('a failed presenter save preserves the confirmed selection and offers retry; unknown profile stays disabled',async()=>{
 const profile={...flow.presenterPreferencePatch({},'woman')},app=harness({profile,fail:true});
 app.choice(app.render(),'Man movement demo').onPress();await tick();
 assert.equal(app.choice(app.render(),'Woman movement demo').accessibilityState.checked,true);
 assert(flatten(app.render()).some(node=>node.type==='Message'&&node.props.error&&node.props.text.includes('could not be saved')));
 app.choice(app.render(),'Man movement demo').onPress();await tick();assert.equal(flow.presenterFromProfile(app.profile),'man');
 for(const state of [{ready:false},{profileError:'TEST unavailable'}]){
  const blocked=harness(state),button=blocked.choice(blocked.render(),'Man movement demo');assert.equal(button.disabled,true);button.onPress();assert.deepEqual(blocked.saves,[]);
 }
});

test('goal editor presents readable text and preserves separate motivation when saving the revision',async()=>{
 const profile=flow.profileDraftFromAnswers({...flow.freshAnswers(),goal:'Build strength',obstacle:'Low energy',support:'Gentle encouragement',fallback_minutes:'5'},drafts.emptyDraft);
 const app=harness({profile,editor:true}),input=flatten(app.render()).find(node=>node.type==='Field').props;
 assert.equal(input.value,'Build strength');input.onChangeText('TEST updated goal');
 flatten(app.render()).find(node=>node.type==='Button'&&node.props.title==='Save change').props.onPress();await tick();
 assert.equal(app.done,1);assert.equal(app.saves.length,1);assert.deepEqual(Object.keys(app.saves[0]),['goal']);
 const restored=flow.answersFromProfile(app.profile);assert.equal(restored.goal,'TEST updated goal');assert.equal(restored.obstacle,'Low energy');assert.equal(restored.support,'Gentle encouragement');assert.equal(restored.fallback_minutes,'5');
});

import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function evaluate(path,dependencies){
 const module={exports:{}};
 const code=ts.transpileModule(fs.readFileSync(new URL(path,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText;
 vm.runInNewContext(code,{module,exports:module.exports,require:name=>{assert(name in dependencies,`Unexpected dependency: ${name}`);return dependencies[name];}});
 return module.exports;
}
const element=(type,props,...children)=>({type,props:{...props,children}});
const flatten=node=>Array.isArray(node)?node.flatMap(flatten):node&&typeof node==='object'?[node,...flatten(node.props?.children)]:[];
// Evaluate the real root and its local components. Providers and the router remain
// boundaries; Protected exposes children only when the actual layout's guard is true.
function render(node){
 if(Array.isArray(node))return node.map(render);
 if(!node||typeof node!=='object')return node;
 if(typeof node.type==='function')return render(node.type(node.props));
 return {...node,props:{...node.props,children:render(node.props.children)}};
}
function harness({preview=false,session=null,ready=true,profile=null,profileReady=true,error='',configured=true,signOutFailure=null}={}){
 let segments=preview?['preview']:['(main)','(tabs)','today'];
 let signOutError='';
 const calls={sessionProvider:0,profileProvider:0,sessionRead:0,profileRead:0,refresh:0,signOut:0,watchSync:0};
 const pass=({children})=>children;
 const guarded=[];
 function Stack({children,...props}){return element('Stack',props,children);}
 Stack.Screen=({name})=>element('Screen',{name});
 Stack.Protected=function Protected({guard,children}){guarded.push({guard,screens:flatten(children).filter(node=>node.type===Stack.Screen).map(node=>node.props.name)});return guard?children:null;};
 const Root=evaluate('../src/app/_layout.tsx',{
  react:{__esModule:true,default:{createElement:element,Fragment:'Fragment'},useState:()=>[signOutError,value=>{signOutError=value;}],useEffect:()=>{}},
  'react-native':{ActivityIndicator:'ActivityIndicator',Text:'Text',Platform:{OS:'web'}},
  'react-native-safe-area-context':{SafeAreaProvider:pass,SafeAreaView:'SafeAreaView'},
  'expo-router':{Stack,useSegments:()=>segments},'expo-status-bar':{StatusBar:'StatusBar'},'expo-navigation-bar':{NavigationBar:'NavigationBar'},
  '../lib/session':{SessionProvider:({children})=>{calls.sessionProvider++;return children;},useSession:()=>{calls.sessionRead++;return{session,ready};}},
  '../lib/profile':{ProfileProvider:({children})=>{calls.profileProvider++;return children;},useProfile:()=>{calls.profileRead++;return{profile,ready:profileReady,error,refresh:async()=>{calls.refresh++;}};}},
  '../lib/i18n':{I18nProvider:pass,useI18n:()=>({t:value=>value})},'../lib/supabase':{configured,supabase:{auth:{signOut:async()=>{calls.signOut++;}}}},
  '../components/ui':{Brand:'Brand',Button:'Button',Card:'Card',Page:'Page',Message:'Message',errorText:failure=>failure.message},
  '../lib/notifications':{signOutAndClearReminders:async account=>{calls.signOutAccount=account;calls.signOut++;return{error:signOutFailure};}},
  '../lib/auth-links':{watchWebAuthReturns:()=>()=>{}},
  '../components/DeleteAccount':{DeleteAccount:'DeleteAccount'},
  '../components/ProductActivity':{ProductActivity:'ProductActivity'},
  '../components/WatchAccountSync':{WatchAccountSync:()=>{calls.watchSync++;return null;}},
  '../lib/exercise-favorites-context':{ExerciseFavoritesProvider:pass},
  '../theme':{ThemeProvider:pass,useAppTheme:()=>({colors:{paper:'TEST paper'},styles:{},scheme:'dark'})},'../lib/apple-design':{AppleDesignProvider:pass},
 }).default;
 return {calls,guarded,render:()=>render(element(Root,{})),navigateToPreview:()=>{segments=['preview'];}};
}
const screens=tree=>flatten(tree).filter(node=>node.type==='Screen').map(node=>node.props.name);
const syntheticSession={user:{id:'synthetic-person'}};

test('preview renders only its sample route without invoking live account providers or hooks',()=>{
 for(const session of [null,syntheticSession]){
  const app=harness({preview:true,session,ready:false,profileReady:false,error:'TEST account unavailable',configured:false});
  const tree=app.render();assert.deepEqual(screens(tree),['preview']);
  assert.equal(flatten(tree).filter(node=>node.type==='ProductActivity').length,0);
  assert.deepEqual(app.calls,{sessionProvider:0,profileProvider:0,sessionRead:0,profileRead:0,refresh:0,signOut:0,watchSync:0});
  assert.deepEqual(app.guarded,[{guard:false,screens:['(main)','onboarding','sign-in']}]);
 }
});

test('the profile recovery screen exposes an unverified notification cleanup instead of silently ignoring sign-out failure',async()=>{
 const app=harness({session:syntheticSession,error:'TEST profile unavailable',signOutFailure:new Error('Server reminders could not be turned off. Your account is still signed in; reconnect and try again.')});
 flatten(app.render()).find(node=>node.type==='Button'&&node.props.title==='Sign out').props.onPress();
 await new Promise(resolve=>setImmediate(resolve));
 assert(flatten(app.render()).some(node=>node.type==='Message'&&/still signed in/.test(node.props.text)&&node.props.error));
});

test('a signed-in account can be deleted after profile loading fails without completing intake',()=>{
 const app=harness({session:syntheticSession,error:'TEST profile unavailable'});
 assert.equal(flatten(app.render()).filter(node=>node.type==='DeleteAccount').length,1);
 assert.equal(app.calls.refresh,0);assert.equal(app.calls.signOut,0);
 for(const state of [{error:'TEST guest unavailable'},{configured:false},{preview:true,session:syntheticSession,error:'TEST account unavailable'}]){
  assert.equal(flatten(harness(state).render()).filter(node=>node.type==='DeleteAccount').length,0);
 }
});

test('normal account routing retains session and completed-profile guards',()=>{
 for(const [session,profile,expected] of [
  [null,null,['onboarding','sign-in','preview']],
  [syntheticSession,null,['onboarding','preview']],
  [syntheticSession,{onboarding_completed_at:'2026-10-21T12:00:00Z'},['(main)','preview']],
 ]){
  const app=harness({session,profile});assert.deepEqual(screens(app.render()),expected);
  assert.equal(app.calls.sessionProvider,1);assert.equal(app.calls.profileProvider,1);
  assert.equal(app.calls.watchSync,1);
  assert.equal(app.calls.sessionRead,2);assert.equal(app.calls.profileRead,1);
  assert.equal(app.calls.refresh,0);assert.equal(app.calls.signOut,0);
 }
});

test('account loading, missing configuration and profile errors cannot expose protected app routes',async()=>{
 for(const state of [{ready:false},{session:syntheticSession,profileReady:false},{configured:false},{session:syntheticSession,error:'TEST unavailable'}]){
  const app=harness(state),tree=app.render();assert.deepEqual(screens(tree),[]);
  assert.equal(app.calls.sessionProvider,1);assert.equal(app.calls.profileProvider,1);
  assert.equal(app.calls.refresh,0);assert.equal(app.calls.signOut,0);
  if(state.error){
   const buttons=flatten(tree).filter(node=>node.type==='Button');
   buttons.find(node=>node.props.title==='Try again').props.onPress();
   buttons.find(node=>node.props.title==='Sign out').props.onPress();
   assert.equal(app.calls.refresh,1);assert.equal(app.calls.signOut,1);
  }else assert.equal(flatten(tree).filter(node=>node.type==='ActivityIndicator').length,state.configured===false?0:1);
 }
});

test('entering preview after a real-account render no longer invokes account loading and exposes no main route',()=>{
 const app=harness({session:syntheticSession,profile:{onboarding_completed_at:'2026-10-21T12:00:00Z'}});
 assert.deepEqual(screens(app.render()),['(main)','preview']);const before={...app.calls};
 app.navigateToPreview();assert.deepEqual(screens(app.render()),['preview']);assert.deepEqual(app.calls,before);
});

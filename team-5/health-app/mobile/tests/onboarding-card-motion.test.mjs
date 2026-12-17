import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function load(path,dependencies){const module={exports:{}};const source=ts.transpileModule(fs.readFileSync(new URL(path,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText;vm.runInNewContext(source,{module,exports:module.exports,require:name=>{assert(name in dependencies,name);return dependencies[name];}});return module.exports;}
const navigation=load('../src/lib/onboarding-navigation.ts',{});
const flatten=node=>Array.isArray(node)?node.flatMap(flatten):node&&typeof node==='object'?[node,...flatten(node.props?.children)]:[];
function harness(){
 const cells=[],effects=[],animations=[],values=[],navigations=[];let cursor=0,stateListener;
 const react={__esModule:true,default:{createElement:(type,props,...children)=>({type,props:{...props,children}})},useId:()=>':card:',useCallback:fn=>fn,useRef(initial){const i=cursor++;return cells[i]??(cells[i]={current:initial});},useState(initial){const i=cursor++;if(!(i in cells))cells[i]=typeof initial==='function'?initial():initial;return[cells[i],value=>cells[i]=value];},useEffect(effect,deps){const i=cursor++,old=cells[i];if(!old||deps.some((value,index)=>!Object.is(value,old.deps[index])))effects.push(()=>{old?.cleanup?.();cells[i]={deps,cleanup:effect()};});}};
 class Value{constructor(value){this.value=value;values.push(this);}setValue(value){this.value=value;}stopAnimation(){}}
 const native={View:'View',Text:'Text',Platform:{OS:'ios'},StyleSheet:{create:value=>value,absoluteFill:{}},Easing:{out:value=>value,cubic(){}},PanResponder:{create:handlers=>({panHandlers:handlers})},AppState:{addEventListener:(_name,listener)=>{stateListener=listener;return{remove(){}};}},Animated:{Value,View:'Animated.View',timing:(value,config)=>({start:done=>{animations.push(config);value.setValue(config.toValue);done?.({finished:true});}}),parallel:items=>({start:()=>items.forEach(item=>item.start())})}};
 const Card=load('../src/components/OnboardingQuestionCard.tsx',{'react':react,'react-native':native,'react-native-svg':{__esModule:true,default:'Svg',Defs:'Defs',LinearGradient:'Gradient',Rect:'Rect',Stop:'Stop'},'../lib/onboarding-navigation':navigation,'../theme':{typography:{display:'Georgia'},useAppTheme:()=>({scheme:'light',colors:{card:'#fff',ink:'#123',muted:'#456',line:'#ccc'}})}}).OnboardingQuestionCard;
 let props={questionId:'age',direction:1,reduceMotion:false,disabled:false,width:390,title:'How old are you?',compact:false,swipeEnabled:true,onNavigate:direction=>{navigations.push(direction);return true;},children:{type:'TextInput',props:{value:'28'}}};
 const render=patch=>{props={...props,...patch};cursor=0;const tree=Card(props);effects.splice(0).forEach(effect=>effect());return tree;};
 const handlers=()=>flatten(render()).find(node=>node.props.onPanResponderRelease).props;
 return{render,handlers,navigations,animations,values,background:()=>stateListener('background'),foreground:()=>stateListener('active'),cleanup:()=>cells.forEach(cell=>cell?.cleanup?.())};
}
const gesture=(dx,dy=0,touches=1)=>({dx,dy,vx:0,numberActiveTouches:touches});

test('only exposed card regions handle swipes; controls and vertical scrolling keep their gestures',()=>{
 const app=harness(),tree=app.render(),regions=flatten(tree).filter(node=>node.props.onPanResponderRelease);
 assert.equal(regions.length,2);assert.equal(flatten(tree).find(node=>node.type==='TextInput').props.onPanResponderRelease,undefined);
 const event=app.handlers();event.onStartShouldSetPanResponder();assert.equal(event.onMoveShouldSetPanResponder(null,gesture(3,30)),false);assert.equal(event.onMoveShouldSetPanResponder(null,gesture(100,32)),false,'vertical lock persists for that touch');
 event.onStartShouldSetPanResponder();assert.equal(event.onMoveShouldSetPanResponder(null,gesture(-40,2)),true);event.onPanResponderGrant();event.onPanResponderMove(null,gesture(-90));event.onPanResponderRelease(null,gesture(-90,0,0));assert.deepEqual(app.navigations,[1]);
});

test('cancellation and backgrounding settle the card without completing a question',()=>{
 const app=harness(),event=app.handlers();event.onPanResponderGrant();event.onPanResponderMove(null,gesture(-90));event.onPanResponderTerminate();event.onPanResponderRelease(null,gesture(-90,0,0));assert.deepEqual(app.navigations,[]);assert.equal(app.values[0].value,0);
 event.onPanResponderGrant();app.background();event.onPanResponderRelease(null,gesture(-90,0,0));assert.deepEqual(app.navigations,[]);assert.equal(event.onMoveShouldSetPanResponder(null,gesture(-90)),false);
 app.foreground();assert.equal(event.onMoveShouldSetPanResponder(null,gesture(-90)),true);app.cleanup();assert.equal(app.values[0].value,0);
});

test('reduce motion eliminates spatial travel while buttons and intentional swipes still navigate',()=>{
 const app=harness();app.render({reduceMotion:true});const event=app.handlers();event.onPanResponderGrant();event.onPanResponderMove(null,gesture(-90));assert.equal(app.values[0].value,0);event.onPanResponderRelease(null,gesture(-90,0,0));assert.deepEqual(app.navigations,[1]);
 app.render({questionId:'gender'});assert.equal(app.animations.length,0);assert.equal(app.values[0].value,0);
 app.render({disabled:true});assert.equal(event.onMoveShouldSetPanResponder(null,gesture(-90)),false);
});

test('routine card changes use bounded native transform and opacity transitions',()=>{
 const app=harness();app.render();app.render({questionId:'gender'});assert.deepEqual(app.animations.map(item=>item.duration),[240,180]);assert(app.animations.every(item=>item.useNativeDriver&&item.isInteraction===false));assert.equal(app.values[0].value,0);
 app.render({swipeEnabled:false});assert.equal(app.handlers().onMoveShouldSetPanResponder(null,gesture(-90)),false,'welcome and review never swipe forward');
});

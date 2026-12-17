import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function load(relative,dependencies){
 const module={exports:{}};
 const source=ts.transpileModule(fs.readFileSync(new URL(relative,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText;
 vm.runInNewContext(source,{module,exports:module.exports,require:name=>{assert(name in dependencies,`Unexpected dependency: ${name}`);return dependencies[name];}});
 return module.exports;
}
const flatten=node=>Array.isArray(node)?node.flatMap(flatten):node&&typeof node==='object'?[node,...flatten(node.props?.children)]:[];
const style=value=>Array.isArray(value)?Object.assign({},...value.map(style)):value||{};

function harness({os='ios',motionEnabled=true,focused=true,appState='active'}={}){
 const cells=[],effects=[],listeners=new Set(),cycles=[],timings=[],values=[];
 let cursor=0,pending=[],dirty=false;
 const environment={motionEnabled,focused};
 const react={__esModule:true,default:{createElement:(type,props,...children)=>({type,props:{...props,children}})},useId:()=>':visual:',useCallback:fn=>fn,
  useRef(initial){const i=cursor++;return cells[i]??=({current:initial});},
  useState(initial){const i=cursor++;if(!(i in cells))cells[i]=typeof initial==='function'?initial():initial;return[cells[i],next=>{const value=typeof next==='function'?next(cells[i]):next;if(!Object.is(cells[i],value)){cells[i]=value;dirty=true;}}];},
  useEffect(effect,deps){const i=cursor++,old=effects[i];if(!old||deps.some((value,index)=>!Object.is(value,old.deps[index])))pending.push(()=>{old?.cleanup?.();effects[i]={deps,cleanup:effect()};});},
 };
 class Value{
  constructor(value){this.value=value;this.stops=0;values.push(this);}
  setValue(value){this.value=value;}
  stopAnimation(){this.stops++;}
  interpolate(config){return{value:this,config};}
 }
 const native={View:'View',Text:'Text',Platform:{OS:os},StyleSheet:{create:value=>value,absoluteFill:{position:'absolute'}},Easing:{inOut:value=>value,sin:'sin',out:value=>value,cubic:'cubic'},PanResponder:{create:handlers=>({panHandlers:handlers})},
  AppState:{currentState:appState,addEventListener:(_event,listener)=>{listeners.add(listener);return{remove:()=>listeners.delete(listener)};}},
  Animated:{Value,View:'Animated.View',timing:(value,config)=>{timings.push(config);return{start:()=>value.setValue(config.toValue)};},sequence:items=>({items}),parallel:items=>({start:()=>items.forEach(item=>item.start())}),loop:animation=>{const cycle={animation,started:false,stopped:false,start(){this.started=true;},stop(){this.stopped=true;}};cycles.push(cycle);return cycle;}},
 };
 const svg={__esModule:true,default:'Svg',Circle:'Circle',G:'G',Path:'Path',Rect:'Rect',Defs:'Defs',LinearGradient:'LinearGradient',Stop:'Stop'};
 const dependencies={react,'react-native':native,'react-native-svg':svg,'expo-router':{useIsFocused:()=>environment.focused},'../theme':{typography:{display:'Georgia'},useAppTheme:()=>({colors:{ink:'#172C39',hero:'#BBD0DC',accentContainer:'#E8D3AE',card:'#FFFCF5',muted:'#526372',line:'#CBD5D9'},scheme:'light',motionEnabled:environment.motionEnabled})}};
 const {OnboardingVisual,onboardingVisualMotif}=load('../src/components/OnboardingVisual.tsx',dependencies);
 let props={questionId:'goal',compact:false};
 const renderComponent=(component,input)=>{let tree;for(let attempt=0;attempt<10;attempt++){cursor=0;pending=[];dirty=false;tree=component(input);pending.forEach(run=>run());if(!dirty)return tree;}throw Error('Render did not settle');};
 const render=patch=>{props={...props,...patch};return renderComponent(OnboardingVisual,props);};
 return{render,renderComponent,dependencies,onboardingVisualMotif,environment,cycles,timings,values,listeners,
  state:next=>{native.AppState.currentState=next;listeners.forEach(listener=>listener(next));return render();},
  unmount:()=>effects.forEach(effect=>effect?.cleanup?.()),
 };
}

test('question cues distinguish personal, measurement, planning and review topics without reading answers',()=>{
 const app=harness({motionEnabled:false});
 const expected={welcome:'path',goal:'focus',experience:'steps',age:'timeline',gender:'identity',height:'height',weight:'balance',health:'care',week:'calendar',flexible_days:'flexible',minutes:'clock',equipment:'equipment',location:'location',review:'review'};
 for(const [questionId,motif] of Object.entries(expected)){
  const tree=app.render({questionId});assert.equal(tree.props.testID,`onboarding-visual-${motif}`);
  const nodes=flatten(tree);assert.equal(nodes.filter(node=>node.type==='Svg').length,2);
  assert(nodes.some(node=>['Path','Circle','Rect'].includes(node.type)),`Authored geometry for ${questionId}`);
  assert.equal(nodes.some(node=>['Text','TextInput','Pressable'].includes(node.type)),false,'No inferred values or playback controls');
 }
 for(const id of ['injury_area','injury_stage','avoid_movements','access_needs','access_equipment','health_context','health_details','clinician_guidance','legacy_considerations'])assert.equal(app.onboardingVisualMotif(id),'care');
 assert.equal(app.onboardingVisualMotif('future-question'),'path');
 assert.equal(app.cycles.length,0);app.unmount();
});

test('decorative artwork stays out of accessibility and touch handling and has bounded compact sizing',()=>{
 const app=harness({motionEnabled:false}),regular=app.render(),small=app.render({compact:true});
 assert.equal(regular.props.style.height,64);assert.equal(small.props.style.height,44);assert(small.props.style.width<100);
 for(const tree of [regular,small]){
  assert.equal(tree.props.pointerEvents,'none');assert.equal(tree.props.accessible,false);assert.equal(tree.props.accessibilityElementsHidden,true);assert.equal(tree.props.importantForAccessibility,'no-hide-descendants');
  assert(flatten(tree).filter(node=>node.type==='Svg').every(node=>node.props.focusable===false&&node.props.viewBox==='0 0 140 64'));
 }
 app.unmount();
});

test('a foreground cue loops only transform animation without claiming the interaction queue',()=>{
 const app=harness();app.render();assert.equal(app.cycles.length,1);assert.equal(app.cycles[0].started,true);
 assert.deepEqual(app.timings.map(item=>item.toValue),[1,0]);
 assert(app.timings.every(item=>item.duration===2400&&item.useNativeDriver&&item.isInteraction===false));
 app.render();assert.equal(app.cycles.length,1,'Ordinary rerenders do not restart the loop');app.unmount();
});

test('background and foreground stop and restart one loop; unmount removes listeners and resets the accent',()=>{
 const app=harness();app.render();app.values[0].setValue(.7);
 app.state('background');assert.equal(app.cycles[0].stopped,true);assert.equal(app.values[0].value,0);assert.equal(app.cycles.length,1);
 app.state('active');assert.equal(app.cycles.length,2);assert.equal(app.cycles[1].started,true);
 app.state('inactive');assert.equal(app.cycles[1].stopped,true);app.state('active');
 app.unmount();assert.equal(app.listeners.size,0);assert(app.cycles.every(cycle=>cycle.stopped));assert.equal(app.values[0].value,0);
});

test('reduce-motion or hidden-route interruption leaves the complete static cue and prevents restart',()=>{
 const app=harness();app.render();app.environment.motionEnabled=false;
 const staticTree=app.render();assert.equal(app.cycles[0].stopped,true);assert.equal(app.values[0].value,0);assert.equal(flatten(staticTree).filter(node=>node.type==='Svg').length,2);
 app.render({questionId:'health'});assert.equal(app.cycles.length,1);
 app.environment.motionEnabled=true;app.environment.focused=false;app.render();assert.equal(app.cycles.length,1);
 app.environment.focused=true;app.render();assert.equal(app.cycles.length,2);app.unmount();
});

test('changing cards retires the previous loop and a background mount never starts one',()=>{
 const app=harness();app.render();app.render({questionId:'age'});assert.equal(app.cycles[0].stopped,true);assert.equal(app.cycles.length,2);app.unmount();
 const hidden=harness({appState:'background'});hidden.render();assert.equal(hidden.cycles.length,0);hidden.unmount();
 const web=harness({os:'web'});web.render();assert(web.timings.every(item=>!item.useNativeDriver&&item.isInteraction===false));web.unmount();
});

test('the optional artwork slot precedes the title inside the existing drag region, leaving inputs untouched',()=>{
 const app=harness({motionEnabled:false});
 const navigation=load('../src/lib/onboarding-navigation.ts',{});
 const {OnboardingQuestionCard}=load('../src/components/OnboardingQuestionCard.tsx',{...app.dependencies,'../lib/onboarding-navigation':navigation});
 const visual={type:'TopicArtwork',props:{}},input={type:'TextInput',props:{value:''}};
 const tree=app.renderComponent(OnboardingQuestionCard,{questionId:'age',direction:1,reduceMotion:true,disabled:false,width:320,title:'Your age.',compact:true,swipeEnabled:true,onNavigate:()=>true,visual,children:input});
 const regions=flatten(tree).filter(node=>node.props.onPanResponderRelease);assert.equal(regions.length,2);
 const headerNodes=flatten(regions[0]);assert(headerNodes.indexOf(visual)<headerNodes.findIndex(node=>node.props.accessibilityRole==='header'));
 assert.equal(style(regions[0].props.style).paddingTop,10);assert.equal(input.props.onPanResponderRelease,undefined);
 app.unmount();
});

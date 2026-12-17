import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { mobileModule } from './helpers/workout-modules.mjs';
const milestoneModule = await import(mobileModule('src/lib/workout-milestones.ts'));

const flatten=node=>Array.isArray(node)?node.flatMap(flatten):node&&typeof node==='object'?[node,...flatten(node.props?.children)]:[];
const styleOf=node=>Object.assign({},...node.props.style.flat().map(style=>typeof style==='function'?style():style));
function harness(reducedMotion){
 const cells=[],pending=[],shared=[];let cursor=0,appChange;
 const react={__esModule:true,default:{createElement:(type,props,...children)=>({type,props:{...props,children}})},
  useState(value){const i=cursor++;if(!(i in cells))cells[i]=value;return[cells[i],next=>{cells[i]=typeof next==='function'?next(cells[i]):next;}];},
  useRef(value){const i=cursor++;if(!(i in cells))cells[i]={current:value};return cells[i];},useMemo:fn=>fn(),
  useEffect(fn,deps){const i=cursor++;if(!cells[i]||deps.some((dep,n)=>dep!==cells[i].deps[n]))pending.push(()=>{cells[i]?.cleanup?.();cells[i]={deps,cleanup:fn()};});},
 };
 const dependencies={react,'react-native':{View:'View',Text:'Text',ScrollView:'ScrollView',Modal:'Modal',StyleSheet:{create:x=>x},PanResponder:{create:config=>({panHandlers:config})},AppState:{addEventListener:(_event,callback)=>{appChange=callback;return{remove(){}};}}},
  '../lib/workout-milestones': milestoneModule,
  'react-native-svg':{__esModule:true,default:'Svg',Circle:'Circle',Defs:'Defs',LinearGradient:'LinearGradient',Path:'Path',Stop:'Stop',Text:'SvgText'},
  'react-native-reanimated':{__esModule:true,default:{View:'AnimatedView'},cancelAnimation(){},withTiming:value=>value,useAnimatedStyle:fn=>fn,useSharedValue(value){const ref=react.useRef(null);if(!ref.current){ref.current={value,get(){return this.value;},set(next){this.value=next;}};shared.push(ref.current);}return ref.current;}},
  '../theme':{typography:{display:'Georgia'},useAppTheme:()=>({colors:{},styles:{}})},'../lib/apple-design':{useAppleDesign:()=>({reducedMotion})},'./MotionPressable':{MotionPressable:'MotionPressable'},'./ui':{Button:'Button'},'./MilestoneArt':{BadgeArt:'BadgeArt',TreasureChest:'TreasureChest'},
 };
 const module={exports:{}};
 const code=ts.transpileModule(fs.readFileSync(new URL('../src/components/WorkoutMilestones.tsx',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText;
 vm.runInNewContext(code+'\nmodule.exports.Inspector=BadgeInspector;', {module,exports:module.exports,require:name=>{assert(name in dependencies,name);return dependencies[name];}});
 const badge={id:'squat-30',name:'Squat starter',metric:'squats',goal:30,earnedAt:null};
 function render(){cursor=0;const tree=module.exports.Inspector({badge,onClose(){},inline:true});while(pending.length)pending.shift()();return tree;}
 return{render,shared,background:()=>appChange('background'),press:title=>{const button=flatten(render()).find(node=>node.type==='Button'&&node.props.title===title);assert(button,title);assert(!button.props.disabled);button.props.onPress();},
  face:name=>styleOf(flatten(render()).find(node=>node.props.testID===`badge-${name}-face`)),
  rotateButton:()=>flatten(render()).find(node=>node.type==='Button'&&node.props.title==='Rotate')};
}

for(const reduced of [false,true])test(`flip shows readable reverse and Reset restores the front (reduced motion ${reduced})`,()=>{
 const app=harness(reduced);assert.equal(app.face('front').opacity,1);assert.equal(app.face('back').opacity,0);
 app.press('Flip');assert.equal(app.face('front').opacity,0);assert.equal(app.face('back').opacity,1);
 assert.equal(app.face('back').transform.at(-1).rotateY,'360deg','reverse text faces forward instead of mirroring');
 assert.equal(app.rotateButton().props.disabled,reduced);
 app.press('Front');assert.equal(app.face('front').opacity,1);assert.equal(app.face('back').opacity,0);
 app.press('Flip');app.press('Reset');assert.equal(app.face('front').opacity,1);assert.equal(app.face('front').transform.at(-1).rotateY,'0deg');
});

test('animated halfway faces remain exclusive, tilt still applies and background settles the selected side',()=>{
 const app=harness(false);app.render();app.shared[2].set(45);assert.equal(app.face('front').opacity,1);assert.equal(app.face('back').opacity,0);
 app.shared[2].set(135);assert.equal(app.face('front').opacity,0);assert.equal(app.face('back').opacity,1);
 app.press('Flip');app.press('Rotate');assert.equal(app.face('back').transform.at(-1).rotateY,'385deg');
 app.background();assert.equal(app.face('back').opacity,1);assert.equal(app.face('back').transform.at(-1).rotateY,'360deg');
});

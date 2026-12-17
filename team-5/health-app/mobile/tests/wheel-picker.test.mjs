import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function load({os='ios',reducedMotion=false}={}){
 const module={exports:{}};
 const code=ts.transpileModule(fs.readFileSync(new URL('../src/components/WheelPicker.tsx',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText;
 const react={__esModule:true,default:{createElement:(type,props,...children)=>({type,props:{...props,children}})},useRef:initial=>({current:initial}),useEffect(){}};
 const native={Platform:{OS:os},Pressable:'Pressable',ScrollView:'ScrollView',Text:'Text',View:'View',StyleSheet:{create:value=>value}};
 vm.runInNewContext(code,{module,exports:module.exports,setTimeout,clearTimeout,require:name=>({react,'react-native':native,'../theme':{useAppTheme:()=>({colors:{}})},'../lib/apple-design':{useAppleDesign:()=>({reducedMotion})}})[name]});
 return module.exports;
}
const flatten=node=>Array.isArray(node)?node.flatMap(flatten):node&&typeof node==='object'?[node,...flatten(node.props?.children)]:[];
const scrollTo=y=>({nativeEvent:{contentOffset:{y},velocity:{y:0}}});

test('settling on the row already shown never rewrites an unrounded saved value',()=>{
 const {WheelPicker,nearestWheelIndex}=load(),changes=[];
 const values=Array.from({length:131},(_,i)=>100+i);
 assert.equal(nearestWheelIndex(values,170.125),70);
 const tree=WheelPicker({values,value:170.125,onChange:value=>changes.push(value),label:'Height'});
 const scroll=flatten(tree).find(node=>node.type==='ScrollView').props;
 scroll.onMomentumScrollEnd(scrollTo(70*44));scroll.onScrollEndDrag(scrollTo(70*44));
 assert.deepEqual(changes,[]);
 scroll.onMomentumScrollEnd(scrollTo(68*44));
 assert.deepEqual(changes,[168]);
});

test('wheel exposes its actual value and supports bounded keyboard selection',()=>{
 const {WheelPicker}=load({os:'web'}),changes=[];
 const tree=WheelPicker({values:[28,29,30,31],value:30,onChange:value=>changes.push(value),label:'Age'});
 assert.equal(tree.props.accessibilityValue.now,30);
 assert.equal(tree.props.accessibilityValue.min,28);
 assert.equal(tree.props.accessibilityValue.max,31);
 assert.equal(tree.props.accessibilityValue.text,'30');
 assert.equal(tree.props['aria-valuenow'],30);
 assert.equal(tree.props['aria-valuemin'],28);
 assert.equal(tree.props['aria-valuemax'],31);
 assert.equal(tree.props['aria-valuetext'],'30');
 assert.equal(tree.props.tabIndex,0);
 let prevented=0;
 for(const key of ['ArrowUp','Home','End','Tab'])tree.props.onKeyDown({key,preventDefault:()=>prevented++});
 assert.deepEqual(changes,[31,28,31]);
 assert.equal(prevented,3,'unrelated keys must preserve browser navigation');
});

test('disabled wheels do not change from keyboard, accessibility actions or stale scroll events',()=>{
 const {WheelPicker}=load({os:'web'}),changes=[];
 const tree=WheelPicker({values:[28,29,30,31],value:30,onChange:value=>changes.push(value),label:'Age',disabled:true});
 assert.equal(tree.props.accessibilityState.disabled,true);
 assert.equal(tree.props.tabIndex,-1);
 tree.props.onKeyDown({key:'ArrowUp',preventDefault(){}});
 tree.props.onAccessibilityAction({nativeEvent:{actionName:'increment'}});
 flatten(tree).find(node=>node.type==='ScrollView').props.onMomentumScrollEnd(scrollTo(3*44));
 assert.deepEqual(changes,[]);
});

test('programmatic scroll offsets cannot overwrite a keyboard or tapped choice',()=>{
 const {WheelPicker}=load({os:'web'}),changes=[];
 const tree=WheelPicker({values:[28,29,30,31],value:30,onChange:value=>changes.push(value),label:'Age'});
 const scroll=flatten(tree).find(node=>node.type==='ScrollView').props;
 tree.props.onKeyDown({key:'ArrowUp',preventDefault(){}});
 scroll.onMomentumScrollEnd(scrollTo(0));
 scroll.onScrollEndDrag(scrollTo(0));
 assert.deepEqual(changes,[31]);
 scroll.onMomentumScrollEnd(scrollTo(3*44));
 assert.deepEqual(changes,[31]);
 tree.props.onWheel();
 scroll.onMomentumScrollEnd(scrollTo(1*44));
 assert.deepEqual(changes,[31,29],'an intentional wheel gesture remains editable');
});

test('unanswered wheels position near an initial row without assigning it or announcing a numeric answer',()=>{
 for(const os of ['ios','web']){
  const {WheelPicker}=load({os}),changes=[];
  const tree=WheelPicker({values:[28,29,30,31],value:null,initialValue:30,onChange:value=>changes.push(value),label:'Age'});
  const scroll=flatten(tree).find(node=>node.type==='ScrollView').props;
  assert.equal(scroll.contentOffset.y,2*44);
  assert.equal('now' in tree.props.accessibilityValue,false);
  assert.equal(tree.props.accessibilityValue.text,'Not selected');
  if(os==='web'){assert.equal('aria-valuenow' in tree.props,false);assert.equal(tree.props['aria-valuetext'],'Not selected');}
  const rows=flatten(tree).filter(node=>node.type==='Pressable');
  assert.equal(flatten(rows[2]).find(node=>node.type==='Text').props.children[0],'Select');
  scroll.onLayout();scroll.onMomentumScrollEnd(scrollTo(2*44));scroll.onScrollEndDrag(scrollTo(0));
  assert.deepEqual(changes,[],'mount and programmatic positioning are not answers');
  rows[2].props.onPress();assert.deepEqual(changes,[30],'explicitly tapping the pending centre row selects its value');
  scroll.onMomentumScrollEnd(scrollTo(0));assert.deepEqual(changes,[30],'scroll events caused by that tap cannot replace it');
 }
});

test('unanswered wheels accept intentional scrolling and accessibility adjustments while disabled ones stay unknown',()=>{
 for(const method of ['scroll','increment','decrement']){
  const {WheelPicker}=load(),changes=[];
  const tree=WheelPicker({values:[28,29,30,31],value:null,initialValue:30,placeholder:'Choose age',onChange:value=>changes.push(value),label:'Age'});
  const scroll=flatten(tree).find(node=>node.type==='ScrollView').props;
  if(method==='scroll'){scroll.onScrollBeginDrag();scroll.onMomentumScrollEnd(scrollTo(2*44));}
  else tree.props.onAccessibilityAction({nativeEvent:{actionName:method}});
  assert.deepEqual(changes,[method==='increment'?31:method==='decrement'?29:30]);
 }
 const {WheelPicker}=load({os:'web'}),changes=[];
 const disabled=WheelPicker({values:[28,29,30,31],value:null,initialValue:30,onChange:value=>changes.push(value),label:'Age',disabled:true});
 flatten(disabled).find(node=>node.type==='Pressable').props.onPress();disabled.props.onKeyDown({key:'ArrowUp',preventDefault(){}});
 const scroll=flatten(disabled).find(node=>node.type==='ScrollView').props;scroll.onScrollBeginDrag();scroll.onMomentumScrollEnd(scrollTo(3*44));
 assert.deepEqual(changes,[]);
 assert.equal('now' in disabled.props.accessibilityValue,false);
});

test('tapping the displayed row of an existing precise value does not round the saved answer',()=>{
 const {WheelPicker}=load(),changes=[];
 const tree=WheelPicker({values:[169,170,171],value:170.125,initialValue:169,onChange:value=>changes.push(value),label:'Height'});
 flatten(tree).filter(node=>node.type==='Pressable')[1].props.onPress();
 assert.deepEqual(changes,[]);
});

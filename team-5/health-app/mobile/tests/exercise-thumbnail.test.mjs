import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import React from 'react';
import ts from 'typescript';
function evaluate(path, dependencies = {}) {
  const module = {exports: {}};
  const source = fs.readFileSync(new URL(path, import.meta.url), 'utf8');
  const code = ts.transpileModule(source, {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true}}).outputText;
  vm.runInNewContext(code, {module, exports: module.exports, require: name => {if (!(name in dependencies)) throw new Error(`Unexpected ${name}`); return dependencies[name];}});
  return module.exports;
}
const images = evaluate('../src/lib/exercise-images.ts');
const catalog = JSON.parse(fs.readFileSync(new URL('../../data/exercises/catalog.json', import.meta.url), 'utf8'));
const context = {PresenterContext: {Provider: 'PresenterProvider'}, useExercisePresenter: () => 'man'};
const {ExerciseThumbnail, hasExerciseThumbnail, PresenterContext, useExercisePresenter} = evaluate('../src/components/ExerciseThumbnail.tsx', {
  react: React, 'react-native': {Image: 'Image', View: 'View'}, '../theme': {useAppTheme: () => ({colors: {soft: '#eee', muted: '#777'}})},
  '../lib/exercise-presenter': context, '../lib/exercise-images': images,
  './navigation/NavigationSymbol': {NavigationSymbol: 'NavigationSymbol'},
  '../../assets/forme/presenter-woman.png': 'woman-sheet', '../../assets/forme/presenter-man.png': 'man-sheet',
  ...Object.fromEntries(['woman','man'].flatMap(presenter=>[1,2,3,4].map(atlas=>[`../../assets/forme/exercises-${presenter}-0${atlas}.png`,`${presenter}-atlas-${atlas}`]))),
});
const flatten = node => !node || typeof node !== 'object' ? [] : [node, ...React.Children.toArray(node.props?.children).flatMap(flatten)];
test('all 60 catalog exercise thumbnails have an exact studio cell for both presenters', () => {
  assert.equal(catalog.exercises.length, 60);
  for (const presenter of ['woman','man']) for (const [index,exercise] of catalog.exercises.entries()) {
    const tree = ExerciseThumbnail({exerciseId: exercise.id, width: 76, height: 76,presenter}); const nodes = flatten(tree);
    assert.equal(nodes.some(node => node.type === 'NavigationSymbol'), false, exercise.id);
    const photo = nodes.find(node => node.type === 'Image');
    assert(hasExerciseThumbnail(exercise.id)); assert(photo); assert.equal(photo.props.source,`${presenter}-atlas-${Math.floor(index/16)+1}`);
    const expected=images.exerciseAtlasFrame(76,Math.floor(index%16/4),index%4,presenter,Math.floor(index/16)+1);
    for(const key of ['width','height','left','top']) assert.equal(photo.props.style[key],expected.image[key],`${exercise.id} ${key}`);
    assert.match(tree.props.accessibilityLabel,new RegExp(`^${presenter==='man'?'Man':'Woman'} · illustrative`));
    assert.equal(tree.props.accessibilityRole,'image');
  }
});
test('studio-photo detection never borrows a nearby exercise or a prototype name', () => {
  for (const id of ['treadmill_walk', 'missing', '__proto__', 'constructor', 'toString', 'bodyweight_squat_2', 'BODYWEIGHT_SQUAT']) assert.equal(hasExerciseThumbnail(id), false, id);
  for (const id of ['missing', '__proto__', 'constructor', 'toString']) {
    const tree = ExerciseThumbnail({exerciseId: id}); const nodes = flatten(tree);
    assert.equal(nodes.some(node => node.type === 'NavigationSymbol'), true); assert.equal(nodes.some(node => node.type === 'MotionFigure' || node.type === 'Image'), false);
    assert.match(tree.props.accessibilityLabel, /unavailable/);
  }
});
test('explicit presenter overrides saved preference and legacy portraits stay on their original sheet', () => {
  assert.equal(flatten(ExerciseThumbnail({exerciseId:'bodyweight_squat'})).find(node=>node.type==='Image').props.source,'man-atlas-1');
  assert.equal(flatten(ExerciseThumbnail({exerciseId:'bodyweight_squat',presenter:'woman'})).find(node=>node.type==='Image').props.source,'woman-atlas-1');
  for(const presenter of ['woman','man']) for(const [exerciseId,left,top]of[['presenter',-80,-160],['floor_press',0,-80]]) {
    const image=flatten(ExerciseThumbnail({exerciseId,presenter})).find(node=>node.type==='Image');
    assert.equal(image.props.source,`${presenter}-sheet`);assert(image.props.style.left===left);assert.equal(image.props.style.top,top);
    assert(hasExerciseThumbnail(exerciseId));assert.equal(images.exerciseImageCell(exerciseId),null);
  }
  assert.equal(PresenterContext, context.PresenterContext); assert.equal(useExercisePresenter, context.useExercisePresenter);
  const figureSource = fs.readFileSync(new URL('../src/components/ExerciseMotionFigure.tsx', import.meta.url), 'utf8');
  assert.match(figureSource, /from '..\/lib\/exercise-presenter'/); assert.doesNotMatch(figureSource, /from '.\/ExerciseThumbnail'/);
});

test('non-square thumbnail bounds contain the reviewed cell and cannot show neighboring atlas cells',()=>{
 for(const [width,height]of[[150,76],[76,150],[296,296]]){
  const tree=ExerciseThumbnail({exerciseId:'band_lateral_walk',width,height});
  const nodes=flatten(tree), crop=nodes.find(node=>node.type==='View'&&node!==tree);
  const expected=images.exerciseAtlasFrame(Math.min(width,height),2,3,'man',4);
  assert.equal(crop.props.style.width,expected.clipWidth);assert.equal(crop.props.style.height,expected.clipHeight);assert.equal(crop.props.style.overflow,'hidden');
  const image=nodes.find(node=>node.type==='Image');assert.equal(image.props.style.width,image.props.style.height);
 }
});

test('new studio imagery stays switchable to the existing Motion guide',()=>{
 const motions=evaluate('../src/lib/exerciseMotion.ts');
 const cells=[];let cursor=0;
 const stateful={...React,useState:initial=>{const index=cursor++;if(!(index in cells))cells[index]=typeof initial==='function'?initial():initial;return[cells[index],value=>{cells[index]=typeof value==='function'?value(cells[index]):value;}];},useEffect(){},useRef:value=>({current:value}),useSyncExternalStore:()=>false};
 const {ExerciseMotionPlayer}=evaluate('../src/components/ExerciseMotionPlayer.tsx',{
  react:stateful,'react-native':{AccessibilityInfo:{},AppState:{currentState:'active'},Platform:{OS:'web'},StyleSheet:{create:value=>value},Text:'Text',View:'View'},
  './MotionPressable':{MotionPressable:'Pressable'},'expo-router':{useIsFocused:()=>true},'react-native-svg':{__esModule:true,default:'Svg',Path:'Path'},
  '../lib/exerciseMotion':motions,'../lib/motion-playback':{motionPlayback:{subscribe(){},isActive:()=>false,claim(){},release(){}}},
  './ExerciseMotionFigure':{ExerciseMotionFigure:'MotionFigure'},'./ExerciseThumbnail':{ExerciseThumbnail:'StudioThumbnail',hasExerciseThumbnail},
  '../theme':{useAppTheme:()=>({colors:{},styles:{}}),useThemeStyles:factory=>factory({},48)},
 });
 const render=()=>{cursor=0;return ExerciseMotionPlayer({exercise:catalog.exercises.find(row=>row.id==='band_lateral_walk'),zh:false});};
 let tree=render(),nodes=flatten(tree);
 assert(nodes.some(node=>node.type==='StudioThumbnail'));
 const tabs=nodes.filter(node=>node.props?.accessibilityRole==='tab');assert.equal(tabs.length,2);assert.equal(tabs[0].props.accessibilityState.selected,true);
 tabs[1].props.onPress();tree=render();nodes=flatten(tree);
 assert(!nodes.some(node=>node.type==='StudioThumbnail'));assert(nodes.some(node=>node.type==='MotionFigure'));
 assert(nodes.some(node=>node.props?.accessibilityLabel==='Play movement animation'));
});

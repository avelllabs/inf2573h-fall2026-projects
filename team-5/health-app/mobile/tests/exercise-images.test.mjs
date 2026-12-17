import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

const source=fs.readFileSync(new URL('../src/lib/exercise-images.ts',import.meta.url),'utf8');
const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {exerciseImageCell,exerciseAtlasFrame,exerciseAtlasBounds}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const catalog=JSON.parse(fs.readFileSync(new URL('../../data/exercises/catalog.json',import.meta.url),'utf8'));

test('the fixed 60-cell release maps exactly once without occupying the fourth atlas blank row',()=>{
 assert.equal(catalog.catalogVersion,'2026-10-09.1');assert.equal(catalog.exercises.length,60);
 const occupied=new Set();
 for(const [index,exercise]of catalog.exercises.entries()){
  const cell=exerciseImageCell(exercise.id);
  assert.deepEqual(cell,{atlas:Math.floor(index/16)+1,row:Math.floor(index%16/4),column:index%4});
  const key=`${cell.atlas}:${cell.row}:${cell.column}`;assert(!occupied.has(key),key);occupied.add(key);
  assert(!(cell.atlas===4&&cell.row===3));
 }
 assert.equal(occupied.size,60);
 for(const unknown of ['future_exercise','__proto__','constructor','toString','floor_press','presenter',' bodyweight_squat','Bodyweight squat'])assert.equal(exerciseImageCell(unknown),null);
 const changed=exerciseImageCell('bodyweight_squat');changed.row=3;assert.equal(exerciseImageCell('bodyweight_squat').row,0,'callers cannot rewrite the fixed lookup');
});

test('measured framing contains each complete cell, clips seams and never distorts a presenter',()=>{
 for(const presenter of ['woman','man'])for(const atlas of [1,2,3,4])for(const side of [64,76,80,296])for(let row=0;row<4;row++)for(let column=0;column<4;column++){
  const {image:frame,clipWidth,clipHeight}=exerciseAtlasFrame(side,row,column,presenter,atlas),scale=frame.width/1254;
  const {x,y}=exerciseAtlasBounds[presenter][atlas];
  assert.equal(frame.width,frame.height);
  assert(clipWidth<=side+1e-9&&clipHeight<=side+1e-9);
  assert(Math.abs(Math.max(clipWidth,clipHeight)-side)<1e-9);
  assert(Math.abs(-frame.left/scale-(x[column]+2))<1e-9);
  assert(Math.abs(-frame.top/scale-(y[row]+2))<1e-9);
  assert(Math.abs((clipWidth-frame.left)/scale-(x[column+1]-2))<1e-9);
  assert(Math.abs((clipHeight-frame.top)/scale-(y[row+1]-2))<1e-9);
 }
 assert.notEqual(exerciseAtlasBounds.woman[4].y[2],627,'reviewed seams must not regress to assumed equal quarters');
});

test('both presenter releases bundle four square 1254px atlases via static source references',()=>{
 const component=fs.readFileSync(new URL('../src/components/ExerciseThumbnail.tsx',import.meta.url),'utf8');
 for(const presenter of ['woman','man'])for(const atlas of [1,2,3,4]){
  const name=`exercises-${presenter}-0${atlas}.png`;
  assert(component.includes(`require('../../assets/forme/${name}')`),name);
  const bytes=fs.readFileSync(new URL(`../assets/forme/${name}`,import.meta.url));
  assert.equal(bytes.toString('hex',0,8),'89504e470d0a1a0a',`${name} PNG signature`);
  assert.equal(bytes.readUInt32BE(16),1254,name);assert.equal(bytes.readUInt32BE(20),1254,name);
 }
});

import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
const module={exports:{}};
vm.runInNewContext(ts.transpileModule(fs.readFileSync(new URL('../src/lib/onboarding-navigation.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{module,exports:module.exports});
const {shouldCaptureCardSwipe,completedCardSwipe}=module.exports;
const gesture=(dx,dy=0,vx=0,touches=1)=>({dx,dy,vx,numberActiveTouches:touches});
test('a card claims only a clear single-finger horizontal gesture',()=>{
 assert.equal(shouldCaptureCardSwipe(gesture(15,0)),true);
 for(const value of [gesture(8),gesture(30,20),gesture(0,80),gesture(40,0,1,2)])assert.equal(shouldCaptureCardSwipe(value),false);
});
test('completion needs deliberate distance or a meaningful short flick and respects direction',()=>{
 assert.equal(completedCardSwipe(gesture(-90),390),1);assert.equal(completedCardSwipe(gesture(90),390),-1);
 assert.equal(completedCardSwipe(gesture(-40,2,-.8),390),1);
 for(const value of [gesture(20,0,9),gesture(60),gesture(100,90),gesture(100,0,1,2)])assert.equal(completedCardSwipe(value,390),0);
 assert.equal(completedCardSwipe(gesture(90,0,0,0),390),-1,'release may report zero active touches');
});

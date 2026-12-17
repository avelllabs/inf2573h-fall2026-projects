import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import ts from 'typescript';
const source=fs.readFileSync(new URL('../../shared/body.ts',import.meta.url),'utf8'),core=await import('data:text/javascript;base64,'+Buffer.from(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText).toString('base64'));
const draft=(patch={})=>({id:'10000000-0000-4000-8000-000000000001',localDate:'2026-10-12',...core.emptyBodyMeasurements(),weightKg:70,heightCm:175,ageYears:25,source:'manual',note:'',...patch});
test('body snapshot requires explicit date, canonical measurements, bounded values and at least one measurement',()=>{
 assert(core.validateBodyRecordDraft(draft()));assert(core.validateBodyRecordDraft(draft({heightCm:null,ageYears:null})));
 for(const patch of [{weightKg:null,heightCm:null},{weightKg:0},{heightCm:0},{weightKg:70.001},{waistCm:-10},{chestCm:400},{upperArmCm:151},{thighCm:201},{ageYears:25.5},{ageYears:121},{source:'guess'},{localDate:'2026-02-29'},{id:'not-an-id'},{extra:true}])assert.equal(core.validateBodyRecordDraft(draft(patch)),false);
 assert(core.validateBodyRecordDraft(draft({...core.emptyBodyMeasurements(),waistCm:80})));
});
test('BMI needs height and weight in the same record and uses exact one-decimal rounding',()=>{
 assert.equal(core.calculateBmi(70,175),22.9);assert.equal(core.calculateBmi(70,null),null);assert.equal(core.calculateBmi(null,175),null);assert.equal(core.calculateBmi(0,175),null);
 assert.equal(core.calculateBmi(53.98,200),13.5);assert.equal(core.calculateBmi(54.02,200),13.5);
});
test('adult reference never classifies unknown age or minors and uses the unrounded ratio',()=>{
 assert.equal(core.adultBmiCategory(70,175,null),null);assert.equal(core.adultBmiCategory(70,175,17),null);assert.equal(core.adultBmiCategory(70,175,18),'within_reference');
 assert.equal(core.adultBmiCategory(74,200,25),'within_reference');assert.equal(core.adultBmiCategory(100,200,25),'above_reference');assert.equal(core.adultBmiCategory(120,200,25),'high_reference');assert.equal(core.adultBmiCategory(73.99,200,25),'below_reference');
 assert.equal(core.adultBmiCategory(99.99,200,25),'within_reference');
});

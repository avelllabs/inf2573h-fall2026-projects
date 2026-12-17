import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const raw=fs.readFileSync(new URL('../../shared/nutrition.ts',import.meta.url),'utf8');
const core=await import('data:text/javascript;base64,'+Buffer.from(ts.transpileModule(raw,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText).toString('base64'));
const facts=(patch={})=>({schemaVersion:1,foodId:'cnf:1',name:'Synthetic oats',brand:null,barcode:null,serving:{amount:100,unit:'g',household:null},state:'raw',nutrients:{...core.emptyNutrients(),kcal:389,proteinG:16.9,carbsG:66.3,fatG:6.9,fibreG:10.6,sodiumMg:2},source:{kind:'cnf',reference:'https://example.test/synthetic',retrievedAt:'2026-10-12'},notes:null,...patch});
test('Canadian label-shaped facts preserve unknowns and require all 13 fields, units and source',()=>{
 assert(core.validateNutritionFacts(facts()));
 for(const patch of [{extra:1},{name:' '},{state:'dry'},{foodId:'bad id'},{serving:{amount:0,unit:'g',household:null}},{serving:{amount:100,unit:'oz',household:null}},{source:{kind:'cnf',reference:'x'}},{nutrients:{kcal:10}},{nutrients:{...core.emptyNutrients(),kcal:NaN}},{nutrients:{...core.emptyNutrients(),fatG:-1}}])assert.equal(core.validateNutritionFacts(facts(patch)),false);
 assert.equal(core.validateNutritionFacts(facts({serving:{amount:1,unit:'serving',household:null}})),false);
 assert(core.validateNutritionFacts(facts({serving:{amount:1,unit:'serving',household:'1 sandwich'}})));
});
test('portions scale only against compatible units and retain null micronutrients',()=>{
 const n=core.scaleNutrients(facts(),50,'g');assert.equal(n.kcal,194.5);assert.equal(n.proteinG,8.45);assert.equal(n.ironMg,null);
 assert.throws(()=>core.scaleNutrients(facts(),50,'ml'));assert.throws(()=>core.scaleNutrients(facts(),0,'g'));
 const named=facts({serving:{amount:1,unit:'serving',household:'1 sandwich'}});assert.equal(core.scaleNutrients(named,0.5,'serving').kcal,194.5);assert.throws(()=>core.scaleNutrients(named,100,'g'));
});
test('partial totals show known values and missing coverage instead of inventing complete zeros',()=>{
 const a=core.scaleNutrients(facts(),100,'g'),b={...core.emptyNutrients(),kcal:0,proteinG:0};const s=core.sumNutrients([a,b]);
 assert.equal(s.known.kcal,389);assert.equal(s.complete.kcal,true);assert.equal(s.known.carbsG,66.3);assert.equal(s.complete.carbsG,false);assert.equal(s.missingCounts.carbsG,1);assert.equal(s.known.ironMg,null);
 const empty=core.sumNutrients([]);assert.equal(empty.known.kcal,null);assert.equal(empty.complete.kcal,false);assert.equal(empty.entryCount,0);
});
test('manual targets require consistent calorie and macro values with 5%/50 kcal allowance',()=>{
 const valid={...core.targetFromMacroSplit(2000,{protein:20,carbs:50,fat:30}),source:'manual',rationale:'',expectedVersion:0};
 assert(core.validateNutritionTarget(valid));assert.equal(valid.proteinG,100);assert.equal(valid.carbsG,250);assert.equal(valid.fatG,66.67);
 for(const patch of [{kcal:0},{proteinG:1000},{expectedVersion:0.5},{source:'auto'},{carbsG:0},{fatG:66.678}])assert.equal(core.validateNutritionTarget({...valid,...patch}),false);
 assert.throws(()=>core.targetFromMacroSplit(2000,{protein:30,carbs:50,fat:30}));
});
test('adult maintenance uses 2023 sex/activity equations and explicit general-adult eligibility',()=>{
 const male={age:30,sex:'male',heightCm:175,weightKg:70,activity:'inactive',generalAdultConfirmed:true};
 assert.equal(core.estimateAdultMaintenance(male),2553);
 assert.equal(core.estimateAdultMaintenance({...male,sex:'female'}),2195);
 assert.equal(core.estimateAdultMaintenance({...male,activity:'very_active'}),3227);
 for(const patch of [{generalAdultConfirmed:false},{age:18},{weightKg:0},{heightCm:NaN},{sex:'unknown'},{activity:'unknown'}])assert.equal(core.estimateAdultMaintenance({...male,...patch}),null);
});
test('food plan portions and exact local dates are validated without implicit conversions',()=>{
 assert(core.validateFoodPlanItem({facts:facts(),quantity:40,unit:'g'}));assert.equal(core.validateFoodPlanItem({facts:facts(),quantity:40,unit:'ml'}),false);
 assert(core.validLocalDate('2024-02-29'));assert.equal(core.validLocalDate('2026-02-29'),false);assert.equal(core.validLocalDate('2026-13-01'),false);
 assert.equal(core.CANADIAN_DAILY_VALUES.potassiumMg,3400);assert.equal(core.CANADIAN_DAILY_VALUES.saturatedAndTransFatG,20);
});

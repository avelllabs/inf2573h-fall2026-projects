import test from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import fs from 'node:fs';
import ts from 'typescript';
const rawCatalog=JSON.parse(fs.readFileSync(new URL('../../data/exercises/catalog.json',import.meta.url),'utf8'));
const source=fs.readFileSync(new URL('../../shared/exercises.ts',import.meta.url),'utf8').replace(/^import rawCatalog[^\n]+\n/,'const rawCatalog = '+JSON.stringify(rawCatalog)+';\n');
const {outputText}=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}});
const {exerciseCatalog,findExercise,searchExercises,estimateEnergy}=await import('data:text/javascript;base64,'+Buffer.from(outputText).toString('base64'));

test('exercise lookup is versioned and search is bilingual with intersecting filters',()=>{
 assert.equal(findExercise('bodyweight_squat').id,'bodyweight_squat');
 assert.equal(findExercise('bodyweight_squat','missing'),undefined);
 assert.equal(findExercise('fake'),undefined);
 assert(searchExercises({query:'深蹲',limit:100}).some(row=>row.id==='bodyweight_squat'));
 assert(searchExercises({query:'dumbbell',limit:100}).every(row=>row.nameEn.toLowerCase().includes('dumbbell')||row.equipmentIds.some(id=>id.includes('dumbbell'))));
 assert(searchExercises({equipmentId:'bodyweight',limit:100}).every(row=>row.equipmentIds.length===0));
 const squat=findExercise('bodyweight_squat');
 const selected=searchExercises({query:'squat',trainingMode:'strength',muscleId:squat.primaryMuscleIds[0],equipmentId:'bodyweight',limit:100});
 assert(selected.some(row=>row.id===squat.id));
 assert(selected.every(row=>row.trainingMode==='strength'&&row.equipmentIds.length===0));
 assert.deepEqual(searchExercises({muscleId:'imaginary'}),[]);
 assert(searchExercises({limit:100000}).length<=100);
});
test('gross kcal estimation needs valid weight and duration and never creates a strength default',()=>{
 assert.equal(estimateEnergy(4,75,30),150);
 for(const args of [[4,0,30],[4,75,0],[4,75,241],[4,401,30],[0,75,30],[Infinity,75,30],[4,NaN,30],[4,75,undefined]])assert.equal(estimateEnergy(...args),null);
 assert.equal(findExercise('bodyweight_squat').energyReferenceIds.length,0);
 assert.equal(findExercise('treadmill_walk_3mph').energyReferenceIds.length,1);
 const reference=exerciseCatalog.energyReferences.find(row=>row.id===findExercise('treadmill_walk_3mph').energyReferenceIds[0]);
 assert.equal(reference.met,3.8);assert.equal(reference.population,'adults_19_59');
});

test('bounded broad search covers every mode before rotating within equipment families',()=>{
 const availableModes=[...new Set(exerciseCatalog.exercises.map(row=>row.trainingMode))].sort();
 assert.deepEqual(availableModes,['cardio','mixed','mobility','strength']);
 const broad=searchExercises();
 assert.equal(broad.length,12);
 assert.deepEqual([...new Set(broad.map(row=>row.trainingMode))].sort(),availableModes);
 assert.deepEqual([...new Set(broad.slice(0,availableModes.length).map(row=>row.trainingMode))].sort(),availableModes);
 assert.equal(new Set(broad.map(row=>row.id)).size,broad.length);
 const strength=searchExercises({trainingMode:'strength'});
 assert(strength.every(row=>row.trainingMode==='strength'));
 assert(new Set(strength.map(row=>row.equipmentIds[0]??'bodyweight')).size>1);
 const targeted=searchExercises({equipmentId:'dumbbells',trainingMode:'strength',limit:4});
 assert(targeted.length>0 && targeted.length<=4);
 assert(targeted.every(row=>row.trainingMode==='strength'&&row.equipmentIds.includes('dumbbells')));
 assert.equal(searchExercises({limit:1}).length,1);
 const all=searchExercises({limit:100});
 assert.equal(all.length,Math.min(100,exerciseCatalog.exercises.length));
 assert.equal(new Set(all.map(row=>row.id)).size,all.length);
});

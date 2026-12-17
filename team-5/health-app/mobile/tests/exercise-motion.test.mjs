import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Buffer } from 'node:buffer';
import ts from 'typescript';

const catalog=JSON.parse(fs.readFileSync(new URL('../../data/exercises/catalog.json',import.meta.url),'utf8'));
const source=fs.readFileSync(new URL('../src/lib/exerciseMotion.ts',import.meta.url),'utf8');
const {outputText}=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}});
const {exerciseMotionById,getExerciseMotion,getExerciseMotionFrame}=await import('data:text/javascript;base64,'+Buffer.from(outputText).toString('base64'));

test('every catalog exercise has a deliberate motion definition and unknown IDs have no misleading fallback',()=>{
  assert.deepEqual(Object.keys(exerciseMotionById).sort(),catalog.exercises.map(exercise=>exercise.id).sort());
  for(const id of ['unknown','toString','constructor','__proto__']) {
    assert.equal(getExerciseMotion(id),undefined);
    assert.equal(getExerciseMotionFrame(id,0.5),undefined);
  }
  for(const entry of Object.values(exerciseMotionById)) {
    assert(entry.durationMs>=1500);
    assert.equal(entry.phaseLabelsEn.length,2);
    assert.equal(entry.phaseLabelsZh.length,2);
    assert(entry.phaseLabelsEn.every(Boolean)&&entry.phaseLabelsZh.every(Boolean));
  }
});

test('sampled figures stay finite, inside the illustration bounds, and loop continuously',()=>{
  for(const id of Object.keys(exerciseMotionById)) {
    for(const progress of [0,0.125,0.25,0.375,0.5,0.625,0.75,0.875,1,NaN,Infinity]) {
      const frame=getExerciseMotionFrame(id,progress);
      for(const [x,y] of Object.values(frame)) {
        assert(Number.isFinite(x)&&Number.isFinite(y),`${id} has nonfinite geometry`);
        assert(x>=25&&x<=285&&y>=20&&y<=220,`${id} frame outside drawing area: ${x},${y}`);
      }
    }
    assert.deepEqual(getExerciseMotionFrame(id,0),getExerciseMotionFrame(id,1));
    assert.deepEqual(getExerciseMotionFrame(id,NaN),getExerciseMotionFrame(id,0));
  }
});

test('holds stay still and key equipment variants cannot regress into generic standing poses',()=>{
  for(const id of ['front_plank','side_plank','child_pose','kneeling_hip_flexor_stretch','standing_calf_stretch','supine_hamstring_stretch']) {
    assert.equal(getExerciseMotion(id).kind,'hold');
    assert.deepEqual(getExerciseMotionFrame(id,0),getExerciseMotionFrame(id,0.5));
  }
  assert.equal(getExerciseMotion('dumbbell_chest_press').scene,'bench');
  assert.equal(getExerciseMotion('dumbbell_incline_press').scene,'inclineBench');
  assert.equal(getExerciseMotion('machine_high_row').scene,'highRow');
  assert.equal(getExerciseMotion('machine_seated_leg_curl').scene,'legCurl');
  assert.equal(getExerciseMotion('supine_hamstring_stretch').scene,'hamstringWall');
  assert.equal(getExerciseMotion('dumbbell_single_arm_row').scene,'floor');
  assert(getExerciseMotionFrame('side_plank',0).leftElbow[1]>=205);
  assert(getExerciseMotionFrame('side_plank',0).leftHand[1]>=205);
  assert(getExerciseMotionFrame('barbell_deadlift',0).rightHand[1]>getExerciseMotionFrame('barbell_romanian_deadlift',0).rightHand[1]+50);
});

test('bird dog and dead bug extend opposite limbs and keep the supporting limb stable',()=>{
  for(const id of ['bird_dog','dead_bug']) {
    const before=getExerciseMotionFrame(id,0),after=getExerciseMotionFrame(id,0.5);
    assert.notDeepEqual(before.leftHand,after.leftHand);
    assert.notDeepEqual(before.rightFoot,after.rightFoot);
    assert.deepEqual(before.rightHand,after.rightHand);
    assert.deepEqual(before.leftFoot,after.leftFoot);
  }
  for(const id of ['bird_dog','cat_cow']) {
    const setup=getExerciseMotionFrame(id,0);
    assert(setup.leftKnee[1]>=201&&setup.rightKnee[1]>=201,`${id} starts with both knees supported by the mat`);
    assert(Math.abs(setup.leftKnee[1]-setup.leftFoot[1])<=6,`${id} resting shin stays along the mat`);
  }
  assert(getExerciseMotionFrame('bird_dog',0.5).leftKnee[1]>=201);
  assert(getExerciseMotionFrame('cat_cow',0.5).rightKnee[1]>=201);
});

test('bike pedals describe a circle in opposition and rowing sequences legs, trunk, then arms',()=>{
  for(const progress of [0,0.125,0.25,0.375,0.5,0.75]) {
    const frame=getExerciseMotionFrame('stationary_bike_50w',progress);
    assert(Math.abs(Math.hypot(frame.leftFoot[0]-184,frame.leftFoot[1]-190)-19)<1e-8);
    assert(Math.abs(frame.leftFoot[0]+frame.rightFoot[0]-368)<1e-8);
    assert(Math.abs(frame.leftFoot[1]+frame.rightFoot[1]-380)<1e-8);
  }
  const frames=getExerciseMotion('rowing_ergometer_under_100w').keyframes;
  assert.equal(frames.length,4);
  assert.notDeepEqual(frames[0].hip,frames[1].hip);
  assert.deepEqual(frames[1].hip,frames[2].hip);
  assert.deepEqual(frames[2].shoulder,frames[3].shoulder);
  assert.notDeepEqual(frames[2].rightHand,frames[3].rightHand);
});

test('walking clears the returning foot without lifting the supporting foot',()=>{
  for(const id of ['brisk_level_walk','treadmill_walk_3mph','dumbbell_farmer_carry']) {
    const first=getExerciseMotionFrame(id,0.25),second=getExerciseMotionFrame(id,0.75);
    assert(first.leftFoot[1]<200,`${id}: the left foot clears the floor`);
    assert(first.rightFoot[1]>=208,`${id}: the right foot stays grounded`);
    assert(second.rightFoot[1]<200,`${id}: the right foot clears the floor`);
    assert(second.leftFoot[1]>=208,`${id}: the left foot stays grounded`);
  }
});

test('rowing has continuous velocity between stages and stays inside authored segment bounds',()=>{
  const id='rowing_ergometer_under_100w',definition=getExerciseMotion(id);
  for(const boundary of [1/3,2/3]) {
    const progress=Math.acos(1-2*boundary)/(2*Math.PI),epsilon=0.00001;
    const before=getExerciseMotionFrame(id,progress-epsilon),at=getExerciseMotionFrame(id,progress),after=getExerciseMotionFrame(id,progress+epsilon);
    for(const key of Object.keys(at)) for(const axis of [0,1]) {
      const velocityBefore=(at[key][axis]-before[key][axis])/epsilon;
      const velocityAfter=(after[key][axis]-at[key][axis])/epsilon;
      assert(Math.abs(velocityBefore-velocityAfter)<0.3,`${key} velocity must be continuous`);
    }
  }
  for(let sample=0;sample<=200;sample++) {
    const progress=sample/200,position=(1-Math.cos(progress*2*Math.PI))/2*(definition.keyframes.length-1);
    const index=Math.min(Math.floor(position),definition.keyframes.length-2),frame=getExerciseMotionFrame(id,progress);
    for(const key of Object.keys(frame)) for(const axis of [0,1]) {
      const from=definition.keyframes[index][key][axis],to=definition.keyframes[index+1][key][axis];
      assert(frame[key][axis]>=Math.min(from,to)-1e-8&&frame[key][axis]<=Math.max(from,to)+1e-8,`${key} must not overshoot a support position`);
    }
  }
});

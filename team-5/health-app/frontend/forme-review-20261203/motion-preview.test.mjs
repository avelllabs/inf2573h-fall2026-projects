import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { MOVEMENTS } from './catalog.js';
import { exerciseMotionById, getExerciseMotion, getExerciseMotionFrame } from './motion-data.js';
import { ExerciseMotionFigure } from './motion-figure.js';
import { svgMarkup, setFigureTheme } from './motion-svg.js';

test('every catalog movement has its own definition, unknown IDs have no fallback',()=>{
  assert.deepEqual(Object.keys(exerciseMotionById).sort(),MOVEMENTS.map(m=>m.id).sort());
  assert.equal(getExerciseMotion('unknown'),undefined);
  assert.equal(getExerciseMotionFrame('unknown',.5),undefined);
  assert.equal(svgMarkup(ExerciseMotionFigure({exerciseId:'unknown',progress:0})), '');
});
test('60 existing figures render both poses in both themes without invalid coordinates',()=>{
  for(const dark of [false,true]){
    setFigureTheme(dark);
    for(const m of MOVEMENTS)for(const position of [0,.5]){
      const frame=getExerciseMotionFrame(m.id,position);
      for(const point of Object.values(frame))assert.ok(point.every(Number.isFinite),m.id);
      const markup=svgMarkup(ExerciseMotionFigure({exerciseId:m.id,progress:position,height:230}));
      assert.match(markup,/^<svg /);assert.match(markup,/viewBox="0 0 320 240"/);
      assert.doesNotMatch(markup,/NaN|undefined|Infinity|<script|onload=/,m.id);
      const ids=[...markup.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
      assert.equal(new Set(ids).size,ids.length,m.id);
      for(const ref of markup.matchAll(/url\(#([^\)]+)\)/g))assert.ok(ids.includes(ref[1]),m.id);
    }
  }
});
test('movement differs between phases, while a plank remains a hold',()=>{
  assert.notDeepEqual(getExerciseMotionFrame('dumbbell_goblet_squat',0),getExerciseMotionFrame('dumbbell_goblet_squat',.5));
  assert.deepEqual(getExerciseMotionFrame('front_plank',0),getExerciseMotionFrame('front_plank',.5));
  assert.equal(getExerciseMotion('front_plank').kind,'hold');
  assert.notDeepEqual(getExerciseMotionFrame('dumbbell_single_arm_row',.5),getExerciseMotionFrame('dumbbell_goblet_squat',.5));
});
test('generated snapshot provenance still matches the original app source',async()=>{
  for(const [source,target] of [['../../mobile/src/lib/exerciseMotion.ts','motion-data.js'],['../../mobile/src/components/ExerciseMotionFigure.tsx','motion-figure.js']]){
    const input=await readFile(new URL(source,import.meta.url),'utf8');
    const output=await readFile(new URL(target,import.meta.url),'utf8');
    assert.ok(output.includes('Source SHA-256: '+createHash('sha256').update(input).digest('hex')));
  }
});

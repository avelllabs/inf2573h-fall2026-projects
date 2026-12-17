import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { moduleUrl, mobileModule } from './helpers/workout-modules.mjs';
const { badgeArt, treasureArt, BADGES } = await import(moduleUrl(readFileSync(new URL('../src/lib/badge-art.js', import.meta.url), 'utf8')));
const { workoutMilestones } = await import(mobileModule('src/lib/workout-milestones.ts'));

test('every native milestone has the approved unique design and matching engraving', () => {
  assert.deepEqual(workoutMilestones.map(b=>[b.id,b.goal,b.metric]),BADGES.map(b=>[b.id,b.target,b.metric]));
  const silhouettes = new Set();
  for (const badge of workoutMilestones) {
    for (const locked of [false,true]) for (const reverse of [false,true]) {
      const xml = badgeArt(badge,{locked,reverse,uid:'synthetic',size:190});
      assert.ok(!/undefined|NaN|Infinity/.test(xml),badge.id);
      const definitions=[...xml.matchAll(/ id="([^"]+)"/g)].map(m=>m[1]);
      assert.equal(new Set(definitions).size,definitions.length);
      for (const [,ref] of xml.matchAll(/url\(#([^)]+)\)/g)) assert.ok(definitions.includes(ref),`${badge.id}: ${ref}`);
      assert.match(xml,new RegExp(`>${badge.goal}</text>`));
      silhouettes.add(xml.match(/<clipPath[^>]*><path d="([^"]+)"/)[1]);
    }
  }
  assert.ok(silhouettes.size>=20,`Distinct silhouettes: ${silhouettes.size}`);
  for (const open of [false,true]) assert.ok(!/undefined|NaN|Infinity/.test(treasureArt({open})));
});

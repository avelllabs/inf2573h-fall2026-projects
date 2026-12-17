import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Buffer } from 'node:buffer';
import ts from 'typescript';
const source = fs.readFileSync(new URL('../src/lib/motion-playback.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } });
const { createMotionPlayback } = await import('data:text/javascript;base64,' + Buffer.from(outputText).toString('base64'));

test('multiple plan guides share one animation and closing it does not restart an older guide', () => {
  const playback = createMotionPlayback();
  const a = Symbol('saved plan'), b = Symbol('second guide');
  let updates = 0;
  const unsubscribe = playback.subscribe(() => updates++);
  playback.claim(a);
  assert(playback.isActive(a));
  playback.claim(b);
  assert(!playback.isActive(a));
  assert(playback.isActive(b));
  playback.release(a);
  assert(playback.isActive(b));
  playback.release(b);
  assert(!playback.isActive(a));
  assert(!playback.isActive(b));
  assert.equal(updates, 3);
  unsubscribe();
  playback.claim(a);
  assert.equal(updates, 3);
});

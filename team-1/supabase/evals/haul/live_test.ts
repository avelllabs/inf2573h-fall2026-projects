import { assertEquals } from 'jsr:@std/assert@1';
import { liveCase, needsReview, type LiveLabel } from './live.ts';

const LABEL: LiveLabel = {
  kept: [
    { name: 'Greek yogurt', category: 'dairy', storage: 'fridge', original: { name: 'Yogurt', category: 'dairy' } },
    { name: 'Hummus', category: 'condiment', storage: 'fridge', original: null },
  ],
  skipped: [
    { name: 'Bananas', category: 'produce', storage: 'counter', outOfFridge: true, swiped: false },
    { name: 'Shopping bag', category: 'other', storage: 'fridge', outOfFridge: false, swiped: false },
    { name: 'Rice', category: 'other', storage: 'pantry', outOfFridge: true, swiped: true },
  ],
};

Deno.test('saved items and untouched counter/pantry items are the answer; the rest are wrong guesses', () => {
  const c = liveCase('s1', LABEL);
  assertEquals(c.lines.filter((l) => l.expect).map((l) => l.print), ['Greek yogurt', 'Hummus', 'Bananas']);
  assertEquals(c.lines.filter((l) => !l.expect).map((l) => l.print), ['Shopping bag', 'Rice']);
  assertEquals(c.lines[0].expect?.storage, undefined);
});

Deno.test('flags scans where the person changed a lot', () => {
  assertEquals(needsReview(LABEL), true);
  const clean: LiveLabel = { kept: [{ name: 'Milk', category: 'dairy', storage: 'fridge', original: { name: 'Milk', category: 'dairy' } }], skipped: [] };
  assertEquals(needsReview(clean), false);
});

import { expect, test } from 'bun:test';

const cat = await import('../src/lib/nudgeCategories.ts');
const samples = (await import('../src/lib/nudgeSamples.ts')).sampleNudges();

test('category ids are legal and every nudge with buttons has a registered set', () => {
  const registered = new Map(cat.allCategories().map((c) => [c.identifier, c]));
  for (const { spec } of samples) {
    const c = cat.categoryFor(spec);
    if (!spec.actions.length) { expect(c).toBeNull(); continue; }
    expect(c.identifier).toMatch(/^[A-Za-z0-9_]+$/); // no ':' or '-'
    expect(registered.has(c.identifier)).toBe(true);
    expect(c.actions.map((a) => a.identifier)).toEqual(spec.actions.map((a) => a.id));
    expect(c.actions.map((a) => a.buttonTitle)).toEqual(spec.actions.map((a) => a.label));
  }
});

test('buttons that only dismiss do not open the app', () => {
  const c = cat.categoryFor({ actions: [{ id: 'cook', label: 'Cook it' }, { id: 'not_tonight', label: 'Not tonight' }] });
  expect(c.actions.map((a) => a.options.opensAppToForeground)).toEqual([true, false]);
});

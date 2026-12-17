import { describe, expect, it } from 'vitest';
import { applyFix, hearingVocab, pauseFor, suggestFix, validChanges } from '../src/lib/hearing-fix';

const vocab = hearingVocab(['Product design', 'UX research', 'Shopify', 'Priya Shah', 'Data & AI']);

describe('suggestFix', () => {
  it('catches "park designer" for "product designer"', () => {
    const fix = suggestFix('I want to be a park designer at a startup', vocab);
    expect(fix?.changes[0]).toEqual({ from: 'park designer', to: 'product designer' });
    expect(fix?.text).toBe('I want to be a product designer at a startup');
  });
  it('leaves correct speech alone', () => {
    expect(suggestFix('I study product design and UX research', vocab)).toBeNull();
    expect(suggestFix('I went to the park with my dog yesterday', vocab)).toBeNull();
    expect(suggestFix('Thanks so much for meeting with me today', vocab)).toBeNull();
  });
  it('catches a near-miss name', () => {
    expect(suggestFix('I interned at Shopfy last summer', vocab)?.changes[0].to).toBe('Shopify');
  });
});

describe('helpers', () => {
  it('waits longer mid-thought', () => {
    expect(pauseFor('I worked on a project and')).toBeGreaterThan(
      pauseFor('I worked on a project.'),
    );
  });
  it('drops AI changes that are not in the text', () => {
    expect(
      validChanges('park designer', [
        { from: 'nope', to: 'x' },
        { from: 'park designer', to: 'product designer' },
      ]),
    ).toHaveLength(1);
    expect(applyFix('a park designer.', [{ from: 'park designer', to: 'product designer' }])).toBe(
      'a product designer.',
    );
  });
});

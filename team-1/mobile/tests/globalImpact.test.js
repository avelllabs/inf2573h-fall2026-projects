import { expect, test } from 'bun:test';

const { communityMilestone } = await import('../src/lib/globalImpact.ts');

test('milestones step up as the total grows', () => {
  expect(communityMilestone(0)).toEqual({ reached: null, next: 50, toGo: 50, progress: 0 });
  expect(communityMilestone(62)).toMatchObject({ reached: 50, next: 100, toGo: 38 });
  expect(communityMilestone(62).progress).toBeCloseTo(0.24);
  expect(communityMilestone(100)).toMatchObject({ reached: 100, next: 250, toGo: 150, progress: 0 });
});

test('past the last listed milestone it keeps going in steps of 100,000', () => {
  expect(communityMilestone(150000)).toMatchObject({ reached: 100000, next: 200000 });
});

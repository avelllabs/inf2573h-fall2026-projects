import { expect, test } from 'bun:test';

const { badgeTitle, computeAchievements, tierKeys, tierTitle } = await import('../src/lib/badges.ts');

const t = (y, m, d, h = 12) => new Date(y, m - 1, d, h);
const now = t(2026, 11, 15);
const base = (over = {}) => ({ now, used: [], tossed: [], questCount: 0, streakDays: 0, receiptAdds: 0, teamWeeks: 0, ...over });
const use = (at, daysLeft, category = 'produce', xp = 15) => ({ at, daysLeft, category, xp });
const find = (list, id) => list.find((a) => a.id === id);

test('late uses never count, on-time and unknown-date uses do', () => {
  const used = [use(t(2026, 11, 10), -1, 'produce', 2), use(t(2026, 11, 11), 0, 'produce', 20), use(t(2026, 11, 12), null, 'dairy', 20)];
  const a = computeAchievements(base({ used }));
  expect(find(a, 'saver').value).toBe(2);
  expect(find(a, 'first').value).toBe(2); // last day, plus an old event with 20 XP
  expect(find(a, 'first').tier).toBe(1);
  expect(find(a, 'first').next).toBe(10);
});

test('tiers climb bronze, silver, gold and stop at the top', () => {
  const used = Array.from({ length: 50 }, (_, i) => use(t(2026, 10, 1 + (i % 28)), 0, 'produce', 20));
  const first = find(computeAchievements(base({ used })), 'first');
  expect(first.tier).toBe(3);
  expect(first.tierName).toBe('GOLD');
  expect(first.next).toBeNull();
});

test('planner counts food used before the use-soon window', () => {
  const a = computeAchievements(base({ used: [use(now, 3), use(now, 5), use(now, 2), use(now, 0)] }));
  expect(find(a, 'planner').value).toBe(2);
});

test('best streak comes from consecutive days in the log', () => {
  const used = [t(2026, 11, 1), t(2026, 11, 2), t(2026, 11, 3), t(2026, 11, 5)].map((d) => use(d, 1));
  expect(find(computeAchievements(base({ used })), 'streak').value).toBe(3);
});

test('zero-waste weeks need 5 in-time uses, no tosses, and a finished week', () => {
  const week1 = [3, 4, 5, 6, 7].map((d) => use(t(2026, 11, d), 1)); // Mon Nov 2 week
  const week2 = [9, 10, 11, 12, 13].map((d) => use(t(2026, 11, d), 1));
  const thisWeek = [16].map((d) => use(t(2026, 11, d), 1));
  const a = computeAchievements(base({ used: [...week1, ...week2, ...thisWeek], tossed: [{ at: t(2026, 11, 10) }] }));
  expect(find(a, 'zero').value).toBe(1);
});

test('the November badge is only available in November unless already earned', () => {
  const october = base({ now: t(2026, 10, 20) });
  expect(find(computeAchievements(october), 'november').available).toBe(false);
  expect(find(computeAchievements(base()), 'november').available).toBe(true);
});

test('tier keys announce each tier once', () => {
  const used = Array.from({ length: 10 }, () => use(now, 0, 'produce', 20));
  const keys = tierKeys(computeAchievements(base({ used })));
  expect(keys).toContain('first:1');
  expect(keys).toContain('first:2');
  expect(keys).not.toContain('first:3');
});

test('badge and tier names read naturally in sentences', () => {
  expect(badgeTitle('WEEK OF FLAME')).toBe('Week of Flame');
  expect(badgeTitle('NO-WASTE NOVEMBER')).toBe('No-Waste November');
  expect(tierTitle(3)).toBe('Gold');
});

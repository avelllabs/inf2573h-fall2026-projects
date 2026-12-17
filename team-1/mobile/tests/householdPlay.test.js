import { expect, test } from 'bun:test';

const { weeklyGoal, weeklyMvp, roommateStreak } = await import('../src/lib/householdPlay.ts');

const t = (y, m, d, h = 12) => new Date(y, m - 1, d, h).toISOString();
const now = new Date(2026, 10, 15, 18); // Sunday
const ev = (userId, at, kind = 'used', xp = 15) => ({ userId, createdAt: at, kind, xp });

test('the goal scales with members and skips late or half uses', () => {
  const events = [ev('a', t(2026, 11, 10)), ev('b', t(2026, 11, 11)), ev('a', t(2026, 11, 12), 'used', 2), ev('b', t(2026, 11, 12), 'half', 5), ev('a', t(2026, 11, 4))];
  const g = weeklyGoal(events, 2, now);
  expect(g.target).toBe(20);
  expect(g.done).toBe(2);
  expect(g.reached).toBe(false);
});

test('MVP needs two people and a clear leader', () => {
  expect(weeklyMvp(new Map([['a', 3]]), 1)).toBeNull();
  expect(weeklyMvp(new Map([['a', 3], ['b', 3]]), 2)).toBeNull();
  expect(weeklyMvp(new Map([['a', 4], ['b', 3]]), 2)).toEqual({ userId: 'a', count: 4 });
});

test('roommate streak counts days both used food, ending today or yesterday', () => {
  const days = [12, 13, 14];
  const events = days.flatMap((d) => [ev('me', t(2026, 11, d)), ev('them', t(2026, 11, d))]);
  expect(roommateStreak(events, 'me', 'them', now)).toBe(3);
  expect(roommateStreak([...events, ev('me', t(2026, 11, 15))], 'me', 'them', now)).toBe(3);
  expect(roommateStreak([ev('me', t(2026, 11, 14))], 'me', 'them', now)).toBe(0);
});

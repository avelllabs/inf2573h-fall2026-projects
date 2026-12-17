import { dayKey, startOfWeek } from '@/lib/gamification';

// Household play: one shared weekly goal, a soft "MVP" shout-out and roommate streaks.
// Built from the household's recent events, so it needs no extra tables. Late uses (2 XP) and
// half-used items don't count, matching the badges.

export interface PlayEvent {
  userId: string;
  kind: 'used' | 'tossed' | 'half';
  xp: number;
  createdAt: string;
}

export const GOAL_PER_MEMBER = 10;

const countsForGoal = (e: PlayEvent) => e.kind === 'used' && e.xp > 2;

export function weeklyGoal<T extends PlayEvent>(events: T[], memberCount: number, now = new Date()) {
  const target = GOAL_PER_MEMBER * Math.max(1, memberCount);
  const weekStart = startOfWeek(now).getTime();
  const lastWeekStart = weekStart - 7 * 86400000;
  const thisWeek = events.filter((e) => countsForGoal(e) && new Date(e.createdAt).getTime() >= weekStart);
  const lastWeek = events.filter((e) => {
    const t = new Date(e.createdAt).getTime();
    return countsForGoal(e) && t >= lastWeekStart && t < weekStart;
  });
  const byMember = new Map<string, number>();
  for (const e of thisWeek) byMember.set(e.userId, (byMember.get(e.userId) ?? 0) + 1);
  return {
    target,
    done: thisWeek.length,
    reached: thisWeek.length >= target,
    lastWeekReached: lastWeek.length >= target,
    weekKey: dayKey(new Date(weekStart)),
    lastWeekKey: dayKey(new Date(lastWeekStart)),
    byMember,
    thisWeek, // the uses that count, newest first as given
  };
}

// Only a shout-out for the top member; nobody is ranked last. Needs two or more people and a clear leader.
export function weeklyMvp(byMember: Map<string, number>, memberCount: number): { userId: string; count: number } | null {
  if (memberCount < 2) return null;
  const sorted = [...byMember.entries()].sort((a, b) => b[1] - a[1]);
  if (!sorted.length || sorted[0][1] === 0 || (sorted[1] && sorted[1][1] === sorted[0][1])) return null;
  return { userId: sorted[0][0], count: sorted[0][1] };
}

// Days in a row (ending today, or yesterday if today isn't done yet) on which both people used food in time.
export function roommateStreak(events: PlayEvent[], me: string, them: string, now = new Date()): number {
  const daysFor = (id: string) => new Set(events.filter((e) => e.userId === id && countsForGoal(e)).map((e) => dayKey(new Date(e.createdAt))));
  const mine = daysFor(me);
  const theirs = daysFor(them);
  const both = (d: Date) => mine.has(dayKey(d)) && theirs.has(dayKey(d));
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (!both(day)) day.setDate(day.getDate() - 1);
  let streak = 0;
  while (both(day)) {
    streak++;
    day.setDate(day.getDate() - 1);
  }
  return streak;
}

import { dayKey, startOfWeek, USE_SOON_DAYS } from '@/lib/gamification';
import { themedConst } from '@/theme/active';
import { colors } from '@/theme/colors';
import { FoodCategory } from '@/types/fridge';

// Achievements: badges with bronze, silver and gold tiers, grouped so people can see what they have and
// what's next. Everything counts food used IN TIME (on or before its date), never plain "Used it" taps,
// so badges can't be farmed by logging late or tossed food.

export type BadgeGroup = 'rescue' | 'habits' | 'kitchen' | 'team' | 'seasonal';

export const GROUPS: { id: BadgeGroup; label: string }[] = [
  { id: 'rescue', label: 'Rescues' },
  { id: 'habits', label: 'Habits' },
  { id: 'kitchen', label: 'Kitchen' },
  { id: 'team', label: 'Household' },
  { id: 'seasonal', label: 'Seasonal' },
];

export const TIER_NAMES = ['LOCKED', 'BRONZE', 'SILVER', 'GOLD'] as const;
export const TIER_COLORS = ['#D9CDB8', '#D9894A', '#9AA3B0', '#F2B705'] as const;

export interface AchievementStats {
  now: Date;
  used: { category: FoodCategory; xp: number; at: Date; daysLeft: number | null }[];
  tossed: { at: Date }[];
  questCount: number;
  streakDays: number;
  receiptAdds: number;
  teamWeeks: number;
}

interface Derived {
  inTime: AchievementStats['used'];
  lastDay: number;
  planned: number;
  dairy: number;
  categories: number;
  bestStreak: number;
  zeroWeeks: number;
  november: number;
}

interface BadgeDef {
  id: string;
  name: string;
  group: BadgeGroup;
  iconCategory: FoodCategory;
  iconName: string;
  tone: string;
  targets: number[]; // one per tier, ascending
  unit: string;
  unitOne?: string; // when the count is 1
  goal: (target: number) => string;
  value: (s: AchievementStats, d: Derived) => number;
  // Seasonal badges can only be worked on while their event is running.
  activeWhen?: (now: Date) => boolean;
  seasonNote?: string;
}

export interface Achievement {
  id: string;
  name: string;
  group: BadgeGroup;
  iconCategory: FoodCategory;
  iconName: string;
  tone: string;
  tier: number; // 0 = locked
  tierCount: number;
  tierName: string;
  value: number;
  next: number | null; // target for the next tier, null at the top
  goal: string; // what the next tier (or the top one) asks for
  earnedLine: string; // what's been done, for share cards
  available: boolean;
  seasonNote?: string;
}

// "WEEK OF FLAME" -> "Week of Flame", for sentences.
export const badgeTitle = (name: string) =>
  name.toLowerCase().replace(/\b\w+/g, (w, i) => (i > 0 && ['of', 'the', 'a'].includes(w) ? w : w[0].toUpperCase() + w.slice(1)));

export const tierTitle = (tier: number) => TIER_NAMES[tier][0] + TIER_NAMES[tier].slice(1).toLowerCase();

const inTime = (u: { daysLeft: number | null }) => u.daysLeft === null || u.daysLeft >= 0;

function longestRun(days: Set<string>): number {
  const sorted = [...days].sort();
  let best = 0;
  let run = 0;
  let prev: Date | null = null;
  for (const key of sorted) {
    const [y, m, d] = key.split('-').map(Number);
    const day = new Date(y, m - 1, d);
    run = prev && Math.round((day.getTime() - prev.getTime()) / 86400000) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = day;
  }
  return best;
}

// Finished weeks (Mon–Sun) with 5+ in-time uses and nothing tossed.
function zeroWasteWeeks(s: AchievementStats): number {
  const thisWeek = startOfWeek(s.now).getTime();
  const used = new Map<number, number>();
  const tossed = new Set<number>();
  for (const u of s.used) if (inTime(u)) used.set(startOfWeek(u.at).getTime(), (used.get(startOfWeek(u.at).getTime()) ?? 0) + 1);
  for (const t of s.tossed) tossed.add(startOfWeek(t.at).getTime());
  let weeks = 0;
  for (const [week, count] of used) if (week < thisWeek && count >= 5 && !tossed.has(week)) weeks++;
  return weeks;
}

const isNovember = (d: Date) => d.getMonth() === 10;

// Built per theme (themedConst) so each badge's tone follows the active theme.
const BADGES: BadgeDef[] = themedConst(() => [
  {
    id: 'first', name: 'LAST-DAY HERO', group: 'rescue', iconCategory: 'produce', iconName: 'apple', tone: colors.mint,
    targets: [1, 10, 50], unit: 'last-day rescues', unitOne: 'last-day rescue', goal: (n) => `Use ${n === 1 ? 'an item' : `${n} items`} on ${n === 1 ? 'its' : 'their'} last day.`,
    value: (_s, d) => d.lastDay,
  },
  {
    id: 'saver', name: 'BIG SAVER', group: 'rescue', iconCategory: 'leftovers', iconName: 'leftovers', tone: colors.yellow,
    targets: [10, 50, 200], unit: 'items used in time', goal: (n) => `Use ${n} items before their date.`,
    value: (_s, d) => d.inTime.length,
  },
  {
    id: 'dairy', name: 'DAIRY DEFENDER', group: 'rescue', iconCategory: 'dairy', iconName: 'milk', tone: colors.sky,
    targets: [5, 25, 75], unit: 'dairy items used in time', goal: (n) => `Use ${n} dairy or cheese items in time.`,
    value: (_s, d) => d.dairy,
  },
  {
    id: 'planner', name: 'PLANNER', group: 'habits', iconCategory: 'bread', iconName: 'bagel', tone: colors.freshBadgeBg,
    targets: [5, 25, 100], unit: 'items used early', goal: (n) => `Use ${n} items before they reach "use soon".`,
    value: (_s, d) => d.planned,
  },
  {
    id: 'streak', name: 'WEEK OF FLAME', group: 'habits', iconCategory: 'produce', iconName: 'spinach', tone: colors.urgentBadgeBg,
    targets: [3, 7, 30], unit: 'day best streak', goal: (n) => `Use food in time ${n} days in a row.`,
    value: (s, d) => Math.max(s.streakDays, d.bestStreak),
  },
  {
    id: 'zero', name: 'ZERO-WASTE WEEK', group: 'habits', iconCategory: 'egg', iconName: 'eggs', tone: colors.freshBadgeBg,
    targets: [1, 4, 12], unit: 'zero-waste weeks', unitOne: 'zero-waste week', goal: (n) => `Finish ${n === 1 ? 'a week' : `${n} weeks`} with 5+ used and nothing tossed.`,
    value: (_s, d) => d.zeroWeeks,
  },
  {
    id: 'explorer', name: 'EXPLORER', group: 'kitchen', iconCategory: 'produce', iconName: 'carrot', tone: colors.expiringBadgeBg,
    targets: [4, 7, 10], unit: 'food types used', goal: (n) => `Use food from ${n} different categories in time.`,
    value: (_s, d) => d.categories,
  },
  {
    id: 'chef', name: 'RESCUE CHEF', group: 'kitchen', iconCategory: 'meat', iconName: 'chicken', tone: colors.expiringBadgeBg,
    targets: [1, 10, 30], unit: 'recipes cooked', unitOne: 'recipe cooked', goal: (n) => `Cook ${n === 1 ? 'a rescue recipe' : `${n} rescue recipes`}.`,
    value: (s) => s.questCount,
  },
  {
    id: 'receipt', name: 'RECEIPT READER', group: 'kitchen', iconCategory: 'produce', iconName: 'berries', tone: colors.accentPink,
    targets: [10, 50, 150], unit: 'items scanned', goal: (n) => `Add ${n} items by scanning receipts.`,
    value: (s) => s.receiptAdds,
  },
  {
    id: 'team', name: 'TEAM PLAYER', group: 'team', iconCategory: 'leftovers', iconName: 'pizza', tone: colors.mint,
    targets: [1, 4, 12], unit: 'household goals reached', unitOne: 'household goal reached', goal: (n) => `Hit your household's weekly goal ${n === 1 ? 'once' : `${n} times`}.`,
    value: (s) => s.teamWeeks,
  },
  {
    id: 'november', name: 'NO-WASTE NOVEMBER', group: 'seasonal', iconCategory: 'produce', iconName: 'pumpkin', tone: colors.urgentBadgeBg,
    targets: [10, 25, 50], unit: 'used in time this November', goal: (n) => `Use ${n} items in time during November.`,
    value: (_s, d) => d.november,
    activeWhen: isNovember, seasonNote: 'November event',
  },
]);

export function computeAchievements(s: AchievementStats): Achievement[] {
  const used = s.used.filter(inTime);
  const d: Derived = {
    inTime: used,
    lastDay: used.filter((u) => u.daysLeft === 0 || (u.daysLeft === null && u.xp >= 20)).length,
    planned: used.filter((u) => u.daysLeft !== null && u.daysLeft > USE_SOON_DAYS).length,
    dairy: used.filter((u) => u.category === 'dairy' || u.category === 'cheese').length,
    categories: new Set(used.map((u) => u.category)).size,
    bestStreak: longestRun(new Set(used.map((u) => dayKey(u.at)))),
    zeroWeeks: zeroWasteWeeks(s),
    november: used.filter((u) => isNovember(u.at) && u.at.getFullYear() === s.now.getFullYear()).length,
  };
  return BADGES.map((b) => {
    const value = b.value(s, d);
    const tier = b.targets.filter((t) => value >= t).length;
    const next = tier < b.targets.length ? b.targets[tier] : null;
    const reached = tier > 0 ? b.targets[tier - 1] : b.targets[0];
    return {
      id: b.id,
      name: b.name,
      group: b.group,
      iconCategory: b.iconCategory,
      iconName: b.iconName,
      tone: b.tone,
      tier,
      tierCount: b.targets.length,
      tierName: b.targets.length === 1 ? (tier ? 'EARNED' : 'LOCKED') : TIER_NAMES[tier],
      value,
      next,
      goal: b.goal(next ?? b.targets[b.targets.length - 1]),
      earnedLine: `${reached} ${reached === 1 && b.unitOne ? b.unitOne : b.unit}`,
      available: b.activeWhen ? b.activeWhen(s.now) || tier > 0 : true,
      seasonNote: b.seasonNote,
    };
  });
}

// One key per tier reached, so each new tier is announced exactly once.
export function tierKeys(list: Achievement[]): string[] {
  return list.flatMap((a) => Array.from({ length: a.tier }, (_, i) => `${a.id}:${i + 1}`));
}

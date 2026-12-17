import recipeCatalogue from '../data/recipeCatalogue.json';
import { colors } from '@/theme/colors';
import { daysUntil, FoodCategory, FridgeItem } from '@/types/fridge';

// ---------- Levels & XP (must mirror private.award_xp / item_events_before_insert in Supabase) ----------

export function levelStartXp(level: number): number {
  return 25 * level * (level - 1);
}

export function levelProgress(xp: number, level: number) {
  const start = levelStartXp(level);
  const next = levelStartXp(level + 1);
  return { into: xp - start, span: next - start, toNext: Math.max(0, next - xp), nextAt: next };
}

// How a "Used it" counts, by days left when it was eaten. The use-soon window is 2 days or less.
export type UseTier = 'rescued' | 'saved' | 'late';
export const USE_SOON_DAYS = 2;

export function tierFor(daysLeft: number): UseTier {
  if (daysLeft < 0) return 'late';
  return daysLeft <= USE_SOON_DAYS ? 'rescued' : 'saved';
}

export function rescueXp(daysLeft: number): number {
  if (daysLeft < 0) return 2;
  if (daysLeft === 0) return 20;
  if (daysLeft <= USE_SOON_DAYS) return 15;
  return 5;
}

export const HALF_LEFT_XP = 5;
export const QUEST_BONUS_XP = 25;
export const DAILY_QUEST_TARGET = 3;

export function isAtRisk(item: FridgeItem): boolean {
  return daysUntil(item.expiryDate) <= 1;
}

// ---------- Buddy ----------

export type BuddyStage = 'seed' | 'sprout' | 'leafy' | 'bloom';

export const STAGES: { id: BuddyStage; label: string; fromLevel: number }[] = [
  { id: 'seed', label: 'SEED', fromLevel: 1 },
  { id: 'sprout', label: 'SPROUT', fromLevel: 2 },
  { id: 'leafy', label: 'LEAFY', fromLevel: 5 },
  { id: 'bloom', label: 'BLOOM', fromLevel: 10 },
];

export function buddyStage(level: number): BuddyStage {
  let stage: BuddyStage = 'seed';
  for (const s of STAGES) if (level >= s.fromLevel) stage = s.id;
  return stage;
}

export function nextStage(level: number) {
  return STAGES.find((s) => s.fromLevel > level) ?? null;
}

// ---------- Dates ----------

export function startOfWeek(date = new Date()): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const offset = (d.getDay() + 6) % 7; // Monday = 0
  d.setDate(d.getDate() - offset);
  return d;
}

export function startOfToday(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

export function dayKey(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function shortDate(date: Date): string {
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }).toUpperCase();
}

// ---------- Freshness tips (USDA-style guidance; estimates, not safety advice) ----------

export const FRESHNESS_TIPS: Record<FoodCategory, { label: string; tips: [string, string][] }> = {
  dairy: { label: 'DAIRY', tips: [['Look', 'no mold, pink or yellow spots'], ['Smell', 'sharply sour or off means toss'], ['Texture', 'lumpy milk or slimy tubs are done']] },
  cheese: { label: 'CHEESE', tips: [['Hard cheese', 'cut 1 inch around and below small mold spots'], ['Soft cheese', 'any mold means toss'], ['Smell', 'ammonia-like means toss']] },
  produce: { label: 'PRODUCE', tips: [['Look', 'mold or mushy patches mean toss'], ['Smell', 'fermented or sour means toss'], ['Texture', 'slimy leaves are done; limp ones can be cooked']] },
  meat: { label: 'MEAT', tips: [['Smell', 'sour or ammonia means toss'], ['Texture', 'sticky or slimy means toss'], ['Color', 'gray or green patches mean toss']] },
  bread: { label: 'BREAD', tips: [['Look', 'any mold means toss the whole loaf'], ['Stale', 'dry but mold-free is great toasted'], ['Store', 'freeze slices to make it last']] },
  egg: { label: 'EGGS', tips: [['Shell', 'cracked or slimy shells mean toss'], ['Smell', 'a sulfur smell when cracked means toss'], ['Cook', 'cook until whites and yolks are firm']] },
  beverage: { label: 'DRINKS', tips: [['Look', 'cloudiness or mold means toss'], ['Smell', 'sour or yeasty means toss'], ['Fizz', 'unexpected fizz in juice means toss']] },
  condiment: { label: 'CONDIMENTS', tips: [['Look', 'separation is fine; mold is not'], ['Smell', 'off or rancid means toss'], ['Store', 'keep opened jars cold']] },
  leftovers: { label: 'LEFTOVERS', tips: [['Rule of thumb', 'eat within 3 to 4 days'], ['Look', 'mold anywhere means toss'], ['Reheat', 'until steaming hot all the way through']] },
  other: { label: 'FOOD', tips: [['Look', 'mold or discoloration means toss'], ['Smell', 'trust your nose'], ['Doubt', 'when in doubt, throw it out']] },
};

// ---------- Quests (recipes ranked by what's about to expire) ----------

export interface QuestNeed {
  label: string;
  categories?: FoodCategory[];
  keywords?: string[];
}

export interface QuestDef {
  id: string;
  title: string;
  minutes: number;
  difficulty: string;
  tone: string;
  needs: QuestNeed[];
  pantry: string[];
  steps: string[];
}

// Shared with Smart Reminders so recipe IDs, ingredient rules and instructions agree.
export const QUESTS: QuestDef[] = (recipeCatalogue as (Omit<QuestDef, 'tone'> & { tone: keyof typeof colors })[])
  .map((recipe) => ({ ...recipe, tone: colors[recipe.tone] }));

function matches(item: FridgeItem, need: QuestNeed): boolean {
  const name = item.name.toLowerCase();
  if (need.keywords?.some((k) => name.includes(k))) return true;
  return need.categories?.includes(item.category) ?? false;
}

export interface QuestMatch {
  quest: QuestDef;
  items: FridgeItem[];
  missing: string[];
  atRiskCount: number;
}

// Picks the most urgent fridge item for each ingredient; quests need at least 2 ingredients on hand.
export function matchQuests(items: FridgeItem[], defs: QuestDef[] = QUESTS): QuestMatch[] {
  const byUrgency = [...items].sort((a, b) => daysUntil(a.expiryDate) - daysUntil(b.expiryDate));
  return defs.map((quest) => {
    const used = new Set<string>();
    const picked: FridgeItem[] = [];
    const missing: string[] = [];
    for (const need of quest.needs) {
      const found = byUrgency.find((i) => !used.has(i.id) && matches(i, need));
      if (found) {
        used.add(found.id);
        picked.push(found);
      } else {
        missing.push(need.label);
      }
    }
    const atRiskCount = picked.filter((i) => daysUntil(i.expiryDate) <= 3).length;
    return { quest, items: picked, missing, atRiskCount };
  })
    .filter((m) => m.items.length >= 2)
    .sort(bySaves);
}

// Recipes that save the most food come first; ties go to the one rescuing more at-risk items.
export function bySaves(a: QuestMatch, b: QuestMatch): number {
  return b.items.length - a.items.length || b.atRiskCount - a.atRiskCount;
}

export function bossTip(item: FridgeItem): string {
  const tips: Record<FoodCategory, string> = {
    dairy: 'Coffee, pancakes or a creamy sauce',
    cheese: 'Melt it into a toastie or pasta',
    produce: 'Blend, roast or toss it in a stir fry',
    meat: 'Cook it tonight, or freeze it now',
    bread: 'Toast, croutons or French toast',
    egg: 'Frittata, fried rice or a scramble',
    beverage: 'Smoothie base or popsicles',
    condiment: 'Dressing, marinade or a dip',
    leftovers: 'Lunch tomorrow, or freeze a portion',
    other: 'Find it a dish tonight',
  };
  return tips[item.category];
}

// ---------- Streak ----------

export type StreakState = 'safe' | 'at_risk' | 'saver' | 'broken' | 'none';

export interface StreakStatus {
  state: StreakState;
  days: number;
  savers: number;
}

// Mirrors the server's streak rule (item_events_after_insert), which counts days in UTC:
// a rescue yesterday keeps the streak going today; missing one day is covered by a freeze.
export function streakStatus(progress: { streakDays: number; streakFreezes: number; lastRescueDate: string | null } | null): StreakStatus {
  const savers = progress?.streakFreezes ?? 0;
  const days = progress?.streakDays ?? 0;
  const last = progress?.lastRescueDate;
  if (!last || days === 0) return { state: 'none', days: 0, savers };
  const utcDay = (offset: number) => new Date(Date.now() - offset * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  if (last === utcDay(0)) return { state: 'safe', days, savers };
  if (last === utcDay(1)) return { state: 'at_risk', days, savers };
  if (last === utcDay(2) && savers > 0) return { state: 'saver', days, savers };
  return { state: 'broken', days: 0, savers };
}

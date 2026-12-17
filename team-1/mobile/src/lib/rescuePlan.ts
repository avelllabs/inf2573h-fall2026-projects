import { rescueXp } from '@/lib/gamification';
import { dayKey } from '@/lib/nudgePlan';
import { themeArtKey } from '@/lib/themeArt';
import type { ThemeId } from '@/theme/themes';
import { daysUntil, type FoodCategory, type FridgeItem, type ItemOutcome } from '@/types/fridge';

// Pure rules for Tonight's rescue, the Live Activity shown from reminder time until midnight.
// tonightRescue.ts applies them; the widget lives in targets/rescue.

export const RESCUE_MAX_ITEMS = 3;

export type RescueStatus = 'pending' | 'used' | 'tossed';
// `category` lets the picture be redrawn when the theme changes; `theme` picks the widget's look.
export interface RescueItem { id: string; name: string; sprite: string; xp: number; daysLeft: number; status: RescueStatus; category?: FoodCategory }
// selected: the item picked on the Lock Screen, so its buttons act on it; set by the widget.
export interface RescueState { items: RescueItem[]; endsAt: number; streak: number; theme?: ThemeId; selected?: string }
export type RescueArt = (category: FoodCategory, name: string) => string;

// Picture names in the widget's asset catalog: pixel sprites as before, Paper and Play prints with a
// prefix (Paper Dark shares Paper's prints). See scripts/live-activity-sprites.mjs.
export function rescueArt(theme: ThemeId, pixelSprite: RescueArt): RescueArt {
  if (theme === 'pixel') return pixelSprite;
  const prefix = theme === 'play' ? 'play' : 'paper';
  return (category, name) => `${prefix}-${themeArtKey(category, name)}`;
}

// Redraws a running activity in another theme. Activities started before items carried a category
// fall back to matching on the name.
export function retheme(state: RescueState, theme: ThemeId, art: RescueArt): RescueState {
  return { ...state, theme, items: state.items.map((item) => ({ ...item, sprite: art(item.category ?? 'other', item.name) })) };
}

export function nextMidnight(now: Date): number {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
}

// Starts once a day, at or after the chosen reminder time, when food is best by today or tomorrow.
export function shouldStart(input: { now: Date; hour: number; minute: number; startedOn: string | null; candidates: number }): boolean {
  const { now, hour, minute, startedOn, candidates } = input;
  if (candidates === 0 || startedOn === dayKey(now)) return false;
  return now.getHours() * 60 + now.getMinutes() >= hour * 60 + minute;
}

// Tonight's rescue covers food due today or tomorrow; the preview reaches further so it can show real food.
export function rescueCandidates(items: FridgeItem[], now: Date, sprite: RescueArt, withinDays = 1): RescueItem[] {
  return items
    .map((item) => ({ item, days: daysUntil(item.expiryDate, now) }))
    .filter(({ days }) => days >= 0 && days <= withinDays)
    .sort((a, b) => a.days - b.days || a.item.expiryDate.localeCompare(b.item.expiryDate) || a.item.name.localeCompare(b.item.name))
    .slice(0, RESCUE_MAX_ITEMS)
    .map(({ item, days }) => ({ id: item.id, name: item.name, sprite: sprite(item.category, item.name), xp: rescueXp(days), daysLeft: days, status: 'pending' as const, category: item.category }));
}

// Items handled in the app since the activity started leave the fridge; the log says how.
export function reconcile(state: RescueState, items: FridgeItem[], log: { name: string; outcome: ItemOutcome; decidedDate: string }[], today: string): RescueState {
  const inFridge = new Set(items.map((i) => i.id));
  return {
    ...state,
    items: state.items.map((item) => {
      if (item.status !== 'pending' || inFridge.has(item.id)) return item;
      const entry = log.find((l) => l.name === item.name && dayKey(new Date(l.decidedDate)) === today);
      return { ...item, status: entry?.outcome === 'tossed' ? 'tossed' : 'used' };
    }),
  };
}

export const isFinished = (state: RescueState) => !state.items.some((i) => i.status === 'pending');

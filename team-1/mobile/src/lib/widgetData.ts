import { goodUntil, plainName, urgencyOf, type FoodRef, type StripIngredient, type Urgency } from '@/lib/nudgeCopy';
import { bestRecipeIdea } from '@/lib/recipeIdeas';
import { shoppingModeOn, type ShoppingModeState } from '@/lib/shoppingMode';
import { daysUntil, type FoodCategory, type FridgeItem } from '@/types/fridge';

// What each home-screen widget shows, worked out from the fridge. Pure: the same function feeds the
// in-app widget previews now and the native widgets later. Widgets have no buttons, so these models
// are only facts.

export interface WidgetFood { id: string; name: string; category: FoodCategory; daysLeft: number; urgency: Urgency }

export interface UseTodayModel { food: WidgetFood; dueCount: number; line: string }
export interface CookModel { dish: string; dishFood: FoodRef; ingredients: StripIngredient[]; missing: number; tag: string; note: string }
export interface WeekDay { label: string; date: number; today: boolean; foods: WidgetFood[]; tone: Urgency | null }
export interface WeekModel { days: WeekDay[]; total: number }
export interface PastRow { food: WidgetFood; label: string }
export interface PastModel { rows: PastRow[]; total: number }
export interface ShopRow { food: FoodRef; sub: string }
export interface ShopModel { skip: ShopRow[]; get: ShopRow[]; tag: 'SHOPPING MODE' | 'GROCERY DAY' }
export interface CalmModel { next: string | null }
export interface ToggleModel { on: boolean; toGet: number }
export interface WidgetModels {
  use: UseTodayModel | null; // null when nothing is due: the calm widget takes its place
  cook: CookModel | null;
  week: WeekModel;
  past: PastModel | null;
  shop: ShopModel;
  calm: CalmModel;
  toggle: ToggleModel;
}

export const USE_SOON_DAYS = 2; // the same "use soon" line as the fridge itself
const LOW = 0.3; // amountLeft at or below this counts as running low
const SHOP_ROWS = 4;

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const food = (item: FridgeItem, now: Date): WidgetFood => {
  const daysLeft = daysUntil(item.expiryDate, now);
  return { id: item.id, name: item.name, category: item.category, daysLeft, urgency: urgencyOf(daysLeft) };
};
const byDate = (a: WidgetFood, b: WidgetFood) => a.daysLeft - b.daysLeft || a.name.localeCompare(b.name);
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

export function dueToday(items: FridgeItem[], now: Date): UseTodayModel | null {
  const due = items.map((i) => food(i, now)).filter((f) => f.daysLeft >= 0 && f.daysLeft <= USE_SOON_DAYS).sort(byDate);
  if (!due.length) return null;
  return { food: due[0], dueCount: due.length, line: goodUntil(due[0].daysLeft) };
}

export function cookTonight(items: FridgeItem[], now: Date): CookModel | null {
  const idea = bestRecipeIdea(items, now);
  if (!idea) return null;
  const missing = idea.missing.length;
  return {
    dish: idea.dish, dishFood: idea.dishFood, ingredients: [...idea.have, ...idea.missing], missing,
    tag: missing === 0 ? `USES ${idea.expiringUsed} SOON` : `MISSING ${missing}`,
    note: missing === 0 ? 'You have it all.' : 'Dashed items are missing.',
  };
}

export function thisWeek(items: FridgeItem[], now: Date): WeekModel {
  const foods = items.map((i) => food(i, now)).filter((f) => f.daysLeft >= 0 && f.daysLeft <= 6).sort(byDate);
  const days = Array.from({ length: 7 }, (_, n): WeekDay => {
    const date = addDays(now, n);
    const here = foods.filter((f) => f.daysLeft === n);
    return { label: n === 0 ? 'TODAY' : DAY_NAMES[date.getDay()].toUpperCase(), date: date.getDate(), today: n === 0, foods: here, tone: here[0]?.urgency ?? null };
  });
  return { days, total: foods.length };
}

export function pastDate(items: FridgeItem[], now: Date, rows = 2): PastModel | null {
  const past = items.map((i) => food(i, now)).filter((f) => f.daysLeft < 0).sort((a, b) => b.daysLeft - a.daysLeft || a.name.localeCompare(b.name));
  if (!past.length) return null;
  return {
    total: past.length,
    rows: past.slice(0, rows).map((f) => ({ food: f, label: `PAST ~${-f.daysLeft} ${f.daysLeft === -1 ? 'DAY' : 'DAYS'}` })),
  };
}

// Skip what you have plenty of; get what is low or what tonight's recipe is missing.
export function beforeYouShop(items: FridgeItem[], now: Date, shopping: boolean): ShopModel {
  const seen = new Set<string>();
  const skip: ShopRow[] = [];
  for (const f of items.map((i) => food(i, now)).filter((f) => f.daysLeft >= 3).sort((a, b) => b.daysLeft - a.daysLeft || a.name.localeCompare(b.name))) {
    const key = f.name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    skip.push({ food: { name: f.name, category: f.category }, sub: `~${f.daysLeft} days` });
  }
  const get: ShopRow[] = items
    .filter((i) => i.amountLeft !== undefined && i.amountLeft <= LOW && daysUntil(i.expiryDate, now) >= 0)
    .map((i) => ({ food: { name: i.name, category: i.category }, sub: 'running low' }));
  const idea = bestRecipeIdea(items, now);
  for (const m of idea?.missing ?? []) get.push({ food: m.food, sub: `for ${plainName(idea!.dish)}` });
  return { skip: skip.slice(0, SHOP_ROWS), get: get.slice(0, SHOP_ROWS), tag: shopping ? 'SHOPPING MODE' : 'GROCERY DAY' };
}

// "Next: yogurt Mon" for the all-calm widget.
export function calm(items: FridgeItem[], now: Date): CalmModel {
  const next = items.map((i) => food(i, now)).filter((f) => f.daysLeft >= 0).sort(byDate)[0];
  if (!next) return { next: null };
  const when = next.daysLeft <= 6 ? DAY_NAMES[addDays(now, next.daysLeft).getDay()] : `in ${next.daysLeft} days`;
  return { next: `Next: ${plainName(next.name)} ${when}` };
}

export function buildWidgetModels(items: FridgeItem[], now: Date, shopping: ShoppingModeState): WidgetModels {
  const on = shoppingModeOn(shopping, now);
  const shop = beforeYouShop(items, now, on);
  return {
    use: dueToday(items, now), cook: cookTonight(items, now), week: thisWeek(items, now), past: pastDate(items, now),
    shop, calm: calm(items, now), toggle: { on, toGet: shop.get.length },
  };
}

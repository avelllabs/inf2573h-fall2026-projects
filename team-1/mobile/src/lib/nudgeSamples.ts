import { arriveHomeSpec, arriveStoreSpec, checkInSpec, dinnerSpec, eatSoonSpec, lastDaySpec, leaveStoreSpec, runningLowSpec, shopRecipeSpec, type NudgeSpec } from '@/lib/nudgeCopy';
import { dateAfterDays } from '@/lib/expiry';
import type { FridgeItem } from '@/types/fridge';

// A made-up fridge and one example of every nudge, for the gallery. Dates are relative to "now" so the
// examples always read the same: some due today, some past, some fine.

export function sampleFridge(now: Date = new Date()): FridgeItem[] {
  const item = (id: string, name: string, category: FridgeItem['category'], days: number, extra: Partial<FridgeItem> = {}): FridgeItem => ({
    id, name, category, quantity: '1', addedDate: dateAfterDays(days - 7, now), expiryDate: dateAfterDays(days, now), ...extra,
  });
  return [
    item('cheddar', 'Block cheddar', 'cheese', 0),
    item('hh', 'Half & half', 'dairy', 0),
    item('bananas', 'Bananas', 'produce', 0),
    item('cottage', 'Cottage cheese', 'dairy', 1),
    item('spinach', 'Spinach', 'produce', 1),
    item('oj', 'Orange juice', 'beverage', 2),
    item('yogurt', 'Yogurt', 'dairy', 4),
    item('tomatoes', 'Tomatoes', 'produce', 4),
    item('milk', 'Bagged milk', 'dairy', 5, { amountLeft: 0.25 }),
    item('berries', 'Berries', 'produce', 6),
    item('eggs', 'Eggs', 'egg', 12),
    item('ham', 'Ham slices', 'meat', -1),
    item('grapes', 'Grapes', 'produce', -2),
  ];
}

export interface SampleNudge { n: number; title: string; trigger: string; spec: NudgeSpec }

const f = (name: string, category: FridgeItem['category']) => ({ name, category });

export function sampleNudges(): SampleNudge[] {
  const have = (name: string, category: FridgeItem['category'], urgency: 'soon' | 'fresh') => ({ food: f(name, category), have: true as const, urgency });
  const missing = (name: string) => ({ food: f(name, 'produce'), have: false as const });
  return [
    { n: 1, title: 'Use first, one item', trigger: 'Home. Morning, when one item reaches the final 20% of its shelf life.', spec: eatSoonSpec([{ name: 'Cheddar', category: 'cheese', daysLeft: 0 }]) },
    { n: 2, title: 'Use first, several items', trigger: 'Home. Morning, when two or more items need using.', spec: eatSoonSpec([{ name: 'Cheddar', category: 'cheese', daysLeft: 0 }, { name: 'Spinach', category: 'produce', daysLeft: 1 }, { name: 'Half & half', category: 'dairy', daysLeft: 1 }]) },
    { n: 3, title: 'Dinner idea', trigger: 'Home. About 5 pm, when a recipe uses an expiring item and you have every ingredient.', spec: dinnerSpec({ dish: 'Spinach omelette', dishFood: f('fried egg', 'egg'), have: [have('Spinach', 'produce', 'soon'), have('Eggs', 'egg', 'fresh')], missing: [] }) },
    { n: 4, title: 'Last day', trigger: 'Home. The evening of an item’s last day.', spec: lastDaySpec([{ name: 'Yogurt', category: 'dairy', daysLeft: 0 }]) },
    { n: 5, title: 'Check-in after the date', trigger: 'Home. The morning after an item passes its date.', spec: checkInSpec([{ name: 'Cheddar', category: 'cheese', daysPast: 1 }]) },
    { n: 6, title: 'Arrive home', trigger: 'Home. When you get home in the evening and something is due soon. Needs a location trigger, not built yet.', spec: arriveHomeSpec({ name: 'Spinach', category: 'produce', daysLeft: 1 }) },
    { n: 7, title: 'Arrive at the store', trigger: 'Store. When you arrive, or when Shopping mode is on. Needs a location trigger, not built yet.', spec: arriveStoreSpec([{ name: 'Yogurt', category: 'dairy', daysLeft: 5 }, { name: 'Spinach', category: 'produce', daysLeft: 6 }]) },
    { n: 8, title: 'Shop for a recipe', trigger: 'Store. A recipe that uses an expiring item and is missing a few things. Needs a shopping list, not built yet.', spec: shopRecipeSpec({ dish: 'Tomato pasta', dishFood: f('pasta', 'other'), have: [have('Tomatoes', 'produce', 'soon')], missing: [missing('Basil'), missing('Parmesan')] }) },
    { n: 9, title: 'Running low', trigger: 'Store. A staple you finish quickly was used up. Needs a shopping list, not built yet.', spec: runningLowSpec({ name: 'Milk', category: 'dairy' }) },
    { n: 10, title: 'Leaving the store', trigger: 'Store. Today this is the usual-grocery-day reminder at 6 pm.', spec: leaveStoreSpec() },
  ];
}

import type { FoodCategory } from '@/types/fridge';

// One source for every nudge: the wording, the picture and the buttons. The planner turns a spec
// into a phone notification, the in-app banner draws it, and the gallery shows all of them.
// Rules: facts, not instructions ("Good for ~5 days"); plain words; nothing that guilt-trips.

export type NudgeKind =
  | 'use_one' // morning, one item in its final 20%
  | 'use_many' // morning, several items
  | 'dinner' // a recipe that uses what's expiring
  | 'last_day' // good until today
  | 'check_in' // past its date: used it or tossed it?
  | 'arrive_home' // evening, something due soon
  | 'arrive_store' // what you already have
  | 'shop_recipe' // missing ingredients for a recipe
  | 'running_low' // a staple was used up
  | 'leave_store'; // scan the receipt

export type NudgeContext = 'home' | 'store' | 'recipe';
export type ActionTone = 'go' | 'plain' | 'store';
export type NudgeActionId =
  | 'used' | 'tossed' | 'still_good' | 'snooze' | 'ideas' | 'show' | 'cook' | 'not_tonight'
  | 'check_fridge' | 'shopping_mode' | 'add_to_list' | 'other_recipe' | 'not_now' | 'scan';

export interface NudgeAction { id: NudgeActionId; label: string; tone: ActionTone }
export interface FoodRef { name: string; category: FoodCategory }
export type Urgency = 'today' | 'soon' | 'fresh' | 'past';

export type NudgeArt =
  | { type: 'food'; food: FoodRef; urgency: Urgency; tag?: string }
  | { type: 'stack'; foods: { food: FoodRef; urgency: Urgency }[] }
  | { type: 'basket' }
  | { type: 'house' }
  | { type: 'receipt' };

// have: in your fridge now. Missing items are drawn with a dashed frame.
export interface StripIngredient { food: FoodRef; have: boolean; urgency?: Urgency }

export interface NudgeSpec {
  kind: NudgeKind;
  context: NudgeContext;
  title: string;
  body: string;
  art: NudgeArt;
  strip?: { ingredients: StripIngredient[]; dish?: FoodRef };
  meter?: number; // 1-4 quarters left, for running_low
  actions: NudgeAction[];
  thumb: FoodRef | null; // the picture on a lock-screen notification
  itemIds?: string[]; // fridge items this is about, so a button can open them
}

export const KIND_CONTEXT: Record<NudgeKind, NudgeContext> = {
  use_one: 'home', use_many: 'home', dinner: 'recipe', last_day: 'home', check_in: 'home', arrive_home: 'home',
  arrive_store: 'store', shop_recipe: 'recipe', running_low: 'store', leave_store: 'store',
};
export const KIND_LABEL: Record<NudgeKind, string> = {
  use_one: 'Use first', use_many: 'Use first', dinner: 'Dinner idea', last_day: 'Last day', check_in: 'Check-in',
  arrive_home: 'Arrive home', arrive_store: 'At the store', shop_recipe: 'Shop for a recipe', running_low: 'Running low',
  leave_store: 'Leaving the store',
};

const ACTIONS: Record<NudgeActionId, NudgeAction> = {
  used: { id: 'used', label: 'Used it', tone: 'go' },
  tossed: { id: 'tossed', label: 'Tossed', tone: 'plain' },
  still_good: { id: 'still_good', label: 'Still good', tone: 'plain' },
  snooze: { id: 'snooze', label: 'Snooze', tone: 'plain' },
  ideas: { id: 'ideas', label: 'Ideas', tone: 'plain' },
  show: { id: 'show', label: 'Show me', tone: 'go' },
  cook: { id: 'cook', label: 'Cook it', tone: 'go' },
  not_tonight: { id: 'not_tonight', label: 'Not tonight', tone: 'plain' },
  check_fridge: { id: 'check_fridge', label: 'Check fridge', tone: 'plain' },
  shopping_mode: { id: 'shopping_mode', label: 'Shopping mode', tone: 'store' },
  add_to_list: { id: 'add_to_list', label: 'Add to list', tone: 'go' },
  other_recipe: { id: 'other_recipe', label: 'Other recipe', tone: 'plain' },
  not_now: { id: 'not_now', label: 'Not now', tone: 'plain' },
  scan: { id: 'scan', label: 'Scan groceries', tone: 'go' },
};
const actions = (...ids: NudgeActionId[]) => ids.map((id) => ACTIONS[id]);

/* ---------- small text helpers ---------- */

// "Block cheddar" reads better mid-sentence than "Block Cheddar"; names with capitals later on stay as typed.
export function plainName(name: string): string {
  const n = name.trim();
  const first = n.split(/\s+/)[0] ?? '';
  return first.length > 1 && first[0] === first[0].toUpperCase() && first.slice(1) === first.slice(1).toLowerCase()
    ? n[0].toLowerCase() + n.slice(1)
    : n;
}
const capital = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const isPlural = (name: string) => /[^s]s$/i.test(name.trim()) && !/(hummus|asparagus|couscous)$/i.test(name.trim());

// A, A and B, A, B, C, A, B, C +2
export function listNames(names: string[], max = 3): string {
  const clean = names.map((n) => n.trim()).filter(Boolean);
  const shown = clean.slice(0, max).map((n, i) => (i === 0 ? capital(n) : plainName(n)));
  const rest = clean.length - shown.length;
  const base = shown.length === 2 ? `${shown[0]} and ${shown[1]}` : shown.join(', ');
  return rest > 0 ? `${base} +${rest}` : base;
}

export function urgencyOf(daysLeft: number): Urgency {
  return daysLeft < 0 ? 'past' : daysLeft === 0 ? 'today' : daysLeft <= 2 ? 'soon' : 'fresh';
}

// "~" marks an estimate. Anything that says how long food keeps goes through here.
export function goodUntil(daysLeft: number): string {
  if (daysLeft <= 0) return 'Good until today';
  if (daysLeft === 1) return 'Good until tomorrow';
  return `Good for ~${daysLeft} days`;
}

export interface DueItem { name: string; category: FoodCategory; daysLeft: number }
const ref = (i: { name: string; category: FoodCategory }): FoodRef => ({ name: i.name, category: i.category });

/* ---------- home ---------- */

// Morning: what to use first. One item gets its own banner; several become one.
export function eatSoonSpec(items: DueItem[]): NudgeSpec {
  const sorted = [...items].sort((a, b) => a.daysLeft - b.daysLeft || a.name.localeCompare(b.name));
  const first = sorted[0];
  if (sorted.length === 1) {
    return {
      kind: 'use_one', context: 'home',
      title: `Use your ${plainName(first.name)} ${first.daysLeft <= 0 ? 'today' : 'soon'}`,
      body: `${goodUntil(first.daysLeft)}.`,
      art: { type: 'food', food: ref(first), urgency: urgencyOf(first.daysLeft), tag: first.daysLeft <= 0 ? 'TODAY' : undefined },
      actions: actions('used', 'ideas'), thumb: ref(first),
    };
  }
  return {
    kind: 'use_many', context: 'home',
    title: `${sorted.length} things to use soon`,
    body: `${listNames(sorted.map((i) => i.name))}.`,
    art: { type: 'stack', foods: sorted.slice(0, 3).map((i) => ({ food: ref(i), urgency: urgencyOf(i.daysLeft) })) },
    actions: actions('show'), thumb: ref(sorted[1] ?? first),
  };
}

// Evening of the last day. Skipped when the morning nudge already landed on the same day.
export function lastDaySpec(items: DueItem[]): NudgeSpec {
  const first = items[0];
  const one = items.length === 1;
  return {
    kind: 'last_day', context: 'home',
    title: one ? `Last day: ${plainName(first.name)}` : `Last day: ${listNames(items.map((i) => i.name))}`,
    body: 'Good until tonight.',
    art: one
      ? { type: 'food', food: ref(first), urgency: 'today', tag: 'TODAY' }
      : { type: 'stack', foods: items.slice(0, 3).map((i) => ({ food: ref(i), urgency: 'today' as Urgency })) },
    actions: actions('used', 'snooze'), thumb: ref(first),
  };
}

// The morning after the date. One tap logs the outcome; several items just open the fridge.
export function checkInSpec(items: { name: string; category: FoodCategory; daysPast: number }[]): NudgeSpec {
  const first = items[0];
  if (items.length === 1) {
    const when = first.daysPast <= 1 ? 'yesterday' : `${first.daysPast} days ago`;
    return {
      kind: 'check_in', context: 'home',
      title: `How's the ${plainName(first.name)}?`, body: `Passed its date ${when}.`,
      art: { type: 'food', food: ref(first), urgency: 'past', tag: 'PAST' },
      actions: actions('used', 'tossed', 'still_good'), thumb: ref(first),
    };
  }
  return {
    kind: 'check_in', context: 'home',
    title: `${items.length} things past their date`, body: `${listNames(items.map((i) => i.name))}.`,
    art: { type: 'stack', foods: items.slice(0, 3).map((i) => ({ food: ref(i), urgency: 'past' as Urgency })) },
    actions: actions('check_fridge'), thumb: ref(first),
  };
}

export interface RecipeIdea {
  dish: string; // "Spinach omelette"
  dishFood: FoodRef; // what to draw for the finished dish
  have: StripIngredient[];
  missing: StripIngredient[];
}

// Dinner idea when you have everything; shop_recipe (store) when you don't.
export function dinnerSpec(r: RecipeIdea): NudgeSpec {
  const names = r.have.map((i) => i.food.name);
  const lead = r.have.find((i) => i.urgency === 'soon' || i.urgency === 'today') ?? r.have[0];
  return {
    kind: 'dinner', context: 'recipe',
    title: `Tonight: ${r.dish.toLowerCase()}`, body: `${listNames(names)}. You have it all.`,
    art: { type: 'food', food: lead.food, urgency: lead.urgency ?? 'soon' }, // no day tag: the date belongs to the item, not the dish
    strip: { ingredients: r.have, dish: r.dishFood },
    actions: actions('cook', 'not_tonight'), thumb: r.dishFood,
  };
}

export function arriveHomeSpec(item: DueItem): NudgeSpec {
  const verb = isPlural(item.name) ? 'want' : 'wants';
  return {
    kind: 'arrive_home', context: 'home',
    title: `${capital(plainName(item.name))} ${verb} dinner tonight`, body: `${goodUntil(item.daysLeft)}.`,
    art: { type: 'house' }, actions: actions('show'), thumb: ref(item),
  };
}

/* ---------- store ---------- */

// What you already have, so you don't buy it twice. Says what's true, not what to do.
export function arriveStoreSpec(items: DueItem[]): NudgeSpec {
  const least = Math.min(...items.map((i) => i.daysLeft));
  return {
    kind: 'arrive_store', context: 'store',
    title: `At home: ${plainName(listNames(items.map((i) => i.name), 3))}`,
    body: goodUntil(least),
    art: { type: 'basket' },
    strip: { ingredients: items.slice(0, 4).map((i) => ({ food: ref(i), have: true, urgency: urgencyOf(i.daysLeft) })) },
    actions: actions('check_fridge', 'shopping_mode'), thumb: ref(items[0]),
  };
}

export function shopRecipeSpec(r: RecipeIdea): NudgeSpec {
  const n = r.missing.length;
  const expiring = r.have.filter((i) => i.urgency === 'soon' || i.urgency === 'today').map((i) => i.food.name);
  return {
    kind: 'shop_recipe', context: 'recipe',
    title: `${r.dish}: get ${n} thing${n === 1 ? '' : 's'}`,
    body: `${listNames(r.missing.map((i) => i.food.name))}.${expiring.length ? ` Uses your ${plainName(listNames(expiring))}.` : ''}`,
    art: { type: 'food', food: r.dishFood, urgency: 'fresh' },
    strip: { ingredients: [...r.have, ...r.missing], dish: r.dishFood },
    actions: actions('add_to_list', 'other_recipe'), thumb: r.dishFood,
  };
}

export function runningLowSpec(item: { name: string; category: FoodCategory }): NudgeSpec {
  return {
    kind: 'running_low', context: 'store',
    title: `Running low on ${plainName(item.name)}`, body: 'You used the last of it.',
    art: { type: 'food', food: ref(item), urgency: 'soon' }, meter: 1,
    actions: actions('add_to_list', 'not_now'), thumb: ref(item),
  };
}

export function leaveStoreSpec(): NudgeSpec {
  return {
    kind: 'leave_store', context: 'store',
    title: 'Back from the store?', body: 'Scan your receipt.',
    art: { type: 'receipt' }, actions: actions('scan'), thumb: { name: 'Groceries', category: 'produce' },
  };
}

// What goes in a phone notification's data, and what the in-app banner reads back.
export function encodeSpec(spec: NudgeSpec): string {
  return JSON.stringify(spec);
}
export function decodeSpec(raw: unknown): NudgeSpec | null {
  if (typeof raw !== 'string') return null;
  try {
    const spec = JSON.parse(raw) as NudgeSpec;
    return spec && typeof spec.title === 'string' && typeof spec.body === 'string' && spec.kind in KIND_CONTEXT ? spec : null;
  } catch {
    return null;
  }
}

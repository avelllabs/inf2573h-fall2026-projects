import { CHECK_NUDGE_MIN } from '@/lib/fridgeCheck';
import { checkInSpec, dinnerSpec, encodeSpec, lastDaySpec, leaveStoreSpec, eatSoonSpec, type NudgeSpec } from '@/lib/nudgeCopy';
import { ideaFromReminder } from '@/lib/recipeIdeas';
import { reminderRecipe, type ReminderIngredient } from '@/lib/reminderRecipe';
import type { FoodCategory } from '@/types/fridge';

// Plans every notification FridgePal schedules on the phone. Pure: give it the fridge, the user's
// progress and preferences, and the current time, and it returns what to schedule. The phone
// version of Smart Reminders follows the same rules as the server (supabase/functions/smart-reminders):
// an item alerts once it reaches the final 20% of its shelf life, at the chosen time, once per expiry.

export type NudgeType =
  | 'food' // Smart Reminders: food in its final 20%
  | 'lastday' // good until today: the evening of its last day
  | 'checkin' // the morning after the date: used it, or tossed it?
  | 'streak' // streak about to break
  | 'progress' // one rescue from the next level
  | 'milestone' // a round number of items saved
  | 'activation' // new account, empty fridge
  | 'winback' // hasn't opened the app in a while
  | 'restock' // their usual grocery day
  | 'share' // invite housemates to a shared fridge
  | 'weekly' // weekly look back
  | 'tip' // first-week tips
  | 'check'; // items past their date with nothing logged

// Which notification switch each nudge belongs to (see lib/notificationPrefs.ts).
export type NudgeGroup = 'food' | 'grocery' | 'updates';
export const NUDGE_GROUP: Record<NudgeType, NudgeGroup> = {
  food: 'food', lastday: 'food', checkin: 'food', check: 'food',
  restock: 'grocery', activation: 'grocery',
  streak: 'updates', progress: 'updates', milestone: 'updates', winback: 'updates', share: 'updates', weekly: 'updates', tip: 'updates',
};
// Lower comes first when a day is full.
const PRIORITY: NudgeType[] = ['food', 'lastday', 'checkin', 'check', 'streak', 'activation', 'winback', 'progress', 'milestone', 'restock', 'share', 'weekly', 'tip'];

// Links a nudge may open. Anything else is ignored when tapped.
export const NUDGE_ROUTES = ['/', '/?tab=recipes', '/add', '/profile', '/?household=1', '/fridge-check'] as const;
export type NudgeRoute = (typeof NUDGE_ROUTES)[number];

export interface PlanItem { id: string; name: string; category: string; addedDate: string; expiryDate: string }
export interface PlanInput {
  now: Date;
  enabled: boolean; // the Smart Reminders switch: no consent, no nudges
  hour: number;
  minute: number;
  groups: Record<NudgeGroup, boolean>;
  // The server already pushes food reminders to this phone, so don't double up.
  serverHandlesFood: boolean;
  // Email owns these moments when it's on: the weekly look back (recap email) and win-back after day 3
  // (re-activation emails at 7, 14 and 30 days). Push goes first; email follows; never both.
  emailRecap?: boolean;
  emailReminders?: boolean;
  householdId: string | null;
  items: PlanItem[];
  usedDates: string[]; // ISO times of every "Used it", newest first or any order
  addedDates: string[]; // ISO times items were added, for the usual grocery day
  progress: { xp: number; level: number; streakDays: number; streakFreezes: number; lastRescueDate: string | null } | null;
  memberCount: number;
  firstSeenAt: string; // when this device first opened the app
  lastOpenedAt: string;
  // Keys of one-off nudges and item alerts that already fired, so they never repeat.
  delivered: Record<string, string>;
}

export interface PlannedNudge {
  key: string; // stable: same nudge, same key, across reschedules
  type: NudgeType;
  fireAt: Date;
  title: string;
  body: string;
  data: Record<string, string | string[]>;
  // Item alerts covered by this nudge, remembered once it fires.
  covers: string[];
  // What the in-app banner draws; the same content is in `data.spec` for a notification.
  spec?: NudgeSpec;
}

export const HORIZON_DAYS = 14;
export const MAX_PER_DAY = 3;
export const MAX_SCHEDULED = 60; // iOS keeps at most 64 pending local notifications per app
const STREAK_TIME = { hour: 19, minute: 30 };
const RESTOCK_TIME = { hour: 18, minute: 0 };
const LASTDAY_TIME = { hour: 18, minute: 0 }; // the evening of the last day
const CHECKIN_TIME = { hour: 9, minute: 0 }; // the morning after the date
const WEEKLY_TIME = { hour: 18, minute: 0 };
const MILESTONES = [10, 25, 50, 100, 250];

const DAY = 24 * 60 * 60 * 1000;
export const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const at = (d: Date, hour: number, minute: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), hour, minute);
const daysBetween = (a: Date, b: Date) => Math.round((startOfDay(b).getTime() - startOfDay(a).getTime()) / DAY);
const localDay = (iso: string) => startOfDay(new Date(iso));

// Same rule as private.in_smart_reminder_window: remaining days at most 20% of the set shelf life,
// counted in local calendar days from the day it was added to its best-by date. Expired never qualifies.
export function inReminderWindow(item: PlanItem, day: Date): boolean {
  const bestBy = localDay(item.expiryDate);
  const remaining = daysBetween(day, bestBy);
  const span = Math.max(0, daysBetween(localDay(item.addedDate), bestBy));
  return remaining >= 0 && remaining <= span * 0.2;
}

// The first local day this item enters its window: best-by minus 20% of its span, rounded down.
function windowStart(item: PlanItem): Date {
  const bestBy = localDay(item.expiryDate);
  const span = Math.max(0, daysBetween(localDay(item.addedDate), bestBy));
  return addDays(bestBy, -Math.floor(span * 0.2));
}

export const itemAlertKey = (item: PlanItem) => `item:${item.id}:${dayKey(localDay(item.expiryDate))}`;

function foodNudges(input: PlanInput): PlannedNudge[] {
  const { now, hour, minute, items } = input;
  const today = startOfDay(now);
  const firstDay = now >= at(today, hour, minute) ? addDays(today, 1) : today;
  // Group each item onto the day (at the chosen time) it first needs a reminder.
  const byDay = new Map<string, { day: Date; items: PlanItem[] }>();
  for (const item of items) {
    if (input.delivered[itemAlertKey(item)]) continue;
    const start = windowStart(item);
    const day = start > firstDay ? start : firstDay;
    if (!inReminderWindow(item, day) || daysBetween(today, day) > HORIZON_DAYS) continue;
    const k = dayKey(day);
    if (!byDay.has(k)) byDay.set(k, { day, items: [] });
    byDay.get(k)!.items.push(item);
  }
  const out: PlannedNudge[] = [];
  for (const { day, items: due } of byDay.values()) {
    due.sort((a, b) => a.expiryDate.localeCompare(b.expiryDate) || a.id.localeCompare(b.id));
    const ingredients: ReminderIngredient[] = items
      .filter((i) => localDay(i.expiryDate) >= day)
      .map((i) => ({ id: i.id, name: i.name, category: i.category, best_by: dayKey(localDay(i.expiryDate)), expiring: inReminderWindow(i, day) }));
    const recipe = due.map((i) => reminderRecipe(i.id, ingredients)).find(Boolean) ?? null;
    const first = due[0];
    // One recipe idea beats a list: it says what to cook and that you have it.
    const idea = recipe ? ideaFromReminder(recipe.recipeId, recipe.ingredientIds, ingredients) : null;
    const spec: NudgeSpec = {
      ...(idea
        ? dinnerSpec(idea)
        : eatSoonSpec(due.map((i) => ({ name: i.name, category: i.category as FoodCategory, daysLeft: daysBetween(day, localDay(i.expiryDate)) })))),
      itemIds: due.map((i) => i.id),
    };
    out.push({
      type: 'food', key: `food:${dayKey(day)}`, fireAt: at(day, hour, minute), covers: due.map(itemAlertKey),
      title: spec.title, body: spec.body, spec,
      data: {
        kind: 'smart-reminder', local: '1', nudge: 'food', nudgeKind: spec.kind, spec: encodeSpec(spec), householdId: input.householdId ?? '',
        itemId: first.id, expiryDate: dayKey(localDay(first.expiryDate)),
        ...(recipe ? { recipeId: recipe.recipeId, ingredientIds: recipe.ingredientIds } : {}),
      },
    });
  }
  return out;
}

export const lastDayKey = (item: PlanItem) => `lastday:${item.id}:${dayKey(localDay(item.expiryDate))}`;
export const checkInKey = (item: PlanItem) => `checkin:${item.id}:${dayKey(localDay(item.expiryDate))}`;

// The evening of an item's last day. Skipped when the food reminder already landed on that day.
function lastDayNudges(input: PlanInput, food: PlannedNudge[]): PlannedNudge[] {
  const today = startOfDay(input.now);
  const foodDay = new Map<string, string>();
  for (const n of food) for (const c of n.covers) foodDay.set(c, dayKey(n.fireAt));
  const byDay = new Map<string, { day: Date; items: PlanItem[] }>();
  for (const item of input.items) {
    const day = localDay(item.expiryDate);
    if (daysBetween(today, day) < 0 || daysBetween(today, day) > HORIZON_DAYS) continue;
    if (input.delivered[lastDayKey(item)] || foodDay.get(itemAlertKey(item)) === dayKey(day)) continue;
    if (at(day, LASTDAY_TIME.hour, LASTDAY_TIME.minute) <= input.now) continue;
    if (!byDay.has(dayKey(day))) byDay.set(dayKey(day), { day, items: [] });
    byDay.get(dayKey(day))!.items.push(item);
  }
  return [...byDay.values()].map(({ day, items }) => {
    items.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
    const spec: NudgeSpec = { ...lastDaySpec(items.map((i) => ({ name: i.name, category: i.category as FoodCategory, daysLeft: 0 }))), itemIds: items.map((i) => i.id) };
    return {
      key: `lastday:${dayKey(day)}`, type: 'lastday' as const, fireAt: at(day, LASTDAY_TIME.hour, LASTDAY_TIME.minute),
      covers: items.map(lastDayKey), title: spec.title, body: spec.body, spec,
      data: { kind: 'nudge', nudge: 'lastday', nudgeKind: spec.kind, spec: encodeSpec(spec), route: '/' },
    };
  });
}

// The morning after the date, for food that is still in the fridge. Food that passed its date up to
// three days ago gets one nudge at the next 9am. Used or tossed is logged in the app, never assumed.
function checkInNudges(input: PlanInput): PlannedNudge[] {
  const today = startOfDay(input.now);
  const nextNine = at(input.now < at(today, CHECKIN_TIME.hour, CHECKIN_TIME.minute) ? today : addDays(today, 1), CHECKIN_TIME.hour, CHECKIN_TIME.minute);
  const byDay = new Map<string, { fireAt: Date; items: { item: PlanItem; past: number }[] }>();
  for (const item of input.items) {
    const date = localDay(item.expiryDate);
    if (input.delivered[checkInKey(item)]) continue;
    let fireAt = at(addDays(date, 1), CHECKIN_TIME.hour, CHECKIN_TIME.minute);
    if (fireAt <= input.now) {
      if (daysBetween(date, today) > 3) continue;
      fireAt = nextNine;
    }
    if (daysBetween(today, fireAt) > HORIZON_DAYS) continue;
    const k = dayKey(fireAt);
    if (!byDay.has(k)) byDay.set(k, { fireAt, items: [] });
    byDay.get(k)!.items.push({ item, past: daysBetween(date, fireAt) });
  }
  return [...byDay.values()].map(({ fireAt, items }) => {
    items.sort((a, b) => b.past - a.past || a.item.name.localeCompare(b.item.name));
    const spec: NudgeSpec = { ...checkInSpec(items.map(({ item, past }) => ({ name: item.name, category: item.category as FoodCategory, daysPast: past }))), itemIds: items.map(({ item }) => item.id) };
    return {
      key: `checkin:${dayKey(fireAt)}`, type: 'checkin' as const, fireAt, covers: items.map(({ item }) => checkInKey(item)),
      title: spec.title, body: spec.body, spec,
      data: { kind: 'nudge', nudge: 'checkin', nudgeKind: spec.kind, spec: encodeSpec(spec), route: '/' },
    };
  });
}

function streakNudges(input: PlanInput): PlannedNudge[] {
  const p = input.progress;
  if (!p || p.streakDays < 1 || !p.lastRescueDate) return [];
  // The streak survives a missed day only with a freeze, so warn on the day it would break.
  const breakDay = addDays(localDay(`${p.lastRescueDate}T12:00:00`), p.streakFreezes > 0 ? 2 : 1);
  const fireAt = at(breakDay, STREAK_TIME.hour, STREAK_TIME.minute);
  if (fireAt <= input.now) return [];
  const days = p.streakDays;
  return [{
    key: `streak:${dayKey(breakDay)}`, type: 'streak', fireAt, covers: [],
    title: `Your ${days}-day streak ends tonight`,
    body: 'Use one thing from your fridge to keep it going.',
    data: { kind: 'nudge', nudge: 'streak', route: '/' },
  }];
}

function progressNudges(input: PlanInput): PlannedNudge[] {
  const p = input.progress;
  if (!p) return [];
  const out: PlannedNudge[] = [];
  const tomorrow = at(addDays(input.now, 1), input.hour, input.minute);
  // Level n starts at 25*n*(n-1) XP (mirrors private.award_xp).
  const nextAt = 25 * (p.level + 1) * p.level;
  const key = `level:${p.level + 1}`;
  if (nextAt - p.xp <= 20 && !input.delivered[key]) {
    out.push({
      key, type: 'progress', fireAt: tomorrow, covers: [key],
      title: `One rescue from level ${p.level + 1}`,
      body: 'Use something that’s nearly at its date and Sprout levels up.',
      data: { kind: 'nudge', nudge: 'progress', route: '/' },
    });
  }
  const saved = input.usedDates.length;
  const recent = input.usedDates.some((d) => daysBetween(new Date(d), input.now) <= 1);
  const reached = [...MILESTONES].reverse().find((m) => saved >= m);
  const mKey = `milestone:${reached}`;
  if (reached && recent && !input.delivered[mKey]) {
    out.push({
      key: mKey, type: 'milestone', fireAt: at(addDays(input.now, 1), 9, 0), covers: [mKey],
      title: `${reached} items saved!`,
      body: `That’s ${reached} things that didn’t end up in the bin. Sprout is proud.`,
      data: { kind: 'nudge', nudge: 'milestone', route: '/profile' },
    });
  }
  return out;
}

function lifecycleNudges(input: PlanInput): PlannedNudge[] {
  const { now, hour, minute } = input;
  const out: PlannedNudge[] = [];
  const firstSeen = new Date(input.firstSeenAt);
  const lastOpen = new Date(input.lastOpenedAt);
  const age = daysBetween(firstSeen, now);
  const empty = input.items.length === 0 && input.usedDates.length === 0 && input.addedDates.length === 0;
  const future = (d: Date) => d > now;

  // Activation: an empty fridge in the first week.
  if (empty && age < 7) {
    for (const [offset, title, body] of [
      [1, 'Your fridge is waiting', 'Snap a receipt or a photo of your groceries and FridgePal fills it in.'],
      [3, 'Sprout’s still hungry', 'Add your groceries in one photo, then see what to use first.'],
    ] as const) {
      const fireAt = at(addDays(firstSeen, offset), hour, minute);
      if (future(fireAt)) out.push({ key: `activation:${offset}`, type: 'activation', fireAt, covers: [], title, body, data: { kind: 'nudge', nudge: 'activation', route: '/add' } });
    }
  }

  // Win-back: these only fire if the app stays closed. Opening it reschedules them.
  const waiting = input.items.length;
  const winbacks = [
    [3, waiting ? `${waiting} things in your fridge` : 'Anything new in the fridge?', waiting ? 'Quick check: anything you used or tossed?' : 'Add your latest groceries so nothing gets forgotten.'],
    [7, 'Sprout misses you', 'Your fridge list might be out of date. A quick look keeps it useful.'],
    [14, 'Still there?', 'Start fresh with one photo of your next grocery run.'],
  ] as const;
  for (const [offset, title, body] of input.emailReminders ? winbacks.slice(0, 1) : winbacks) {
    const fireAt = at(addDays(lastOpen, offset), hour, minute);
    if (future(fireAt)) out.push({ key: `winback:${offset}`, type: 'winback', fireAt, covers: [], title, body, data: { kind: 'nudge', nudge: 'winback', route: offset === 14 ? '/add' : '/' } });
  }

  // Restock: their usual grocery day, once there's enough history to know it.
  const addDays_ = [...new Set(input.addedDates.map((d) => dayKey(localDay(d))))];
  if (addDays_.length >= 3) {
    const counts = [0, 0, 0, 0, 0, 0, 0];
    for (const d of addDays_) counts[new Date(`${d}T12:00:00`).getDay()] += 1;
    const usual = counts.indexOf(Math.max(...counts));
    for (let i = 0; i <= 7; i++) {
      const day = addDays(now, i);
      const fireAt = at(day, RESTOCK_TIME.hour, RESTOCK_TIME.minute);
      if (day.getDay() !== usual || !future(fireAt) || addDays_.includes(dayKey(day))) continue;
      const spec = leaveStoreSpec();
      out.push({
        key: `restock:${dayKey(day)}`, type: 'restock', fireAt, covers: [], title: spec.title, body: spec.body, spec,
        data: { kind: 'nudge', nudge: 'restock', nudgeKind: spec.kind, spec: encodeSpec(spec), route: '/add' },
      });
      break;
    }
  }

  // Share: a solo fridge with a few rescues is ready for housemates.
  if (input.memberCount <= 1 && input.usedDates.length >= 5 && !input.delivered['share:1']) {
    out.push({
      key: 'share:1', type: 'share', fireAt: at(addDays(now, 1), hour, minute), covers: ['share:1'],
      title: 'Share a fridge?', body: 'Invite your housemates so everyone sees what needs using.',
      data: { kind: 'nudge', nudge: 'share', route: '/?household=1' },
    });
  }

  // First-week tips.
  if (age < 8) {
    for (const [offset, title, body, route] of [
      [2, 'Tip: hold and slide', 'Hold any item in your fridge and slide it to Used it or Tossed it.', '/'],
      [4, 'Tip: recipes go first', 'Recipes start with whatever’s closest to its date.', '/?tab=recipes'],
      [6, 'Tip: fridges are better shared', 'Invite housemates so you all see the same fridge.', '/?household=1'],
    ] as const) {
      if (offset === 6 && input.memberCount > 1) continue;
      const fireAt = at(addDays(firstSeen, offset), hour, minute);
      const key = `tip:${offset}`;
      if (future(fireAt) && !input.delivered[key]) out.push({ key, type: 'tip', fireAt, covers: [key], title, body, data: { kind: 'nudge', nudge: 'tip', route } });
    }
  }
  return out;
}

// One gentle "fridge check" a day while three or more items are past their date with nothing logged.
function checkNudges(input: PlanInput): PlannedNudge[] {
  const today = startOfDay(input.now);
  const stale = input.items.filter((i) => localDay(i.expiryDate) < today).length;
  if (stale < CHECK_NUDGE_MIN) return [];
  let day = today;
  if (at(day, input.hour, input.minute) <= input.now) day = addDays(day, 1);
  return [{
    key: `check:${dayKey(day)}`, type: 'check', fireAt: at(day, input.hour, input.minute), covers: [],
    title: `${stale} items need a quick check`, body: 'Used, tossed or still there? Swipe through in under a minute.',
    data: { kind: 'nudge', nudge: 'check', route: '/fridge-check' },
  }];
}

function weeklyNudges(input: PlanInput): PlannedNudge[] {
  if (input.emailRecap) return []; // the Sunday recap email covers it
  const active = input.usedDates.some((d) => daysBetween(new Date(d), input.now) <= 14) || input.items.length > 0;
  if (!active) return [];
  const today = startOfDay(input.now);
  let sunday = addDays(today, (7 - today.getDay()) % 7);
  if (at(sunday, WEEKLY_TIME.hour, WEEKLY_TIME.minute) <= input.now) sunday = addDays(sunday, 7);
  return [{
    key: `weekly:${dayKey(sunday)}`, type: 'weekly', fireAt: at(sunday, WEEKLY_TIME.hour, WEEKLY_TIME.minute), covers: [],
    title: 'Your fridge week', body: 'See how much you saved this week, and what’s up next.',
    data: { kind: 'nudge', nudge: 'weekly', route: '/profile' },
  }];
}

export function planNudges(input: PlanInput): PlannedNudge[] {
  if (!input.enabled) return [];
  const g = input.groups;
  const food = g.food && !input.serverHandlesFood ? foodNudges(input) : [];
  const candidates = [
    ...food,
    // The server only sends the final-20% reminder, so these two are always planned on the phone.
    ...(g.food ? [...lastDayNudges(input, food), ...checkInNudges(input), ...checkNudges(input)] : []),
    ...(g.updates ? [...streakNudges(input), ...progressNudges(input), ...weeklyNudges(input)] : []),
    ...(g.grocery || g.updates ? lifecycleNudges(input) : []),
  ].filter((n) => g[NUDGE_GROUP[n.type]] && n.fireAt > input.now && daysBetween(input.now, n.fireAt) <= HORIZON_DAYS);

  // At most MAX_PER_DAY a day, the most useful first, never two at the same minute.
  candidates.sort((a, b) => dayKey(a.fireAt).localeCompare(dayKey(b.fireAt)) || PRIORITY.indexOf(a.type) - PRIORITY.indexOf(b.type));
  const perDay = new Map<string, PlannedNudge[]>();
  for (const n of candidates) {
    const k = dayKey(n.fireAt);
    const list = perDay.get(k) ?? [];
    if (list.length >= MAX_PER_DAY) continue;
    while (list.some((o) => Math.abs(o.fireAt.getTime() - n.fireAt.getTime()) < 60_000)) n.fireAt = new Date(n.fireAt.getTime() + 60_000);
    list.push(n);
    perDay.set(k, list);
  }
  return [...perDay.values()].flat().sort((a, b) => a.fireAt.getTime() - b.fireAt.getTime()).slice(0, MAX_SCHEDULED);
}

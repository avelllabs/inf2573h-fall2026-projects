import type { Nutrients } from '../../../shared/nutrition';
import { scaleNutrients } from '../../../shared/nutrition';
import { daySummary, type DayItem } from './plan-dashboard';
import { MEAL_SLOTS, MEAL_SLOT_LABELS, mealSlotOf, portionIngredients, portionWeightText, type MealSlot, type PortionIngredient } from './meal-slots';
import { decodeMeal, recipeSteps } from './meal-editor';

/** English first, Simplified Chinese second; components pass both to `t`. */
export type Bilingual = readonly [en: string, zh: string];

// ---------- Today deck: one card per part of the day. Deriving cards never writes anything.
export type DeckSlot = MealSlot | 'more';
export const DECK_SLOTS: readonly DeckSlot[] = [...MEAL_SLOTS, 'more'];
export const slotLabel = (slot: DeckSlot): Bilingual => slot === 'more' ? ['More meals', '其他餐食'] : MEAL_SLOT_LABELS[slot];
export type DeckCard =
  | { key: 'overview'; kind: 'overview' }
  | { key: 'workout'; kind: 'workout'; rows: DayItem[] }
  | { key: DeckSlot; kind: 'meal'; slot: DeckSlot; rows: DayItem[] };
export type SlotState = { rows: DayItem[]; done: number; state: 'empty' | 'planned' | 'partial' | 'done' };

/** Same rule as TodayAgenda: only a done mark recorded for this local date is a checkmark. */
export const doneOn = (row: DayItem, date: string) => row.progress?.status === 'done' && row.progress.local_date === date;
/** A done or skipped mark for this date settles a movement, so Start leaves it out. */
export const settledOn = (row: DayItem, date: string) => row.progress?.local_date === date && (row.progress.status === 'done' || row.progress.status === 'skipped');
export function slotState(rows: DayItem[], date: string): SlotState {
  const done = rows.filter(row => doneOn(row, date)).length;
  return { rows, done, state: !rows.length ? 'empty' : done === rows.length ? 'done' : done ? 'partial' : 'planned' };
}
/** Meals whose slot is unknown go to "More meals" instead of being guessed from the time of day. */
export function todayDeck(items: DayItem[], date: string, ready = true) {
  const summary = daySummary(items, date);
  const slots = Object.fromEntries(DECK_SLOTS.map(slot => [slot, slotState(summary.meals.filter(row => (mealSlotOf(row) ?? 'more') === slot), date)])) as Record<DeckSlot, SlotState>;
  const cards: DeckCard[] = [{ key: 'overview', kind: 'overview' }];
  if (ready && summary.workout.length) cards.push({ key: 'workout', kind: 'workout', rows: summary.workout });
  if (ready) for (const slot of DECK_SLOTS) if (slots[slot].rows.length) cards.push({ key: slot, kind: 'meal', slot, rows: slots[slot].rows });
  return { ...summary, remainingWorkout: summary.workout.filter(row => !settledOn(row, date)), workoutDone: summary.workout.filter(row => doneOn(row, date)).length, slots, cards };
}
/** A card that disappears (rescheduled, deleted) falls back to the overview instead of an out-of-range index. */
export function cardIndex(cards: readonly DeckCard[], key: string | null): number {
  const index = cards.findIndex(card => card.key === key);
  return index < 0 ? 0 : index;
}

// ---------- What a meal card can show. Only planned, stored values; nothing is estimated or converted.
// A planned food shows its saved label for the planned quantity; its auto-written detail text stays in the details sheet.
export type KnownNutrients = Pick<Nutrients, 'kcal' | 'proteinG' | 'carbsG' | 'fatG'>;
export type MealContent =
  | { kind: 'home'; servings: number; portionServings: number; source: 'ai' | 'manual'; ingredients: PortionIngredient[]; seasonings: PortionIngredient[]; total: string; steps: string[]; notes: string }
  | { kind: 'out'; notes: string }
  | { kind: 'written'; ingredients: string; steps: string[]; notes: string }
  | { kind: 'food'; name: string; brand: string | null; quantity: number; unit: 'g' | 'ml' | 'serving'; household: string | null; nutrients: KnownNutrients }
  | { kind: 'text'; text: string; steps: string[] };
export function mealContent(item: DayItem['item']): MealContent {
  if (item.food) {
    let scaled: Nutrients | null = null;
    try { scaled = scaleNutrients(item.food.facts, item.food.quantity, item.food.unit); } catch { scaled = null; }
    return { kind: 'food', name: item.food.facts.name, brand: item.food.facts.brand, quantity: item.food.quantity, unit: item.food.unit,
      household: item.food.unit === 'serving' ? item.food.facts.serving.household : null,
      nutrients: { kcal: scaled?.kcal ?? null, proteinG: scaled?.proteinG ?? null, carbsG: scaled?.carbsG ?? null, fatG: scaled?.fatG ?? null } };
  }
  const recipe = item.recipe;
  if (recipe) {
    if (recipe.mode === 'out') return { kind: 'out', notes: recipe.notes.trim() };
    const all = portionIngredients(recipe);
    return { kind: 'home', servings: recipe.servings, portionServings: recipe.portion_servings, source: recipe.source,
      ingredients: all.filter(i => i.kind === 'ingredient'), seasonings: all.filter(i => i.kind === 'seasoning'), total: portionWeightText(all),
      steps: recipe.steps.filter(step => step.trim()), notes: recipe.notes.trim() };
  }
  const legacy = decodeMeal(item.details);
  if (legacy) return legacy.mode === 'out' ? { kind: 'out', notes: legacy.notes.trim() } : { kind: 'written', ingredients: legacy.ingredients.trim(), steps: legacy.steps, notes: legacy.notes.trim() };
  return { kind: 'text', text: item.details.trim(), steps: recipeSteps(item.details) };
}
export const mealSteps = (content: MealContent): string[] => content.kind === 'home' || content.kind === 'written' || content.kind === 'text' ? content.steps : [];

// ---------- Daily check-in. Local rules only; the coach is never called from here.
export type EnergyLevel = 1 | 2 | 3 | 4 | 5;
export type TrainingWish = 'lighter' | 'as_planned' | 'push';
export const ENERGY_OPTIONS: readonly { value: EnergyLevel; label: Bilingual }[] = [
  { value: 1, label: ['Drained', '很累'] }, { value: 2, label: ['Low', '偏低'] }, { value: 3, label: ['Okay', '还行'] },
  { value: 4, label: ['Good', '不错'] }, { value: 5, label: ['Great', '精力充沛'] },
];
export const TRAINING_WISHES: readonly { value: TrainingWish; label: Bilingual }[] = [
  { value: 'lighter', label: ['Lighter today', '今天轻一点'] }, { value: 'as_planned', label: ['As planned', '按计划'] }, { value: 'push', label: ['Push a bit', '多练一点'] },
];
export const validEnergy = (value: unknown): value is EnergyLevel => typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 5;
/** Today's planned movement, from daySummary. Undefined means not known yet; null means nothing is planned. */
export type WorkoutContext = { count: number; minutes: number; unknownMinutes: number } | null | undefined;
const join = (...parts: (Bilingual | null)[]): Bilingual => {
  const kept = parts.filter((part): part is Bilingual => Boolean(part));
  return [kept.map(part => part[0]).join(' '), kept.map(part => part[1]).join('')];
};
/**
 * A one-line response plus, for Lighter today / Push a bit, a message the person can send to the coach.
 * Low energy gets neutral, kind wording; nothing here judges the person or changes a plan.
 */
export function checkInResponse(energy: number | null, wish: TrainingWish | null, workout?: WorkoutContext): { line: Bilingual; draft: Bilingual | null } {
  const low = validEnergy(energy) && energy <= 2;
  const opener: Bilingual = !validEnergy(energy) ? ['Checked in.', '已签到。'] : low ? ['Thanks for checking in. Showing up is what counts.', '谢谢你来签到，愿意留意自己的状态就很好。']
    : energy >= 4 ? ['Checked in. Glad you’re feeling good.', '已签到，很高兴你今天状态不错。'] : ['Checked in. Thanks for letting me know.', '已签到，谢谢你告诉我。'];
  const planned = workout === undefined ? undefined : Boolean(workout && workout.count > 0);
  const fitsShort = Boolean(workout && workout.count > 0 && workout.unknownMinutes === 0 && workout.minutes <= 15);
  if (wish === 'lighter') {
    if (planned === false) return { line: join(opener, ['No training is planned today, so it’s already a light day.', '今天没有安排训练，本来就是轻松的一天。']), draft: null };
    if (fitsShort) return { line: join(opener, ['Today’s workout already fits in 15 minutes, so there’s nothing to shorten.', '今天的训练本来就在 15 分钟以内，不需要再缩短。']), draft: null };
    return { line: join(opener, ['Your coach can draft a 15-minute version. Nothing changes until you confirm it.', '教练可以起草一个 15 分钟的版本，你确认之前不会改动任何安排。']),
      draft: low ? ['I’m low on energy today. Can you make today’s workout a 15-minute lighter version?', '我今天精力不太够。可以把今天的训练改成一个 15 分钟的轻松版吗？']
        : ['I’d like a lighter day. Can you make today’s workout a 15-minute lighter version?', '我今天想轻松一点。可以把今天的训练改成一个 15 分钟的轻松版吗？'] };
  }
  if (wish === 'push') {
    const pace: Bilingual | null = low ? ['Go at your own pace, and stop if anything hurts.', '按自己的节奏来，有任何疼痛就停下。'] : null;
    if (planned === false) return { line: join(opener, ['No training is planned today. Your coach can suggest a short session.', '今天没有安排训练，教练可以建议一个简短的训练。'], pace),
      draft: ['I’d like to move a bit more today. Can you suggest a short workout for today?', '我今天想多动一动。可以给我建议一个今天的简短训练吗？'] };
    return { line: join(opener, ['Your coach can add one more round. Nothing changes until you confirm it.', '教练可以帮你多加一轮，你确认之前不会改动任何安排。'], pace),
      draft: low ? ['I’d like to push a bit today. Can you add one more round to today’s workout?', '我今天想多练一点。可以给今天的训练多加一轮吗？']
        : ['I feel good today. Can you add one more round to today’s workout?', '我今天状态不错。可以给今天的训练多加一轮吗？'] };
  }
  if (planned === false) return { line: join(opener, ['No training is planned today. A walk counts if you feel like it.', '今天没有安排训练，想动的话散散步也算。']), draft: null };
  if (planned) return { line: join(opener, low ? ['Today stays as planned. Take it at an easy pace; your coach can make it lighter any time.', '今天按计划进行，放慢节奏也没关系；需要的话随时可以请教练调轻一点。']
    : ['Today’s workout is ready when you are.', '今天的训练随时可以开始。']), draft: null };
  return { line: join(opener, low ? ['Take today at an easy pace.', '今天放慢节奏就好。'] : null), draft: null };
}

// ---------- 5-minute move break (no camera): five 1-minute rounds, 10-second rests between them, no score.
export const MOVE_BREAK = { rounds: 5, roundMs: 60_000, restMs: 10_000, promptMs: 12_000 } as const;
export const MOVE_BREAK_TOTAL_MS = MOVE_BREAK.rounds * MOVE_BREAK.roundMs + (MOVE_BREAK.rounds - 1) * MOVE_BREAK.restMs;
export const MOVE_BREAK_ACTIVE_MS = MOVE_BREAK.rounds * MOVE_BREAK.roundMs;
export const MOVE_PROMPTS: readonly Bilingual[] = [['Reach up', '向上伸展'], ['Squat low', '下蹲'], ['Step right', '向右跨步'], ['Step left', '向左跨步'], ['Shoulder rolls', '转动肩膀']];
export type MovePhase =
  | { kind: 'move'; round: number; remainingMs: number; prompt: number; activeMs: number }
  | { kind: 'rest'; round: number; remainingMs: number; prompt: number; activeMs: number }
  | { kind: 'finished'; round: number; remainingMs: 0; prompt: number; activeMs: number };
/**
 * Where a move break is after `elapsedMs` of running time (pauses excluded). During a rest, `round` and `prompt`
 * describe the round that comes next. Each round cycles through all five prompts, starting one further along.
 */
export function movePhase(elapsedMs: number): MovePhase {
  const { rounds, roundMs, restMs, promptMs } = MOVE_BREAK;
  const elapsed = Number.isFinite(elapsedMs) ? Math.max(0, elapsedMs) : 0;
  if (elapsed >= MOVE_BREAK_TOTAL_MS) return { kind: 'finished', round: rounds, remainingMs: 0, prompt: 0, activeMs: MOVE_BREAK_ACTIVE_MS };
  const index = Math.floor(elapsed / (roundMs + restMs));
  const into = elapsed - index * (roundMs + restMs);
  if (into < roundMs) return { kind: 'move', round: index + 1, remainingMs: roundMs - into, prompt: (index + Math.floor(into / promptMs)) % MOVE_PROMPTS.length, activeMs: index * roundMs + into };
  return { kind: 'rest', round: index + 2, remainingMs: roundMs + restMs - into, prompt: (index + 1) % MOVE_PROMPTS.length, activeMs: (index + 1) * roundMs };
}
/** Whole minutes actually spent in rounds, rounded down so a record never overstates the break. */
export const movedMinutes = (activeMs: number): number => Number.isFinite(activeMs) ? Math.floor(Math.min(Math.max(activeMs, 0), MOVE_BREAK_ACTIVE_MS) / 60_000) : 0;
export const canSaveMoveBreak = (activeMs: number) => movedMinutes(activeMs) >= 1;
/** m:ss, counting partial seconds up so the display reaches 0:00 only at the end. */
export function clockText(ms: number): string {
  const seconds = Number.isFinite(ms) ? Math.max(0, Math.ceil(ms / 1000)) : 0;
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

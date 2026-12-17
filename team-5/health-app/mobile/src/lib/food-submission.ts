import { scaleNutrients, validLocalDate, type FoodEntryDraft, type MealSlot, type NutritionFacts } from '../../../shared/nutrition';
import { planFromFood } from './food-plan';
import type { Plan } from './api';
export type FoodSubmission = { mode: 'plan'; plan: Plan } | { mode: 'entry'; entry: FoodEntryDraft };
/** Capture once before network I/O. Retry uses this exact snapshot and the same stable identifier. */
export function createFoodSubmission(input: { mode: 'plan' | 'entry'; id: string; date: string; slot: MealSlot; slotLabel: string; quantity: number; facts: NutritionFacts; note: string }): FoodSubmission {
  if (!['plan', 'entry'].includes(input.mode) || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.id) || !validLocalDate(input.date) || !['breakfast', 'lunch', 'dinner', 'snack'].includes(input.slot) || input.note.length > 2000) throw new Error('Check the food date, meal and note.');
  scaleNutrients(input.facts, input.quantity, input.facts.serving.unit);
  const facts = JSON.parse(JSON.stringify(input.facts)) as NutritionFacts;
  return input.mode === 'plan' ? { mode: 'plan', plan: planFromFood({ ...input, facts }) } : { mode: 'entry', entry: { id: input.id, localDate: input.date, mealSlot: input.slot, quantity: input.quantity, unit: facts.serving.unit, facts, note: input.note } };
}

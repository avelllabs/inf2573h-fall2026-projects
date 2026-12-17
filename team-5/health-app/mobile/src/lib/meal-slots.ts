import type { RecipeIngredient, QuantifiedRecipe } from '../../../shared/recipes';
import type { DayItem } from './plan-dashboard';

export type MealSlot = 'breakfast' | 'lunch' | 'dinner' | 'snack';
export const MEAL_SLOTS: readonly MealSlot[] = ['breakfast', 'lunch', 'dinner', 'snack'];
export const MEAL_SLOT_LABELS: Record<MealSlot, readonly [string, string]> = {
  breakfast: ['Breakfast', '早餐'], lunch: ['Lunch', '午餐'], dinner: ['Dinner', '晚餐'], snack: ['Snack', '加餐'],
};
const patterns: [MealSlot, RegExp][] = [
  ['breakfast', /breakfast|brunch|早餐|早饭|早点/i],
  ['lunch', /lunch|午餐|午饭|中饭/i],
  ['dinner', /dinner|supper|晚餐|晚饭/i],
  ['snack', /snack|加餐|零食|点心|夜宵/i],
];
/** Reads the slot a person or the coach wrote; an unrecognised slot stays unknown instead of being guessed from the time of day. */
export function mealSlotFromText(text: string | null | undefined): MealSlot | null {
  const value = (text ?? '').trim();
  if (!value) return null;
  for (const [slot, pattern] of patterns) if (pattern.test(value)) return slot;
  return null;
}
/** Slot for a planned meal row: the recipe slot first, then the food-plan detail prefix written by planFromFood, then the label. */
export function mealSlotOf(row: Pick<DayItem, 'item'>): MealSlot | null {
  return mealSlotFromText(row.item.recipe?.slot) ?? mealSlotFromText(row.item.details.split(/[·\n]/)[0]) ?? mealSlotFromText(row.item.label);
}
export type PortionIngredient = Pick<RecipeIngredient, 'name' | 'unit' | 'state' | 'kind'> & { amount: number };
/** Amounts for the planned portion only. g and ml stay separate; nothing is converted or estimated. */
export function portionIngredients(recipe: Pick<QuantifiedRecipe, 'mode' | 'servings' | 'portion_servings' | 'ingredients'>): PortionIngredient[] {
  if (recipe.mode !== 'home' || !(recipe.servings > 0) || !(recipe.portion_servings > 0)) return [];
  const ratio = recipe.portion_servings / recipe.servings;
  return recipe.ingredients.map(i => ({ name: i.name, unit: i.unit, state: i.state, kind: i.kind, amount: Math.round(i.amount * ratio * 10) / 10 }));
}
/** "150 g + 200 ml": totals per unit, never adding millilitres into grams. */
export function portionWeightText(ingredients: PortionIngredient[]): string {
  const grams = ingredients.filter(i => i.unit === 'g').reduce((sum, i) => sum + i.amount, 0);
  const millilitres = ingredients.filter(i => i.unit === 'ml').reduce((sum, i) => sum + i.amount, 0);
  return [grams > 0 ? `${Math.round(grams)} g` : '', millilitres > 0 ? `${Math.round(millilitres)} ml` : ''].filter(Boolean).join(' + ');
}

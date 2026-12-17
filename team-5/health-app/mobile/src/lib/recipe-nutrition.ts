import { emptyNutrients, NUTRIENT_KEYS, scaleNutrients, sumNutrients, type NutritionFacts } from '../../../shared/nutrition';
import type { QuantifiedRecipe } from '../../../shared/recipes';

/** Calculate only explicitly linked foods on the same quantity/preparation basis.
 * Incomplete nutrients stay unknown: a partial sum must not look like a full label. */
export function recipeNutrition(name: string, recipe: QuantifiedRecipe, foods: ReadonlyMap<string, NutritionFacts>) {
  const rows = recipe.ingredients.map(ingredient => {
    const food = ingredient.food_id ? foods.get(ingredient.food_id) : undefined;
    if (!food || food.foodId !== ingredient.food_id || food.state !== ingredient.state || food.serving.unit !== ingredient.unit) return null;
    try { return scaleNutrients(food, ingredient.amount, ingredient.unit); } catch { return null; }
  });
  const matched = rows.filter(row => row !== null);
  const totals = sumNutrients(matched);
  const nutrients = emptyNutrients();
  if (rows.length > 0 && matched.length === rows.length) for (const key of NUTRIENT_KEYS) {
    if (totals.complete[key]) nutrients[key] = Math.round(totals.known[key]! * recipe.portion_servings / recipe.servings * 100) / 100;
  }
  const sources = [...new Set(recipe.ingredients.flatMap(ingredient => ingredient.food_id && foods.has(ingredient.food_id) ? [foods.get(ingredient.food_id)!.source.reference] : []))];
  const facts: NutritionFacts = {
    schemaVersion: 1, foodId: null, name: name.slice(0, 240), brand: null, barcode: null,
    serving: { amount: 1, unit: 'serving', household: `Planned portion (${recipe.portion_servings} of ${recipe.servings} recipe servings)` },
    state: 'prepared', nutrients,
    source: { kind: 'recipe_estimate', reference: sources.length ? sources.join('; ').slice(0, 1000) : 'No matched ingredient nutrition sources.', retrievedAt: null },
    notes: 'Calculated from linked ingredients on the stated preparation basis; cooking changes are not estimated.',
  };
  return { facts, matched: matched.length, total: rows.length, available: NUTRIENT_KEYS.some(key => nutrients[key] !== null) };
}

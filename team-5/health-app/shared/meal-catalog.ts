import rawCatalog from '../data/meals/catalog.json' with { type: 'json' };
import { emptyNutrients, NUTRIENT_KEYS, type NutritionFacts } from './nutrition.ts';
import { validateRecipe, type QuantifiedRecipe, type RecipeIngredient } from './recipes.ts';

export const MEAL_CATALOG_VERSION = 'forme-meals-v1';
export type MealCatalogEntry = {
  id: string; name: string; category: 'breakfast' | 'lunch' | 'dinner' | 'snack';
  slots: string[]; servings: number; prepMinutes: number;
  ingredients: RecipeIngredient[]; steps: string[]; notes: string;
  /** Ingredient presence only. Absence is not an allergen-free certification. */
  allergens: string[]; dietaryTags: string[];
};
type Catalog = { catalogVersion: string; items: MealCatalogEntry[]; ingredientSources: NutritionFacts[] };
const catalog = rawCatalog as unknown as Catalog;
if (catalog.catalogVersion !== MEAL_CATALOG_VERSION) throw new Error('Unsupported meal catalog version.');
function freeze<T>(value: T): T {
  if (value && typeof value === 'object') { Object.values(value).forEach(freeze); Object.freeze(value); }
  return value;
}
export const mealCatalog: readonly MealCatalogEntry[] = freeze(catalog.items);
const byId = new Map(mealCatalog.map(entry => [entry.id, entry]));
const sources = new Map(catalog.ingredientSources.map(food => [food.foodId, freeze(food)]));

/** Returns a fresh, editable recipe on the existing plan wire. No plan or intake is saved. */
export function mealTemplateRecipe(id: string, slot: string, portion = 1): QuantifiedRecipe {
  const entry = byId.get(id);
  if (!entry) throw new Error('Unknown meal library recipe.');
  return validateRecipe({ schema_version: 1, mode: 'home', slot, source: 'manual',
    servings: entry.servings, portion_servings: portion,
    ingredients: entry.ingredients.map(ingredient => ({ ...ingredient })), steps: [...entry.steps], notes: entry.notes });
}

/** A marker alone grants no nutrition. Every measured ingredient, step and batch field
 * must still equal this immutable release. Portion, slot and authorship may differ. */
export function getMealTemplate(recipe: QuantifiedRecipe | null | undefined): MealCatalogEntry | null {
  if (!recipe) return null;
  let checked: QuantifiedRecipe;
  try { checked = validateRecipe(recipe); } catch { return null; }
  const match = /^Forme library: forme-meals-v1\/([a-z0-9-]+)\.(?:\n|$)/.exec(checked.notes);
  const entry = match ? byId.get(match[1]) : undefined;
  if (!entry || checked.mode !== 'home' || checked.servings !== entry.servings || checked.notes !== entry.notes ||
      checked.steps.length !== entry.steps.length || checked.steps.some((step, index) => step !== entry.steps[index]) ||
      checked.ingredients.length !== entry.ingredients.length) return null;
  const fields = ['name', 'amount', 'unit', 'state', 'kind', 'food_id'] as const;
  return checked.ingredients.every((ingredient, index) => fields.every(field => ingredient[field] === entry.ingredients[index][field])) ? entry : null;
}

/** The persisted identity line is bookkeeping, not recipe instructions. */
export function mealDisplayNotes(recipe: Pick<QuantifiedRecipe, 'notes'>): string {
  const match = /^Forme library: forme-meals-v1\/([a-z0-9-]+)\.\n?/.exec(recipe.notes);
  return match && byId.has(match[1]) ? recipe.notes.slice(match[0].length) : recipe.notes;
}

function decimalRatio(value: number): [bigint, bigint] {
  const [significand, exponent = '0'] = String(value).toLowerCase().split('e');
  const [whole, fraction = ''] = significand.split('.');
  const scale = fraction.length - Number(exponent), digits = BigInt(whole + fraction);
  return scale >= 0 ? [digits, 10n ** BigInt(scale)] : [digits * 10n ** BigInt(-scale), 1n];
}

/** Ingredient-derived estimate for the selected planned portion, represented as one
 * named serving for exact intake logging. Missing source nutrients remain unknown. */
export function mealTemplateFacts(recipe: QuantifiedRecipe): NutritionFacts | null {
  const entry = getMealTemplate(recipe);
  if (!entry) return null;
  const ingredientSources = entry.ingredients.map(ingredient => {
    const source = sources.get(ingredient.food_id);
    if (!source || source.state !== ingredient.state || source.serving.unit !== ingredient.unit) return null;
    return source;
  });
  if (ingredientSources.some(value => value === null)) return null;
  const nutrients = emptyNutrients();
  for (const key of NUTRIENT_KEYS) {
    if (ingredientSources.some(source => source!.nutrients[key] === null)) continue;
    // Retain the pinned decimal source precision through the whole recipe. Round
    // once, after scaling the batch to this portion, rather than each ingredient.
    let numerator = 0n, denominator = 1n;
    ingredientSources.forEach((source, index) => {
      const [valueN, valueD] = decimalRatio(source!.nutrients[key]!);
      const [amountN, amountD] = decimalRatio(entry.ingredients[index].amount);
      const [basisN, basisD] = decimalRatio(source!.serving.amount);
      const n = valueN * amountN * basisD, d = valueD * amountD * basisN;
      numerator = numerator * d + n * denominator; denominator *= d;
    });
    const [portionN, portionD] = decimalRatio(recipe.portion_servings);
    const n = numerator * portionN, d = denominator * portionD * BigInt(recipe.servings);
    nutrients[key] = Number((n * 200n + d) / (d * 2n)) / 100;
  }
  return { schemaVersion: 1, foodId: null, name: entry.name, brand: null, barcode: null,
    serving: { amount: 1, unit: 'serving', household: `Planned portion (${recipe.portion_servings} of ${recipe.servings} recipe servings)` },
    state: 'prepared', nutrients,
    source: { kind: 'recipe_estimate', reference: `Forme library ${MEAL_CATALOG_VERSION}/${entry.id}; Canadian Nutrient File 2026 ingredient codes: ${entry.ingredients.map(ingredient => ingredient.food_id?.replace('cnf:2026:', '')).join(', ')}. https://food-nutrition.canada.ca/cnf-fce/`, retrievedAt: '2026-10-09T20:04:51.969635+00:00' },
    notes: 'Calculated from the exact listed ingredients on their stated weight and preparation basis. Optional additions are not included. Source gaps remain unknown; cooking losses and brand differences are not estimated.' };
}

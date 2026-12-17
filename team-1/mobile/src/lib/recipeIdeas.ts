import catalogue from '@/data/recipeCatalogue.json';
import type { FoodRef, RecipeIdea, StripIngredient } from '@/lib/nudgeCopy';
import { urgencyOf } from '@/lib/nudgeCopy';
import { daysUntil, type FridgeItem } from '@/types/fridge';

// Turns the recipe catalogue into a "dinner idea": what to cook, what you have, what's missing.
// Widgets and notifications share it, so a banner and a widget never suggest different dinners.

type Need = { label: string; categories?: string[]; keywords?: string[] };
type Recipe = { id: string; title: string; needs: Need[] };

// The sprite to draw for each finished dish. These words match the pixel food library.
export const DISH_FOOD: Record<string, string> = {
  'green-pasta': 'pasta',
  'fruit-shake': 'smoothie',
  frittata: 'fried egg',
  'stir-fry': 'takeout',
  toastie: 'sandwich',
  'odds-soup': 'soup',
};

export function dishTitle(recipe: { title: string }): string {
  const lower = recipe.title.toLowerCase();
  return lower[0].toUpperCase() + lower.slice(1);
}
export function dishFoodRef(recipeId: string): FoodRef {
  return { name: DISH_FOOD[recipeId] ?? 'meal prep', category: 'leftovers' };
}

const matches = (item: { name: string; category: string }, need: Need) =>
  Boolean(need.categories?.includes(item.category) || need.keywords?.some((word) => item.name.toLowerCase().includes(word)));

export interface RecipeIdeaWithId extends RecipeIdea { recipeId: string; expiringUsed: number }

// Best dinner idea for today's fridge. It must use at least one item that is close to its date.
// A recipe with something missing is allowed (the store banner and the shopping widget want it).
export function bestRecipeIdea(items: FridgeItem[], now: Date = new Date(), maxMissing = 2): RecipeIdeaWithId | null {
  const live = items
    .map((item) => ({ item, days: daysUntil(item.expiryDate, now) }))
    .filter((x) => x.days >= 0)
    .sort((a, b) => a.days - b.days || a.item.name.localeCompare(b.item.name));

  let best: RecipeIdeaWithId | null = null;
  for (const recipe of catalogue as Recipe[]) {
    const used = new Set<string>();
    const have: StripIngredient[] = [];
    const missing: StripIngredient[] = [];
    let expiringUsed = 0;
    for (const need of recipe.needs) {
      const pick = live.find((x) => !used.has(x.item.id) && matches(x.item, need));
      if (pick) {
        used.add(pick.item.id);
        if (pick.days <= 2) expiringUsed += 1;
        have.push({ food: { name: pick.item.name, category: pick.item.category }, have: true, urgency: urgencyOf(pick.days) });
      } else {
        missing.push({ food: { name: need.label, category: 'other' }, have: false });
      }
    }
    if (expiringUsed === 0 || missing.length > maxMissing || have.length === 0) continue;
    const idea: RecipeIdeaWithId = {
      recipeId: recipe.id, dish: dishTitle(recipe), dishFood: dishFoodRef(recipe.id), have, missing, expiringUsed,
    };
    // More expiring food used wins, then fewer missing ingredients, then catalogue order.
    if (!best || idea.expiringUsed > best.expiringUsed || (idea.expiringUsed === best.expiringUsed && idea.missing.length < best.missing.length)) best = idea;
  }
  return best;
}

// The recipe the phone planner already chose (it uses reminderRecipe so it matches the server),
// described the way a banner needs it. Every ingredient is something you have.
export function ideaFromReminder(recipeId: string, ingredientIds: string[], ingredients: { id: string; name: string; category: string; expiring: boolean }[]): RecipeIdea | null {
  const recipe = (catalogue as Recipe[]).find((r) => r.id === recipeId);
  if (!recipe) return null;
  const have: StripIngredient[] = ingredientIds
    .map((id) => ingredients.find((i) => i.id === id))
    .filter((i): i is NonNullable<typeof i> => Boolean(i))
    .map((i) => ({ food: { name: i.name, category: i.category as FoodRef['category'] }, have: true, urgency: i.expiring ? ('soon' as const) : ('fresh' as const) }));
  return have.length ? { dish: dishTitle(recipe), dishFood: dishFoodRef(recipeId), have, missing: [] } : null;
}

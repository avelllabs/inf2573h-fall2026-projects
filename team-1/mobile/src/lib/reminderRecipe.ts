import catalogue from '@/data/recipeCatalogue.json';

// Mirror of supabase/functions/smart-reminders/recipe.ts, used when reminders are scheduled on the
// phone instead of pushed by the server. Keep the two in step so both say the same thing.

export type ReminderIngredient = { id: string; name: string; category: string; best_by: string; expiring: boolean };
type Need = { categories?: string[]; keywords?: string[] };
const matches = (item: ReminderIngredient, need: Need) =>
  Boolean(need.categories?.includes(item.category) || need.keywords?.some((word) => item.name.toLowerCase().includes(word)));

// Only suggest a complete fridge-ingredient match that uses the item being reminded about.
export function reminderRecipe(itemId: string, ingredients: ReminderIngredient[]) {
  const target = ingredients.find((item) => item.id === itemId);
  if (!target?.expiring) return null;
  const sorted = [...ingredients].sort((a, b) => Number(b.expiring) - Number(a.expiring) || a.best_by.localeCompare(b.best_by) || a.id.localeCompare(b.id));
  const suggestions = catalogue.flatMap((recipe) => {
    const needs: Need[] = recipe.needs;
    for (let targetSlot = 0; targetSlot < needs.length; targetSlot++) {
      if (!matches(target, needs[targetSlot])) continue;
      const pick = (slot: number, used: ReminderIngredient[]): ReminderIngredient[] | null => {
        if (slot === needs.length) return used;
        if (slot === targetSlot) return pick(slot + 1, used);
        for (const ingredient of sorted) {
          if (used.some((item) => item.id === ingredient.id) || !matches(ingredient, needs[slot])) continue;
          const complete = pick(slot + 1, [...used, ingredient]);
          if (complete) return complete;
        }
        return null;
      };
      const picked = pick(0, [target]);
      if (picked) return [{ recipe, picked, expiring: picked.filter((item) => item.expiring) }];
    }
    return [];
  });
  suggestions.sort((a, b) => b.expiring.length - a.expiring.length || b.picked.length - a.picked.length);
  const suggestion = suggestions[0];
  if (!suggestion) return null;
  const names = [...new Set(suggestion.expiring.map((item) => item.name.trim()).filter(Boolean))];
  const namesText = names.length < 3 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  return {
    recipeId: suggestion.recipe.id,
    ingredientIds: suggestion.picked.map((item) => item.id),
    title: `Make ${suggestion.recipe.title.toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase())}`,
    body: `With ${namesText} expiring soon!`,
  };
}

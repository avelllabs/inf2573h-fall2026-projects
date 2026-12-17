import { reminderRecipe, type Ingredient } from './recipe.ts';

const food = (id: string, name: string, category: string, expiring = true): Ingredient =>
  ({ id, name, category, best_by: expiring ? '2030-06-03' : '2030-06-10', expiring });
const spinach = food('spinach', 'Spinach', 'produce');
const cheese = food('cheese', 'Cheddar', 'cheese', false);
const milk = food('milk', 'Milk', 'milk');
function equal(actual: unknown, expected: unknown) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(`Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}

Deno.test('requires all recipe fridge ingredients and the alert item', () => {
  equal(reminderRecipe(spinach.id, [spinach, cheese]), null);
  equal(reminderRecipe('missing', [spinach, cheese, milk]), null);
  equal(reminderRecipe('fish', [food('fish', 'Salmon', 'fish'), spinach, cheese, milk]), null);
  equal(reminderRecipe(cheese.id, [spinach, cheese, milk]), null);
});
Deno.test('prefers expiring batches and never reuses an item for two needs', () => {
  const result = reminderRecipe(spinach.id, [spinach, cheese, milk, food('fresh-milk', 'Milk', 'milk', false)]);
  equal(result?.ingredientIds, ['spinach', 'cheese', 'milk']);
  const creamCheese = food('cream-cheese', 'Cream cheese', 'cheese');
  equal(reminderRecipe(spinach.id, [spinach, creamCheese, { ...creamCheese }]), null);
});
Deno.test('prefers a complete recipe rescuing more expiring items', () => {
  const result = reminderRecipe(spinach.id, [spinach, cheese, milk, food('eggs', 'Eggs', 'egg'), food('bread', 'Bread', 'bread')]);
  equal(result?.recipeId, 'green-pasta');
  const toastie = reminderRecipe(spinach.id, [spinach, food('cheese', 'Cheddar', 'cheese'), { ...milk, expiring: false }, food('bread', 'Bread', 'bread')]);
  equal(toastie?.recipeId, 'toastie');
  equal(toastie?.body, 'With Spinach, Bread and Cheddar expiring soon!');
});
Deno.test('uses catalogue recipes for a single expiring ingredient without claiming fresh dairy is expiring', () => {
  const result = reminderRecipe('banana', [food('banana', 'Bananas', 'produce'), food('yogurt', 'Yogurt', 'yogurt', false)]);
  equal(result?.recipeId, 'fruit-shake');
  equal(result?.title, 'Make Fruit Shake');
  equal(result?.body, 'With Bananas expiring soon!');
});

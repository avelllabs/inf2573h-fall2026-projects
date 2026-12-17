/** Quantified planned recipes. Amounts describe the entire batch, never a logged intake. */
export type RecipeIngredient = {
  name: string; amount: number; unit: 'g' | 'ml';
  state: 'raw' | 'cooked' | 'as_sold' | 'prepared';
  kind: 'ingredient' | 'seasoning'; food_id: string | null;
};
export type QuantifiedRecipe = {
  schema_version: 1; mode: 'home' | 'out'; slot: string; source: 'ai' | 'manual';
  servings: number; portion_servings: number; ingredients: RecipeIngredient[]; steps: string[]; notes: string;
};
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid recipe.');
  return value as Record<string, unknown>;
}
function keys(value: Record<string, unknown>, expected: string[]) {
  if (Object.keys(value).length !== expected.length || expected.some(key => !(key in value))) throw new Error('Invalid recipe fields.');
}
function text(value: unknown, max: number, empty = false): string {
  if (typeof value !== 'string' || value.length > max || (!empty && !value.trim())) throw new Error('Invalid recipe text.');
  return value;
}
function number(value: unknown, min: number, max: number, integer = false): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max ||
      (integer ? !Number.isInteger(value) : Number(value.toFixed(2)) !== value)) throw new Error('Invalid recipe quantity.');
  return value;
}
export function validateRecipe(value: unknown): QuantifiedRecipe {
  const r = record(value);
  keys(r, ['schema_version', 'mode', 'slot', 'source', 'servings', 'portion_servings', 'ingredients', 'steps', 'notes']);
  if (r.schema_version !== 1 || !['home', 'out'].includes(r.mode as string) || !['ai', 'manual'].includes(r.source as string) ||
      !Array.isArray(r.ingredients) || r.ingredients.length > 40 || !Array.isArray(r.steps) || r.steps.length > 30) throw new Error('Invalid recipe.');
  const servings = number(r.servings, 1, 12, true);
  const portion_servings = number(r.portion_servings, 0.25, servings);
  if (r.mode === 'home' ? r.ingredients.length < 1 || r.steps.length < 1 : r.ingredients.length !== 0 || r.steps.length !== 0) throw new Error('Check recipe ingredients and preparation steps.');
  const ingredients = r.ingredients.map(value => {
    const i = record(value); keys(i, ['name', 'amount', 'unit', 'state', 'kind', 'food_id']);
    if (!['g', 'ml'].includes(i.unit as string) || !['raw', 'cooked', 'as_sold', 'prepared'].includes(i.state as string) ||
        !['ingredient', 'seasoning'].includes(i.kind as string) ||
        (i.food_id !== null && (typeof i.food_id !== 'string' || i.food_id.trim() !== i.food_id || !/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,159}$/.test(i.food_id)))) throw new Error('Invalid ingredient measurement.');
    return { name: text(i.name, 160), amount: number(i.amount, 0.01, 10000), unit: i.unit,
      state: i.state, kind: i.kind, food_id: i.food_id } as RecipeIngredient;
  });
  const result: QuantifiedRecipe = { schema_version: 1, mode: r.mode as 'home' | 'out', slot: text(r.slot, 80), source: r.source as 'ai' | 'manual',
    servings, portion_servings, ingredients, steps: r.steps.map(step => text(step, 500)), notes: text(r.notes, 2000, true) };
  if (JSON.stringify(result).length > 20000) throw new Error('This recipe is too long.');
  return result;
}
export function recipeStateLabel(state: RecipeIngredient['state'], language: 'en' | 'zh' = 'en'): string {
  const labels = { raw: ['raw', '生重'], cooked: ['cooked', '熟重'], as_sold: ['as sold', '售卖状态'], prepared: ['prepared', '制作后状态'] };
  return labels[state][language === 'zh' ? 1 : 0];
}
export function recipeText(recipe: QuantifiedRecipe, language: 'en' | 'zh' = 'en'): string {
  const r = validateRecipe(recipe);
  const parts = [language === 'zh' ? `${r.slot} · 共 ${r.servings} 份 · 本餐 ${r.portion_servings} 份` : `${r.slot} · Makes ${r.servings} servings · This meal ${r.portion_servings} servings`];
  if (r.mode === 'out') parts.push(language === 'zh' ? '外食' : 'Eating out');
  else {
    parts.push(...r.ingredients.map(i => `${i.name} · ${i.amount} ${i.unit} · ${recipeStateLabel(i.state, language)}${i.kind === 'seasoning' ? (language === 'zh' ? ' · 调料' : ' · seasoning') : ''}`));
    parts.push(...r.steps.map((step, index) => `${index + 1}. ${step}`));
  }
  if (r.notes) parts.push(r.notes);
  return parts.join('\n');
}
/** Cooked and raw quantities remain separate. No density or cooking-yield conversion is invented. */
export function recipeShoppingItems(recipe: QuantifiedRecipe): { name: string; amount: number; unit: 'g' | 'ml'; state: RecipeIngredient['state']; note: string }[] {
  const r = validateRecipe(recipe);
  return r.ingredients.map(i => {
    // Integer hundredths keep positive half-up rounding identical to PostgreSQL numeric round(...,2).
    const numerator = Math.round(i.amount * 100) * Math.round(r.portion_servings * 100);
    const denominator = 100 * r.servings;
    const amount = Math.floor((2 * numerator + denominator) / (2 * denominator)) / 100;
    if (amount < 0.01) throw new Error('An ingredient is below 0.01 g/ml for this portion. Adjust the planned quantity before adding the shopping list.');
    return { name: i.name, amount, unit: i.unit, state: i.state, note: i.kind === 'seasoning' ? 'Seasoning' : '' };
  });
}

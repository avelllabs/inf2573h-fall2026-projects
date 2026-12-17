import type { StructuredPlan } from '../../../shared/coach';
import { recipeText } from '../../../shared/recipes';
import type { FoodPlanItem } from '../../../shared/nutrition';

export type MealRecipe = { mode: 'home' | 'out'; slot: string; ingredients: string; steps: string[]; notes: string };
const prefix = '<!-- form-meal:v1 -->\n';
const suffix = '\n<!-- /form-meal:v1 -->';
function isRecipe(value: unknown): value is MealRecipe {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const recipe = value as Record<string, unknown>;
  const fields = ['mode', 'slot', 'ingredients', 'steps', 'notes'];
  return Object.keys(recipe).length === fields.length && Object.keys(recipe).every(key => fields.includes(key)) &&
    (recipe.mode === 'home' || recipe.mode === 'out') && typeof recipe.slot === 'string' && Boolean(recipe.slot.trim()) && recipe.slot.length <= 80 &&
    typeof recipe.ingredients === 'string' && typeof recipe.notes === 'string' && Array.isArray(recipe.steps) &&
    recipe.steps.every(step => typeof step === 'string') &&
    (recipe.mode === 'out' || Boolean(recipe.ingredients.trim()) && recipe.steps.length > 0 && recipe.steps.length <= 30 && recipe.steps.every(step => Boolean(step.trim())));
}
function withoutExternalCooking(recipe: MealRecipe): MealRecipe {
  return { mode: recipe.mode, slot: recipe.slot, ingredients: recipe.mode === 'out' ? '' : recipe.ingredients,
    steps: recipe.mode === 'out' ? [] : [...recipe.steps], notes: recipe.notes };
}
export function encodeMeal(recipe: MealRecipe): string {
  if (!isRecipe(recipe)) throw new Error('Complete the meal and keep its recipe within 2,000 characters.');
  const text = prefix + JSON.stringify(withoutExternalCooking(recipe)) + suffix;
  if (text.length > 2000) throw new Error('Complete the meal and keep its recipe within 2,000 characters.');
  return text;
}
export function decodeMeal(details: string): MealRecipe | null {
  if (details.length > 2000 || !details.startsWith(prefix) || !details.endsWith(suffix)) return null;
  try {
    const value = JSON.parse(details.slice(prefix.length, -suffix.length));
    return isRecipe(value) ? withoutExternalCooking(value) : null;
  } catch { return null; }
}
export function recipeSteps(details: string): string[] {
  const recipe = decodeMeal(details);
  if (recipe) return recipe.mode === 'home' ? recipe.steps : [];
  // Existing AI prose is displayed as authored. Only explicit numbered lines become steps.
  return details.split('\n').filter(line => /^\s*\d+[.)、]\s*\S/.test(line)).map(line => line.replace(/^\s*\d+[.)、]\s*/, ''));
}
const instructionLabels = {
  en: { schedule: 'Current meal schedule', notes: 'Plan notes and previous context (use the current meals above)' },
  zh: { schedule: '当前餐食安排', notes: '计划备注与原有说明（以当前餐食安排为准）' },
};
const instructionEnd = '\n<!-- /form-meal-plan:v1 -->';

/** Split only our entire length-checked envelope; arbitrary legacy prose stays intact. */
export function parseMealInstructions(instructions: string): { schedule: string; notes: string } | null {
  const match = /^<!-- form-meal-plan:v1 locale=(en|zh) schedule=(\d{1,5}) notes=(\d{1,5}) -->\n/.exec(instructions);
  if (!match || instructions.length > 10000) return null;
  const labels = instructionLabels[match[1] as 'en' | 'zh'];
  const start = match[0] + labels.schedule + '\n';
  const divider = '\n\n' + labels.notes + '\n';
  const scheduleEnd = start.length + Number(match[2]);
  const notesStart = scheduleEnd + divider.length;
  const notesEnd = notesStart + Number(match[3]);
  if (!instructions.startsWith(start) || instructions.slice(scheduleEnd, notesStart) !== divider || instructions.slice(notesEnd) !== instructionEnd) return null;
  return { schedule: instructions.slice(start.length, scheduleEnd), notes: instructions.slice(notesStart, notesEnd) };
}

/** Imported text is kept as editable context rather than silently discarded or guessed apart. */
export function mealPlanNotes(instructions: string): string {
  return parseMealInstructions(instructions)?.notes ?? instructions;
}

/** Current structured portion is authoritative; prior prose survives as explicitly labelled context. */
export function foodPlanNotes(details: string): string {
  const match = /^<!-- form-food-portion:v1 header=(\d{1,4}) notes=(\d{1,4}) -->\n/.exec(details);
  if (!match || details.length > 2000) return details;
  const start = match[0].length + Number(match[1]);
  const end = start + Number(match[2]);
  return details.slice(end) === '\n<!-- /form-food-portion:v1 -->' ? details.slice(start, end) : details;
}
export function foodPlanDetails(food: FoodPlanItem, notes: string, language: 'en' | 'zh' = 'en'): string {
  const header = language === 'zh' ? `当前计划份量：${food.quantity} ${food.unit}\n原有说明（份量以上方为准）：\n` : `Current planned portion: ${food.quantity} ${food.unit}\nEarlier notes (use the current portion above):\n`;
  const details = `<!-- form-food-portion:v1 header=${header.length} notes=${notes.length} -->\n${header}${notes}\n<!-- /form-food-portion:v1 -->`;
  if (details.length > 2000) throw new Error('This food description is too long.');
  return details;
}

/** Preserve fractional legacy preparation times; blank remains unknown rather than zero. */
export function parseMealMinutes(value: string): number | null {
  if (!value.trim()) return null;
  if (!/^\d+(?:\.\d+)?$/.test(value.trim())) throw new Error('Use a preparation time from 0 to 240 minutes.');
  const minutes = Number(value);
  if (!Number.isFinite(minutes) || minutes < 0 || minutes > 240) throw new Error('Use a preparation time from 0 to 240 minutes.');
  return minutes;
}

export function mealInstructions(items: StructuredPlan['items'], notes: string, language: 'en' | 'zh' = 'en') {
  const schedule = items.map(item => {
    if (item.recipe) return `${[item.day, item.label].filter(Boolean).join(' · ')}\n${recipeText(item.recipe, language)}`;
    const recipe = decodeMeal(item.details);
    return `${[item.day, recipe?.slot, item.label].filter(Boolean).join(' · ')}\n${recipe ? [recipe.mode === 'out' ? 'Eating out / 外食' : recipe.ingredients, ...(recipe.mode === 'home' ? recipe.steps.map((step, i) => `${i + 1}. ${step}`) : []), recipe.notes].filter(Boolean).join('\n') : item.details}`;
  }).join('\n\n');
  const labels = instructionLabels[language];
  const instructions = `<!-- form-meal-plan:v1 locale=${language} schedule=${schedule.length} notes=${notes.length} -->\n${labels.schedule}\n${schedule}\n\n${labels.notes}\n${notes}${instructionEnd}`;
  if (instructions.length > 10000) throw new Error('This plan is too long. Split it into shorter plans.');
  return instructions;
}

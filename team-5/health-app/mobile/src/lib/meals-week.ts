import type { QuantifiedRecipe } from '../../../shared/recipes';
import { mealTemplateFacts } from '../../../shared/meal-catalog';
import { scaleNutrients, sumNutrients, type Nutrients, type NutritionTotals, type ShoppingItem } from '../../../shared/nutrition';
import { parseLocalDate } from './journal-data';
import { itemIdentity, type DayItem } from './plan-dashboard';
import { planningWeekDates } from './week-planning';
import { decodeMeal, type MealRecipe } from './meal-editor';
import { MEAL_SLOTS, MEAL_SLOT_LABELS, mealSlotOf, portionIngredients, portionWeightText, type MealSlot, type PortionIngredient } from './meal-slots';

export type MealsSegment = 'week' | 'recipes' | 'shopping';
export const rowKey = (row: Pick<DayItem, 'plan' | 'index'>) => itemIdentity(row.plan.id, row.plan.version, row.index);
const isDone = (row: DayItem) => row.progress?.status === 'done' && row.progress.local_date === row.date;
const slotRank = (row: DayItem) => { const slot = mealSlotOf(row); return slot ? MEAL_SLOTS.indexOf(slot) : MEAL_SLOTS.length; };
/** Dated rows first in calendar order, then by slot; ties keep their plan order (Array.sort is stable). */
const byDateAndSlot = (a: DayItem, b: DayItem) => a.date === b.date ? slotRank(a) - slotRank(b) : a.date === null ? 1 : b.date === null ? -1 : a.date.localeCompare(b.date);

/** Active planned meals only; workouts and deleted plans never reach Meals. */
export function mealRows(items: DayItem[]): DayItem[] {
  return items.filter(row => row.plan.kind === 'meal' && !row.plan.deleted_at);
}
/** Monday–Sunday calendar dates for the week containing `date`, each with the number of meals dated that day. */
export function mealWeekDays(items: DayItem[], date: string): { date: string; meals: number }[] {
  const meals = mealRows(items);
  return planningWeekDates(date).map(day => ({ date: day, meals: meals.filter(row => row.date === day).length }));
}
export type SlotGroups = Record<MealSlot | 'other', DayItem[]>;
/** One day's meals by the slot the person or coach wrote. An unrecognised slot goes to Other instead of being guessed from the time. */
export function mealsBySlot(items: DayItem[], date: string): SlotGroups {
  const groups: SlotGroups = { breakfast: [], lunch: [], dinner: [], snack: [], other: [] };
  for (const row of mealRows(items)) if (row.date === date) groups[mealSlotOf(row) ?? 'other'].push(row);
  return groups;
}
/** Saved labels and exact bundled recipes resolve locally. Other recipes remain unknown. */
export function plannedFoodNutrients(row: DayItem): Nutrients | null {
  const food = row.item.food;
  if (!food) return row.item.recipe ? mealTemplateFacts(row.item.recipe)?.nutrients ?? null : null;
  try { return scaleNutrients(food.facts, food.quantity, food.unit); } catch { return null; }
}
/** Sum source-backed planned portions; unknown meals remain explicit, separate from intake. */
export function plannedNutrition(rows: DayItem[]): { totals: NutritionTotals; labelled: number; unknown: number } {
  const known = rows.map(plannedFoodNutrients).filter((value): value is Nutrients => value !== null);
  return { totals: sumNutrients(known), labelled: known.length, unknown: rows.length - known.length };
}
/** Same rule as the meal detail sheet: a measured home recipe or a saved food can send its own ingredients to shopping. */
export const canShop = (row: DayItem) => row.item.recipe?.mode === 'home' || Boolean(row.item.food);
/** Meals dated today or later that are not marked done, in date and slot order. */
export function upcomingMeals(items: DayItem[], today: string): DayItem[] {
  if (!parseLocalDate(today)) return [];
  return mealRows(items).filter(row => row.date !== null && row.date >= today && !isDone(row)).sort(byDateAndSlot);
}
export type ShoppingSource = Pick<ShoppingItem, 'source_plan_id' | 'source_plan_version' | 'source_item_index'>;
export const shoppingSourceKey = (row: ShoppingSource) => row.source_plan_id && row.source_plan_version != null && row.source_item_index != null ? itemIdentity(row.source_plan_id, row.source_plan_version, row.source_item_index) : null;
/** Shopping rows that came from an upcoming meal's exact plan version. Everything else is counted for the whole list, not dropped. */
export function upcomingShopping<T extends ShoppingSource>(rows: T[], items: DayItem[], today: string): { matched: { row: T; meal: DayItem }[]; meals: number; other: number } {
  const upcoming = upcomingMeals(items, today);
  const order = new Map(upcoming.map((row, index) => [rowKey(row), index]));
  const matched = rows.flatMap((row, position) => {
    const key = shoppingSourceKey(row); const index = key === null ? undefined : order.get(key);
    return index === undefined ? [] : [{ row, meal: upcoming[index], index, position }];
  }).sort((a, b) => a.index - b.index || a.position - b.position).map(({ row, meal }) => ({ row, meal }));
  return { matched, meals: new Set(matched.map(entry => rowKey(entry.meal))).size, other: rows.length - matched.length };
}
/** Upcoming meals that can add measured ingredients but have nothing from that exact plan item on the list yet. */
export function shoppingCandidates(items: DayItem[], today: string, onList: Iterable<string>): DayItem[] {
  const listed = new Set(onList);
  return upcomingMeals(items, today).filter(row => canShop(row) && !listed.has(rowKey(row)));
}
export type PlanRecipe = { key: string; name: string; recipe: QuantifiedRecipe | null; legacy: MealRecipe | null; rows: DayItem[]; ingredients: PortionIngredient[]; weight: string; next: string | null };
const normalizeName = (value: string) => value.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();
const latest = (rows: DayItem[]) => rows.reduce<string | null>((last, row) => row.date !== null && (last === null || row.date > last) ? row.date : last, null);
/** Distinct home recipes across every planned meal. Same dish, batch, portion, ingredients and steps → one entry listing each planned row. */
export function planRecipes(items: DayItem[], today: string): PlanRecipe[] {
  const groups = new Map<string, PlanRecipe>();
  for (const row of mealRows(items)) {
    const recipe = row.item.recipe?.mode === 'home' ? row.item.recipe : null;
    const legacy = row.item.recipe || row.item.food ? null : decodeMeal(row.item.details);
    if (!recipe && legacy?.mode !== 'home') continue;
    const key = JSON.stringify(recipe
      ? ['recipe', normalizeName(row.item.label), recipe.servings, recipe.portion_servings, recipe.ingredients.map(i => [normalizeName(i.name), i.amount, i.unit, i.state, i.kind]), recipe.steps, recipe.notes]
      : ['text', normalizeName(row.item.label), legacy!.ingredients, legacy!.steps, legacy!.notes]);
    const group = groups.get(key);
    if (group) { group.rows.push(row); continue; }
    const ingredients = recipe ? portionIngredients(recipe) : [];
    groups.set(key, { key, name: row.item.label.trim() || row.plan.title, recipe, legacy: recipe ? null : legacy, rows: [row], ingredients, weight: portionWeightText(ingredients), next: null });
  }
  const list = [...groups.values()];
  for (const group of list) { group.rows.sort(byDateAndSlot); group.next = group.rows.find(row => row.date !== null && row.date >= today)?.date ?? null; }
  // Next planned date first, then recipes only planned in the past (most recent first), then undated plans.
  return list.sort((a, b) => {
    if (a.next || b.next) return !a.next ? 1 : !b.next ? -1 : a.next.localeCompare(b.next);
    const la = latest(a.rows), lb = latest(b.rows);
    return la === lb ? 0 : la === null ? 1 : lb === null ? -1 : lb.localeCompare(la);
  });
}
const WEEKDAYS = { en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], zh: ['周日', '周一', '周二', '周三', '周四', '周五', '周六'] };
/** Prefilled coach message for one day. It only fills the composer; the coach answers with a draft the person confirms. */
export function replanDraft(language: 'en' | 'zh', date: string, items: DayItem[]): string {
  const parsed = parseLocalDate(date);
  if (!parsed) return '';
  const zh = language === 'zh', week = planningWeekDates(date), groups = mealsBySlot(items, date);
  const names = (rows: DayItem[]) => rows.map(row => row.item.label.trim()).filter(Boolean).join(zh ? '、' : ', ');
  const parts = MEAL_SLOTS.map(slot => `${MEAL_SLOT_LABELS[slot][zh ? 1 : 0]}${zh ? '：' : ': '}${names(groups[slot]) || (zh ? '暂无' : 'nothing yet')}`);
  if (groups.other.length) parts.push(`${zh ? '其他：' : 'Other: '}${names(groups.other)}`);
  const day = WEEKDAYS[language][parsed.getDay()];
  return zh
    ? `请帮我重新安排 ${date}（${day}）的饮食，这一周是 ${week[0]} 至 ${week[6]}。目前安排——${parts.join('；')}。请参考我的每日营养目标，食材写明克数或毫升，先给我草稿，我确认后再保存。`
    : `Please re-plan my meals for ${day} ${date} (week of ${week[0]} to ${week[6]}). Currently planned — ${parts.join('; ')}. Keep my daily targets in mind, give ingredient amounts in g or ml, and show me a draft before anything is saved.`;
}
/** Prefilled coach message for planning a week around the recipes already in the person's plans. */
export function recipesDraft(language: 'en' | 'zh', date: string, recipeNames: string[]): string {
  const week = planningWeekDates(date);
  if (!week.length) return '';
  const zh = language === 'zh', names = [...new Set(recipeNames.map(name => name.trim()).filter(Boolean))].slice(0, 8);
  return zh
    ? `请帮我安排 ${week[0]} 至 ${week[6]} 这一周的饮食。${names.length ? `计划里已有的菜谱：${names.join('、')}。` : ''}请推荐写明克数或毫升的家常菜谱，先给我草稿，我确认后再保存。`
    : `Help me plan meals for the week of ${week[0]} to ${week[6]}.${names.length ? ` Recipes already in my plans: ${names.join(', ')}.` : ''} Suggest home recipes with ingredient amounts in g or ml, and show me a draft before anything is saved.`;
}

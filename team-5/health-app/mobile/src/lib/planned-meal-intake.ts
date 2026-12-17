import * as Crypto from 'expo-crypto';
import { emptyNutrients, validLocalDate, validateFoodPlanItem, type FoodEntry, type FoodEntryDraft } from '../../../shared/nutrition';
import { accountRequest, assertRequestAccount } from './account-request';
import { mealSlotOf } from './meal-slots';
import { lookupFood } from './food-search';
import { recipeNutrition } from './recipe-nutrition';
import { mealTemplateFacts } from '../../../shared/meal-catalog';
import type { DayItem } from './plan-dashboard';
import type { PlanProgress, ProgressInput } from './wellness';

export type PlannedMealIntake = { userId: string; food: FoodEntryDraft; progress: ProgressInput };

/** One deterministic UUID per account, exact plan item/version and scheduled date.
 * This makes a retry after an app restart (or on another device) the same intake.
 * UUID version 8 holds a truncated SHA-256 digest, not a generated random ID. */
export async function preparePlannedMealIntake(userId: string, row: DayItem, today: string): Promise<PlannedMealIntake> {
  if (!userId || row.plan.kind !== 'meal' || row.plan.deleted_at || !validLocalDate(row.date) || !validLocalDate(today) || row.date > today) {
    throw new Error('Choose a planned meal dated today or earlier before marking it eaten.');
  }
  const slot = mealSlotOf(row);
  if (!slot) throw new Error('Set a meal time (breakfast, lunch, dinner or snack) before marking this meal eaten.');
  const key = ['forme-planned-meal-v1', userId, row.plan.id, row.plan.version, row.index, row.date].join(':');
  const hash = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, key);
  const id = `${hash.slice(0, 8)}-${hash.slice(8, 12)}-8${hash.slice(13, 16)}-${((parseInt(hash[16], 16) & 3) | 8).toString(16)}${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
  const note = `Planned meal ${row.plan.id} v${row.plan.version}, item ${row.index}, ${row.date}.`;
  const progress: ProgressInput = { plan_id: row.plan.id, plan_version: row.plan.version, item_index: row.index, status: 'done', local_date: row.date };
  const account = await accountRequest();
  if (account.userId !== userId) throw new Error('Your account changed. Reopen this meal before recording.');
  const existing = await account.db.from('food_entries').select('*').eq('user_id', userId).eq('id', id).maybeSingle().setHeader('Authorization', account.authorization);
  await assertRequestAccount(account);
  if (existing.error) throw new Error('Could not check whether this meal was already recorded. Try Mark as eaten again.');
  if (existing.data) {
    const entry = existing.data as FoodEntry;
    if (entry.id !== id || entry.user_id !== userId || entry.local_date !== row.date || entry.meal_slot !== slot || entry.note !== note || entry.deleted_at || !validateFoodPlanItem({ quantity: entry.quantity, unit: entry.unit, facts: entry.facts })) throw new Error('This meal record has changed. Review your food diary before recording again.');
    // Recover the original snapshot, even if source nutrition changed after a lost response.
    return JSON.parse(JSON.stringify({ userId, food: { id, localDate: entry.local_date, mealSlot: entry.meal_slot, quantity: entry.quantity, unit: entry.unit, facts: entry.facts, note: entry.note }, progress })) as PlannedMealIntake;
  }
  let saved = row.item.food;
  if (saved && !validateFoodPlanItem(saved)) throw new Error('This meal has an invalid food label. Review its portion before recording.');
  const recipe = row.item.recipe;
  const templateFacts = recipe ? mealTemplateFacts(recipe) : null;
  if (!saved && templateFacts) saved = { quantity: 1, unit: 'serving', facts: templateFacts };
  if (!saved && recipe?.mode === 'home' && recipe.ingredients.length && recipe.ingredients.every(ingredient => ingredient.food_id)) {
    const ids = [...new Set(recipe.ingredients.map(ingredient => ingredient.food_id!))];
    const foods = new Map<string, FoodEntryDraft['facts']>();
    for (let index = 0; index < ids.length; index += 4) {
      const batch = await Promise.all(ids.slice(index, index + 4).map(id => lookupFood({ id })));
      await assertRequestAccount(account);
      for (const result of batch) if (result.food?.foodId) foods.set(result.food.foodId, result.food);
    }
    const result = recipeNutrition(row.item.label, recipe, foods);
    if (result.available) saved = { quantity: 1, unit: 'serving', facts: result.facts };
  }
  const food: FoodEntryDraft = {
    id, localDate: row.date, mealSlot: slot, quantity: saved?.quantity ?? 1, unit: saved?.unit ?? 'serving',
    facts: saved?.facts ?? {
      schemaVersion: 1, foodId: null, name: row.item.label.slice(0, 240), brand: null, barcode: null,
      serving: { amount: 1, unit: 'serving', household: 'One planned meal' }, state: 'prepared', nutrients: emptyNutrients(),
      source: { kind: 'user_label', reference: 'User marked the planned meal eaten; no nutrition label was supplied.', retrievedAt: null },
      notes: 'Meal participation only. Calories and nutrients are unavailable; no portion weight is inferred.',
    },
    note,
  };
  // Freeze the wire payload so edits/catalog changes cannot mutate an uncertain retry.
  return JSON.parse(JSON.stringify({ userId, food, progress })) as PlannedMealIntake;
}

/** Ordered idempotent writes: intake is confirmed first, then visible plan completion.
 * If completion fails, retry this exact draft; the existing intake ID cannot duplicate.
 * Both calls keep one account token; a sign-in change cannot redirect the second write. */
export async function savePlannedMealIntake(draft: PlannedMealIntake): Promise<{ entry: FoodEntry; progress: PlanProgress }> {
  const account = await accountRequest();
  if (account.userId !== draft.userId) throw new Error('Your account changed. Reopen this meal before recording.');
  const f = draft.food;
  const intake = await account.db.rpc('log_food_entry', { p_id: f.id, p_local_date: f.localDate, p_meal_slot: f.mealSlot, p_quantity: f.quantity, p_unit: f.unit, p_facts: f.facts, p_note: f.note }).setHeader('Authorization', account.authorization);
  await assertRequestAccount(account);
  if (intake.error) throw new Error(intake.error.message);
  const entry = (Array.isArray(intake.data) ? intake.data[0] : intake.data) as FoodEntry | null;
  if (!entry || entry.user_id !== draft.userId || entry.id !== f.id || entry.local_date !== f.localDate || entry.deleted_at) throw new Error('The intake receipt could not be verified. Retry marking this meal eaten.');
  const p = draft.progress;
  const completion = await account.db.rpc('save_plan_progress', { p_plan_id: p.plan_id, p_plan_version: p.plan_version, p_item_index: p.item_index, p_status: p.status, p_local_date: p.local_date }).setHeader('Authorization', account.authorization);
  await assertRequestAccount(account);
  if (completion.error && ['40001', '42501'].includes(completion.error.code)) throw new Error('Intake saved. This plan changed or is no longer available. Refresh your plans; the food diary entry is already recorded.');
  if (completion.error) throw new Error('Intake saved. Meal completion could not be confirmed; retry Mark as eaten to finish without adding intake twice.');
  const progress = (Array.isArray(completion.data) ? completion.data[0] : completion.data) as PlanProgress | null;
  if (!progress || progress.user_id !== draft.userId || progress.plan_id !== p.plan_id || progress.plan_version !== p.plan_version || progress.item_index !== p.item_index || progress.local_date !== p.local_date || progress.status !== 'done') throw new Error('Intake saved. The completion receipt could not be verified; retry Mark as eaten.');
  return { entry, progress };
}

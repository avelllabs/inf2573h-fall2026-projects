import type { StructuredPlan } from '../../../shared/coach';
import type { ItemSchedule } from './plan-dashboard';
import { accountRequest, assertRequestAccount } from './account-request';

export type Plan = { id: string; title: string; kind: 'workout' | 'meal'; instructions: string; version: number; updated_at: string; deleted_at?: string | null; structured_payload?: StructuredPlan | null };
export type Meal = { id: string; name: string; kcal: number; protein_g: number; carbs_g: number; fat_g: number; logged_at: string; nutrition_source?: 'manual' | 'photo_estimate'; estimated_kcal_low?: number | null; estimated_kcal_high?: number | null; portion_note?: string | null; photo_request_id?: string | null };
export type Activity = { id: string; name: string; minutes: number; logged_at: string };
export type Revision = { kind?: 'workout' | 'meal'; plan_id: string; version: number; title: string; instructions: string; created_at: string; structured_payload?: StructuredPlan | null };
export type Dashboard = { plans: Plan[]; meals: Meal[]; activities: Activity[]; coins: number };
function fail(error: {message: string; code?: string} | null) {
  if (error?.code === '40001') throw new Error('This plan changed on another device. Refresh before saving again.');
  if (error) throw new Error(error.message);
}
export async function loadDashboard(): Promise<Dashboard> {
  const account = await accountRequest(); const { db, userId, authorization } = account;
  const results = await Promise.all([
    db.from('plans').select('*').eq('user_id',userId).order('updated_at', {ascending: false}).limit(100).setHeader('Authorization',authorization),
    db.from('meals').select('*').eq('user_id',userId).order('logged_at', {ascending: false}).limit(30).setHeader('Authorization',authorization),
    db.from('activities').select('*').eq('user_id',userId).order('logged_at', {ascending: false}).limit(30).setHeader('Authorization',authorization),
    db.rpc('reward_balance').setHeader('Authorization',authorization),
  ]);
  await assertRequestAccount(account);
  results.forEach(result => fail(result.error));
  return {plans: results[0].data ?? [], meals: results[1].data ?? [], activities: results[2].data ?? [], coins: Number(results[3].data ?? 0)};
}
export async function loadPlan(planId: string): Promise<Plan|null> {
  const account = await accountRequest();
  const { data, error } = await account.db.from('plans').select('*').eq('user_id',account.userId).eq('id',planId).maybeSingle().setHeader('Authorization',account.authorization);
  await assertRequestAccount(account); fail(error); return data as Plan|null;
}
async function write(name: string, args: Record<string,unknown>): Promise<void> {
  const account = await accountRequest();
  const {error} = await account.db.rpc(name,args).setHeader('Authorization',account.authorization);
  await assertRequestAccount(account); fail(error);
}
export async function savePlan(plan: {id: string; title: string; kind: Plan['kind']; instructions: string; version: number; structured_payload?: StructuredPlan | null}) {
  if (plan.structured_payload) {
    await write(plan.kind === 'workout' ? 'save_workout_plan' : 'save_meal_plan', {
      p_id: plan.id, p_title: plan.title.trim(), p_instructions: plan.instructions.trim(),
      p_expected_version: plan.version, p_structure: plan.structured_payload,
    }); return;
  }
  await write('save_plan', {p_id: plan.id, p_title: plan.title.trim(), p_kind: plan.kind, p_instructions: plan.instructions.trim(), p_expected_version: plan.version});
}
export async function history(planId: string): Promise<Revision[]> {
  const account=await accountRequest();
  const {data,error}=await account.db.from('plan_versions').select('*').eq('user_id',account.userId).eq('plan_id',planId).order('version',{ascending:false}).limit(20).setHeader('Authorization',account.authorization);
  await assertRequestAccount(account);fail(error);return data ?? [];
}
export async function logMeal(meal: Omit<Meal,'logged_at'>) {
  await write('log_meal',{p_id:meal.id,p_name:meal.name.trim(),p_kcal:meal.kcal,p_protein_g:meal.protein_g,p_carbs_g:meal.carbs_g,p_fat_g:meal.fat_g});
}
export async function logActivity(activity: Omit<Activity,'logged_at'>) {
  await write('log_activity',{p_id:activity.id,p_name:activity.name.trim(),p_minutes:activity.minutes});
}
export async function checkIn(energy: number) {
  await write('daily_check_in',{p_energy:energy});
}

export async function removePlan(plan: Pick<Plan, 'id' | 'version'>): Promise<void> {
 await write('remove_plan', { p_id: plan.id, p_expected_version: plan.version });
}
export async function loadSchedules(): Promise<ItemSchedule[]> {
 const account=await accountRequest();
 const rows: ItemSchedule[] = [];
 for (let offset=0; ; offset+=500) {
  const { data, error } = await account.db.from('plan_item_schedule').select('plan_id,plan_version,item_index,local_date').eq('user_id',account.userId).order('plan_id').order('plan_version').order('item_index').range(offset,offset+499).setHeader('Authorization',account.authorization);
  await assertRequestAccount(account); fail(error);
  const page=(data ?? []) as ItemSchedule[]; rows.push(...page); if(page.length<500) return rows;
 }
}
export async function saveSchedule(plan: Pick<Plan, 'id' | 'version'>, dates: string[]): Promise<void> {
 await write('save_plan_schedule', { p_id: plan.id, p_expected_version: plan.version, p_dates: dates });
}

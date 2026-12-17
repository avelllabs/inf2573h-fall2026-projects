import type { Activity, Meal } from './api';
import { supabase } from './supabase';

/** Preferences are user-supplied context, never authorization or medical targets. */
export type WellnessProfile = {
  user_id: string;
  goal: string | null;
  experience: string | null;
  available_minutes: number | null;
  equipment: string | null;
  diet_preferences: string | null;
  cuisine_preferences: string | null;
  meals_per_day: number | null;
  allergies: string | null;
  considerations: string | null;
  plan_period: string | null;
  assistant_name: string | null;
  sleep_target_hours: number | null;
  /** Local 24-hour clock preferences (HH:mm), independent of dates and timezones. */
  usual_bedtime: string | null;
  usual_wake_time: string | null;
  onboarding_completed_at: string | null;
  updated_at: string;
};
export type ProfileInput = Partial<Omit<WellnessProfile, 'user_id' | 'updated_at'>>;
export type SleepRecord = {
  id: string; user_id: string; local_date: string; hours: number; quality: number | null;
  created_at: string; updated_at: string;
};
export type SleepInput = { local_date: string; hours: number; quality?: number | null };
export type ProgressStatus = 'done' | 'partial' | 'skipped';
export type PlanProgress = {
  id: string; user_id: string; plan_id: string; plan_version: number; item_index: number;
  item_label: string; status: ProgressStatus; local_date: string; created_at: string; updated_at: string;
};
export type ProgressInput = Pick<PlanProgress, 'plan_id' | 'plan_version' | 'item_index' | 'status' | 'local_date'>;
export type CheckInRecord = { user_id: string; day: string; energy: number };
export type JournalMonth = {
  meals: Meal[]; activities: Activity[]; checkIns: CheckInRecord[];
  sleep: SleepRecord[]; progress: PlanProgress[];
};
type DbError = { message: string; code?: string } | null;
function db() {
  if (!supabase) throw new Error('The service is not configured yet.');
  return supabase;
}
function fail(error: DbError) {
  if (error?.code === '40001') throw new Error('This plan changed on another device. Refresh before saving again.');
  if (error) throw new Error(error.message);
}
function receipt<T>(data: unknown, error: DbError): T {
  fail(error);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new Error('The service returned no saved record. Refresh before retrying.');
  return row as T;
}
const PAGE_SIZE = 500;
/** Fetch all matching rows. Stable secondary keys avoid losing equal-timestamp records. */
async function allPages<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: DbError }>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const result = await page(from, from + PAGE_SIZE - 1);
    fail(result.error);
    const next = (result.data ?? []) as T[];
    rows.push(...next);
    if (next.length < PAGE_SIZE) return rows;
  }
}
function dateKey(date: Date) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}
export async function loadProfile(): Promise<WellnessProfile | null> {
  const { data, error } = await db().from('wellness_profiles').select('*').maybeSingle();
  fail(error);
  return data;
}
/** Omitted fields remain unchanged, including onboarding and sleep preferences. Null clears one field. */
export async function saveProfile(patch: ProfileInput): Promise<WellnessProfile> {
  const { data, error } = await db().rpc('save_wellness_profile', { p_patch: patch });
  return receipt<WellnessProfile>(data, error);
}
export async function loadSleep(fromDate?: string, toDateExclusive?: string): Promise<SleepRecord[]> {
  return allPages<SleepRecord>((from, to) => {
    let query = db().from('sleep_records').select('*').order('local_date', { ascending: false }).order('id');
    if (fromDate) query = query.gte('local_date', fromDate);
    if (toDateExclusive) query = query.lt('local_date', toDateExclusive);
    return query.range(from, to);
  });
}
/** One record per local date: retry/update keeps the record ID. No reward is fabricated. */
export async function saveSleep(input: SleepInput): Promise<SleepRecord> {
  const { data, error } = await db().rpc('save_sleep', {
    p_local_date: input.local_date, p_hours: input.hours, p_quality: input.quality ?? null,
  });
  return receipt<SleepRecord>(data, error);
}
export async function loadProgress(planId?: string): Promise<PlanProgress[]> {
  return allPages<PlanProgress>((from, to) => {
    let query = db().from('plan_progress').select('*').order('local_date', { ascending: false }).order('id');
    if (planId) query = query.eq('plan_id', planId);
    return query.range(from, to);
  });
}
/** The database checks plan ownership/version/item and supplies the trusted label snapshot. */
export async function saveProgress(input: ProgressInput): Promise<PlanProgress> {
  const { data, error } = await db().rpc('save_plan_progress', {
    p_plan_id: input.plan_id, p_plan_version: input.plan_version, p_item_index: input.item_index,
    p_status: input.status, p_local_date: input.local_date,
  });
  return receipt<PlanProgress>(data, error);
}
/** Correct an accidental status on the current plan version; actual meal/activity logs are untouched. */
export async function clearProgress(input: Pick<ProgressInput, 'plan_id' | 'plan_version' | 'item_index'>): Promise<void> {
  const { error } = await db().rpc('clear_plan_progress', {
    p_plan_id: input.plan_id, p_plan_version: input.plan_version, p_item_index: input.item_index,
  });
  fail(error);
}
/**
 * Month is 1–12. Timestamp logs use device-local midnight boundaries (including DST).
 * Sleep/progress use explicit local dates; legacy check-ins retain their UTC day key.
 * Unlike the dashboard's latest-30 preview, every matching month page is loaded.
 */
export async function loadJournalMonth(year: number, month: number): Promise<JournalMonth> {
  if (!Number.isInteger(year) || year < 1900 || year > 2100 || !Number.isInteger(month) || month < 1 || month > 12) {
    throw new Error('Choose a valid calendar month.');
  }
  const first = new Date(year, month - 1, 1);
  const next = new Date(year, month, 1);
  const start = first.toISOString(), end = next.toISOString();
  const startDate = dateKey(first), endDate = dateKey(next);
  const [meals, activities, checkIns, sleep, progress] = await Promise.all([
    allPages<Meal>((from, to) => db().from('meals').select('*').gte('logged_at', start).lt('logged_at', end).order('logged_at').order('id').range(from, to)),
    allPages<Activity>((from, to) => db().from('activities').select('*').gte('logged_at', start).lt('logged_at', end).order('logged_at').order('id').range(from, to)),
    allPages<CheckInRecord>((from, to) => db().from('check_ins').select('*').gte('day', startDate).lt('day', endDate).order('day').range(from, to)),
    loadSleep(startDate, endDate),
    allPages<PlanProgress>((from, to) => db().from('plan_progress').select('*').gte('local_date', startDate).lt('local_date', endDate).order('local_date').order('id').range(from, to)),
  ]);
  return { meals, activities, checkIns, sleep, progress };
}

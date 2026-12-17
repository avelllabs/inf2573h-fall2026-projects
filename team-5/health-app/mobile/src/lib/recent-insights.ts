import type { Activity, Meal } from './api';
import type { FoodEntry } from '../../../shared/nutrition';

export const INSIGHT_WINDOW_DAYS = 7;
export const INSIGHT_MIN_LOGGED_DAYS = 3;
export type InsightCoverage = 'complete' | 'preview';
export type InsightDay = { date: string; meals: number; activities: number; activityMinutes: number };
export type RecentInsights = {
  startDate: string; endDate: string; coverage: InsightCoverage; days: InsightDay[];
  mealDays: number; activityDays: number; mealCount: number; activityCount: number;
  activityMinutes: number; mealReady: boolean; activityReady: boolean; reportReady: boolean;
};

function dateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** Calendar arithmetic preserves seven local days across DST; no fixed 168-hour assumption. */
export function recentInsightWindow(now = new Date()) {
  if (!Number.isFinite(now.getTime())) throw new Error('A valid reference time is required.');
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (INSIGHT_WINDOW_DAYS - 1));
  const endExclusive = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return { start, endExclusive, startDate: dateKey(start), endDate: dateKey(now) };
}

// Database timestamps carry an explicit offset. Reject date-only or ambiguous local strings.
function timestamp(value: string) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return NaN;
  const [year, month, day] = value.slice(0, 10).split('-').map(Number);
  const calendar = new Date(0);
  calendar.setUTCFullYear(year, month - 1, day);
  if (calendar.getUTCFullYear() !== year || calendar.getUTCMonth() !== month - 1 || calendar.getUTCDate() !== day || Number(value.slice(11, 13)) > 23) return NaN;
  return Date.parse(value);
}

function recentUnique<T extends { id: string; logged_at: string }>(rows: readonly T[], start: number, now: number) {
  const byId = new Map<string, { row: T; time: number }>();
  for (const row of rows) {
    const time = timestamp(row.logged_at);
    if (typeof row.id !== 'string' || !row.id.trim() || !Number.isFinite(time) || time < start || time > now) continue;
    const previous = byId.get(row.id);
    if (!previous || time > previous.time) byId.set(row.id, { row, time });
  }
  return [...byId.values()];
}

/** Food entries carry a chosen calendar date, not a timestamp to reinterpret in
 * the current timezone. Keep that date through travel/DST and ignore deletions. */
export function foodEntriesInRange(rows: readonly FoodEntry[], startDate: string, endDate: string): FoodEntry[] {
  const unique = new Map<string, FoodEntry>();
  for (const row of rows) {
    if (!row || typeof row.id !== 'string' || !row.id.trim() || row.deleted_at !== null || typeof row.local_date !== 'string') continue;
    const date = row.local_date;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < startDate || date > endDate) continue;
    const parsed = new Date(`${date}T12:00:00Z`);
    if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) continue;
    unique.set(row.id, row);
  }
  return [...unique.values()];
}

/** Only actual meal/activity records. Never accepts plan progress, guesses meal completeness,
 * calories, nutrition quality, intensity or a user's missing activity on unlogged days. */
export function summarizeRecentInsights(meals: readonly Meal[], activities: readonly Activity[], options: { now?: Date; coverage?: InsightCoverage; foodEntries?: readonly FoodEntry[] } = {}): RecentInsights {
  const now = options.now ?? new Date();
  const window = recentInsightWindow(now);
  const days = Array.from({ length: INSIGHT_WINDOW_DAYS }, (_, index): InsightDay => ({
    date: dateKey(new Date(window.start.getFullYear(), window.start.getMonth(), window.start.getDate() + index)),
    meals: 0, activities: 0, activityMinutes: 0,
  }));
  const byDate = new Map(days.map(day => [day.date, day]));
  const foodEntries = foodEntriesInRange(options.foodEntries ?? [], window.startDate, window.endDate);
  const foodEntryIds = new Set(foodEntries.map(row => row.id));
  for (const row of foodEntries) byDate.get(row.local_date)!.meals++;
  for (const { row, time } of recentUnique(meals, window.start.getTime(), now.getTime())) {
    // A future migration/retry may supply the same stable record ID through both
    // stores. Its explicit food-entry date wins; distinct IDs stay distinct logs.
    if (foodEntryIds.has(row.id)) continue;
    byDate.get(dateKey(new Date(time)))!.meals++;
  }
  for (const { row, time } of recentUnique(activities, window.start.getTime(), now.getTime())) {
    if (!Number.isInteger(row.minutes) || row.minutes <= 0 || row.minutes > 1440) continue;
    const day = byDate.get(dateKey(new Date(time)))!;
    day.activities++; day.activityMinutes += row.minutes;
  }
  const mealDays = days.filter(day => day.meals > 0).length;
  const activityDays = days.filter(day => day.activities > 0).length;
  const mealReady = mealDays >= INSIGHT_MIN_LOGGED_DAYS;
  const activityReady = activityDays >= INSIGHT_MIN_LOGGED_DAYS;
  return {
    startDate: window.startDate, endDate: window.endDate, coverage: options.coverage ?? 'preview', days,
    mealDays, activityDays, mealCount: days.reduce((sum, day) => sum + day.meals, 0),
    activityCount: days.reduce((sum, day) => sum + day.activities, 0),
    activityMinutes: days.reduce((sum, day) => sum + day.activityMinutes, 0),
    mealReady, activityReady, reportReady: mealReady && activityReady,
  };
}

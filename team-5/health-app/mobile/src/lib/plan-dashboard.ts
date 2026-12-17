import type { Plan } from './api';
import type { PlanProgress } from './wellness';
import { localDate, parseLocalDate } from './journal-data';

export type ItemSchedule = { plan_id: string; plan_version: number; item_index: number; local_date: string };
export type DayItem = { plan: Plan; index: number; item: NonNullable<Plan['structured_payload']>['items'][number]; date: string | null; progress?: PlanProgress };
export const itemIdentity = (planId: string, version: number, index: number) => `${planId}:${version}:${index}`;
export function scheduledItems(plans: Plan[], schedules: ItemSchedule[], progress: PlanProgress[] = []): DayItem[] {
  const dates = new Map(schedules.map(row => [itemIdentity(row.plan_id, row.plan_version, row.item_index), row.local_date]));
  const marks = new Map<string, PlanProgress>();
  for (const row of progress) {
    const key = itemIdentity(row.plan_id, row.plan_version, row.item_index);
    if (!marks.has(key) || row.updated_at >= marks.get(key)!.updated_at) marks.set(key, row);
  }
  return plans.filter(plan => !plan.deleted_at).flatMap(plan => (plan.structured_payload?.items ?? []).map((item, index) => {
    const key = itemIdentity(plan.id, plan.version, index);
    const raw = dates.get(key) ?? item.day.trim();
    return { plan, index, item, date: parseLocalDate(raw) ? raw : null, progress: marks.get(key) };
  }));
}
export function daySummary(items: DayItem[], date: string) {
  const today = items.filter(item => item.date === date);
  const workout = today.filter(item => item.plan.kind === 'workout');
  const meals = today.filter(item => item.plan.kind === 'meal');
  return { today, workout, meals, minutes: workout.reduce((sum, row) => sum + (row.item.minutes ?? 0), 0),
    unknownMinutes: workout.filter(row => row.item.minutes == null).length,
    done: today.filter(row => row.progress?.status === 'done' && row.progress.local_date === date).length };
}
/** Keep reviewed calendar overrides when an edit creates a new plan version. */
export function planForEditing(plan: Plan, schedules: ItemSchedule[]): Plan {
  if (!plan.structured_payload) return plan;
  const rows = scheduledItems([plan], schedules);
  return { ...plan, structured_payload: { ...plan.structured_payload, items: rows.map(row => ({ ...row.item, day: row.date ?? row.item.day })) } };
}
export function shiftDate(date: string, days: number) {
  const parsed = parseLocalDate(date);
  if (!parsed) return date;
  parsed.setDate(parsed.getDate() + days);
  return localDate(parsed);
}
/** A suggestion only: the user reviews every item date before saving. No recurring schedule is inferred. */
export function suggestedDates(plan: Plan, start: string): string[] {
  if (!parseLocalDate(start)) return [];
  const groups = new Map<string, number>();
  const weekdays: Record<string, number> = { sunday: 0, sun: 0, monday: 1, mon: 1, tuesday: 2, tue: 2, wednesday: 3, wed: 3, thursday: 4, thu: 4, friday: 5, fri: 5, saturday: 6, sat: 6, 周日: 0, 星期日: 0, 周一: 1, 星期一: 1, 周二: 2, 星期二: 2, 周三: 3, 星期三: 3, 周四: 4, 星期四: 4, 周五: 5, 星期五: 5, 周六: 6, 星期六: 6 };
  return (plan.structured_payload?.items ?? []).map(item => {
    const day = item.day.trim();
    if (parseLocalDate(day)) return day;
    const dayNumber = /^(?:day\s*|第\s*)(\d{1,2})(?:\s*天)?(?:\b|\s|$)/i.exec(day);
    if (dayNumber && Number(dayNumber[1]) > 0) return shiftDate(start, Number(dayNumber[1]) - 1);
    const weekday = Object.prototype.hasOwnProperty.call(weekdays, day.toLowerCase()) ? weekdays[day.toLowerCase()] : undefined;
    if (weekday !== undefined) return shiftDate(start, (weekday - parseLocalDate(start)!.getDay() + 7) % 7);
    if (plan.kind === 'meal') return start;
    if (!groups.has(day)) groups.set(day, groups.size);
    return shiftDate(start, groups.get(day)!);
  });
}

import type { Plan } from './api';
import type { PlanProgress } from './wellness';
import type { Exercise } from '../../../shared/exercises';

export type JournalPlanSnapshot = Pick<Plan, 'id' | 'version' | 'kind' | 'structured_payload'>;
export type JournalItemSchedule = { plan_id: string; plan_version: number; item_index: number; local_date: string };
export type JournalDayProgress = {
  done: number; partial: number; skipped: number; mealItems: number; movementItems: number;
  prescribedVolumeKg: number; volumeItems: number; cardioMinutes: number; cardioItems: number;
  scheduled: number; scheduledDone: number;
  scheduledMeals: number; scheduledMealsDone: number; unresolvedScheduled: number;
};
type FindExercise = (id: string, version: string) => Pick<Exercise, 'trainingMode'> | undefined;

function calendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return year >= 1900 && year <= 2100 && date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}
const identity = (row: Pick<JournalItemSchedule, 'plan_id' | 'plan_version' | 'item_index'>) => `${row.plan_id}:${row.plan_version}:${row.item_index}`;

/**
 * Journal records past participation. An explicit saved schedule overrides an item's date.
 * Snapshots must contain current plans plus only historical versions referenced by month progress.
 * Never infer recurring dates, archive state or deletion from a plan missing from the bounded preview.
 */
export function effectiveJournalSchedules(snapshots: JournalPlanSnapshot[], currentPlans: Pick<Plan, 'id' | 'version'>[], rows: PlanProgress[], schedules: JournalItemSchedule[], today: string): JournalItemSchedule[] {
  if (!calendarDate(today)) return [];
  const effective = new Map<string, JournalItemSchedule>();
  for (const snapshot of snapshots) {
    snapshot.structured_payload?.items.forEach((item, index) => {
      const date = item.day.trim();
      if (!calendarDate(date)) return;
      const row = { plan_id: snapshot.id, plan_version: snapshot.version, item_index: index, local_date: date };
      effective.set(identity(row), row);
    });
  }
  for (const row of schedules) {
    if (!calendarDate(row.local_date) || !Number.isInteger(row.item_index) || row.item_index < 0 || !Number.isInteger(row.plan_version) || row.plan_version < 1) continue;
    // Apply future overrides before filtering, so an old fallback date cannot reappear.
    effective.set(identity(row), row);
  }
  const past = [...effective.values()].filter(row => row.local_date <= today);
  const currentVersions = new Map(currentPlans.map(plan => [plan.id, plan.version]));
  const participation = new Set(rows.map(row => `${row.plan_id}:${row.plan_version}:${row.local_date}`));
  const newestByDate = new Map<string, number>();
  for (const row of past) {
    const current = currentVersions.get(row.plan_id);
    if (current === undefined || row.plan_version > current) continue;
    const key = `${row.plan_id}:${row.local_date}`;
    newestByDate.set(key, Math.max(newestByDate.get(key) ?? 0, row.plan_version));
  }
  return past.filter(row => {
    const current = currentVersions.get(row.plan_id);
    if (current === undefined || row.plan_version >= current || participation.has(`${row.plan_id}:${row.plan_version}:${row.local_date}`)) return true;
    // A superseded, untouched item is not an additional obligation alongside its replacement.
    // Preserve old versions with participation and unknown plan IDs rather than rewriting history.
    return (newestByDate.get(`${row.plan_id}:${row.local_date}`) ?? 0) <= row.plan_version;
  });
}

/** A saved status describes one versioned item, not a whole day or an actual set log. */
export function summarizeJournalProgress(rows: PlanProgress[], snapshots: JournalPlanSnapshot[], findExercise: FindExercise, schedules: JournalItemSchedule[] = []) {
  const byItem = new Map<string, PlanProgress>();
  for (const row of rows) {
    if (!Number.isInteger(row.item_index) || row.item_index < 0 || !Number.isInteger(row.plan_version) || row.plan_version < 1) continue;
    const key = `${row.plan_id}:${row.plan_version}:${row.item_index}`;
    const previous = byItem.get(key);
    if (!previous || row.updated_at > previous.updated_at) byItem.set(key, row);
  }
  const versions = new Map(snapshots.map(plan => [`${plan.id}:${plan.version}`, plan]));
  const days = new Map<string, JournalDayProgress>();
  const getDay = (date: string) => {
    const day = days.get(date) ?? { done: 0, partial: 0, skipped: 0, mealItems: 0, movementItems: 0, prescribedVolumeKg: 0, volumeItems: 0, cardioMinutes: 0, cardioItems: 0, scheduled: 0, scheduledDone: 0, scheduledMeals: 0, scheduledMealsDone: 0, unresolvedScheduled: 0 };
    days.set(date, day);
    return day;
  };
  let unresolvedItems = 0;
  let unclassifiedWorkoutItems = 0;
  let incompleteStrengthItems = 0;
  let incompleteCardioItems = 0;
  for (const row of byItem.values()) {
    if (!calendarDate(row.local_date)) continue;
    const day = getDay(row.local_date);
    if (row.status === 'partial') { day.partial += 1; continue; }
    if (row.status === 'skipped') { day.skipped += 1; continue; }
    if (row.status !== 'done') continue;
    day.done += 1;
    // Never join a historical mark to the plan's current prescription.
    const snapshot = versions.get(`${row.plan_id}:${row.plan_version}`);
    const item = snapshot?.structured_payload?.items[row.item_index];
    if (!item || !snapshot) { unresolvedItems += 1; continue; }
    if (snapshot.kind === 'meal') { day.mealItems += 1; continue; }
    day.movementItems += 1;
    const prescription = item.exercise;
    const exercise = prescription && findExercise(prescription.exercise_id, prescription.catalog_version);
    if (!prescription || !exercise) { unclassifiedWorkoutItems += 1; continue; }
    if (exercise.trainingMode === 'cardio') {
      if (typeof item.minutes === 'number' && Number.isFinite(item.minutes) && item.minutes >= 0 && item.minutes <= 240) {
        day.cardioMinutes += item.minutes;
        day.cardioItems += 1;
      } else incompleteCardioItems += 1;
    }
    if (exercise.trainingMode === 'strength') {
      const { sets, reps, load_kg: load } = prescription;
      if (typeof sets === 'number' && Number.isInteger(sets) && sets >= 1 && sets <= 20 &&
          typeof reps === 'number' && Number.isInteger(reps) && reps >= 1 && reps <= 100 &&
          typeof load === 'number' && Number.isFinite(load) && load >= 0 && load <= 500) {
        // The data does not say whether entered load is per hand. Never invent a side multiplier.
        day.prescribedVolumeKg += sets * reps * load;
        day.volumeItems += 1;
      } else incompleteStrengthItems += 1;
    }
  }
  const scheduledKeys = new Set<string>();
  for (const schedule of schedules) {
    const key = `${schedule.plan_id}:${schedule.plan_version}:${schedule.item_index}`;
    const datedKey = `${key}:${schedule.local_date}`;
    if (scheduledKeys.has(datedKey) || !calendarDate(schedule.local_date) || !Number.isInteger(schedule.item_index) || schedule.item_index < 0) continue;
    scheduledKeys.add(datedKey);
    const day = getDay(schedule.local_date);
    day.scheduled += 1;
    const row = byItem.get(key);
    if (row?.status === 'done' && row.local_date === schedule.local_date) day.scheduledDone += 1;
    const snapshot = versions.get(`${schedule.plan_id}:${schedule.plan_version}`);
    if (!snapshot?.structured_payload?.items[schedule.item_index]) day.unresolvedScheduled += 1;
    else if (snapshot.kind === 'meal') {
      day.scheduledMeals += 1;
      if (row?.status === 'done' && row.local_date === schedule.local_date) day.scheduledMealsDone += 1;
    }
  }
  const values = [...days.values()];
  return {
    days,
    doneItems: values.reduce((sum, day) => sum + day.done, 0),
    partialItems: values.reduce((sum, day) => sum + day.partial, 0),
    completedDays: values.filter(day => day.done > 0).length,
    scheduleCompletedDays: values.filter(day => day.scheduled > 0 && day.scheduledDone === day.scheduled).length,
    mealPlanDays: values.filter(day => day.mealItems > 0).length,
    scheduledMealDays: values.filter(day => day.scheduledMeals > 0).length,
    completedMealDays: values.filter(day => day.scheduledMeals > 0 && day.scheduledMealsDone === day.scheduledMeals && day.unresolvedScheduled === 0).length,
    prescribedVolumeKg: Math.round(values.reduce((sum, day) => sum + day.prescribedVolumeKg, 0) * 100) / 100,
    volumeItems: values.reduce((sum, day) => sum + day.volumeItems, 0),
    cardioMinutes: values.reduce((sum, day) => sum + day.cardioMinutes, 0),
    cardioItems: values.reduce((sum, day) => sum + day.cardioItems, 0),
    unresolvedItems, unclassifiedWorkoutItems, incompleteStrengthItems, incompleteCardioItems,
  };
}

export type JournalProgressSummary = ReturnType<typeof summarizeJournalProgress>;

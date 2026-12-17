import { mealTemplateFacts } from '../../../shared/meal-catalog';
import { emptyNutrients, scaleNutrients, sumNutrients, validLocalDate, validateFoodPlanItem, type Nutrients } from '../../../shared/nutrition';
import { summarizeWorkout, type FinishedWorkoutSession } from '../../../shared/workout';
import type { Plan } from './api';
import type { DayItem } from './plan-dashboard';
import type { PlanProgress } from './wellness';
import type { WorkoutSessionDraft } from './workout-engine';
import { workoutReadyToFinish } from './workout-engine';
import { localDate } from './journal-data';
import { isRestDayItem } from './workout-day-state';

export type PreviewMealRecord = { id: string; date: string; name: string; nutrients: Nutrients; recordedAt: string };
export const previewItemKey = (row: DayItem) => `${row.plan.id}:${row.plan.version}:${row.index}:${row.date}`;
function snapshot<T>(value: T): T {
  const copy = JSON.parse(JSON.stringify(value)) as T;
  const freeze = (item: unknown): void => { if (item && typeof item === 'object') { Object.values(item).forEach(freeze); Object.freeze(item); } };
  freeze(copy); return copy;
}

/** Explicit sample intake, independent of plan marks and frozen before later plan edits. */
export function recordPreviewMeal(records: PreviewMealRecord[], row: DayItem, today: string, stamp: string): PreviewMealRecord[] {
  if (row.plan.kind !== 'meal' || row.plan.deleted_at || !row.date || !validLocalDate(row.date) || row.date > today) throw new Error('Choose a sample meal dated today or earlier.');
  const id = previewItemKey(row);
  if (records.some(record => record.id === id)) return records;
  let nutrients = emptyNutrients();
  if (row.item.food) {
    if (!validateFoodPlanItem(row.item.food)) throw new Error('Review this sample food portion before recording.');
    nutrients = scaleNutrients(row.item.food.facts, row.item.food.quantity, row.item.food.unit);
  } else if (row.item.recipe) {
    const facts = mealTemplateFacts(row.item.recipe);
    if (facts) nutrients = facts.nutrients;
  }
  return [...records, snapshot({ id, date: row.date, name: row.item.label, nutrients, recordedAt: stamp })];
}

export function previewIntakeForDate(records: PreviewMealRecord[], date: string) {
  return { date, totals: sumNutrients(records.filter(record => record.date === date).map(record => record.nutrients)) };
}

export function previewPlanMark(row: DayItem, status: PlanProgress['status'], stamp: string): PlanProgress {
  if (!row.date || !validLocalDate(row.date)) throw new Error('Choose a dated sample plan item.');
  return { id: previewItemKey(row), user_id: 'preview', plan_id: row.plan.id, plan_version: row.plan.version, item_index: row.index,
    item_label: row.item.label, local_date: row.date, status, created_at: stamp, updated_at: stamp };
}

/** Store actual sets even when their old plan has changed. Only exact unchanged sources receive marks. */
export function finishPreviewWorkout(draft: WorkoutSessionDraft, rows: DayItem[], originalIds: string[], plans: Plan[], marks: PlanProgress[], stamp: string) {
  if (draft.userId !== 'preview' || draft.status !== 'review' || !workoutReadyToFinish(draft)) throw new Error('Complete at least one valid sample set and review before saving.');
  const sources = rows.flatMap((row, index) => {
    const exercise = draft.exercises.find(move => move.id === originalIds[index]);
    if (!exercise || isRestDayItem(row.item) || exercise.exerciseId !== (row.item.exercise?.exercise_id ?? null)) return [];
    return [{ row, exercise }];
  });
  const first = rows[0];
  const singleSource = Boolean(first && rows.every(row => row.plan.id === first.plan.id && row.plan.version === first.plan.version && row.date === first.date));
  let nextMarks = [...marks], changed = false, updated = false;
  for (const { row, exercise } of sources) {
    const currentPlan = plans.find(plan => plan.id === row.plan.id && plan.version === row.plan.version && !plan.deleted_at);
    const currentItem = currentPlan?.structured_payload?.items[row.index];
    if (!currentItem || JSON.stringify(currentItem) !== JSON.stringify(row.item)) { changed = true; continue; }
    const completed = exercise.sets.filter(set => set.completed).length;
    if (!completed) continue;
    const key = previewItemKey(row), previous = nextMarks.find(mark => mark.id === key);
    const mark = previewPlanMark(row, previous?.status === 'done' || completed === exercise.sets.length ? 'done' : 'partial', stamp);
    nextMarks = [...nextMarks.filter(existing => existing.id !== key), mark]; updated = true;
  }
  const record: FinishedWorkoutSession = snapshot({
    id: draft.id, user_id: 'preview', routine_id: draft.routineId, routine_version: draft.routineVersion,
    plan_id: singleSource ? first.plan.id : null, plan_version: singleSource ? first.plan.version : null,
    title: draft.title, note: draft.note, started_at: draft.startedAt, finished_at: draft.finishedAt ?? stamp,
    active_seconds: Math.floor(draft.activeMs / 1000), body_mass_kg: draft.bodyMassKg, energy_reference_confirmed: draft.energyReferenceConfirmed,
    exercises: draft.exercises, summary: summarizeWorkout(draft.exercises, draft.bodyMassKg, draft.energyReferenceConfirmed),
    // The isolated receipt mirrors the real saved-session identity contract.
    activity_id: draft.id, created_at: stamp,
    plan_item_map: singleSource ? Object.fromEntries(sources.map(({ row, exercise }) => [exercise.id, row.index])) : null,
    plan_local_date: singleSource ? first.date : null, plan_progress_sync: changed ? 'source_changed' : updated ? 'updated' : 'no_completed_items',
  });
  return { record, marks: nextMarks, date: localDate(new Date(record.finished_at)) };
}

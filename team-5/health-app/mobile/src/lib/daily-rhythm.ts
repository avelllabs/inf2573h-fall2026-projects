import type { DayItem } from './plan-dashboard';

/** A plan mark counts only for this exact plan version, item and local day. */
export function currentDayMark(row: DayItem, date: string) {
  const mark = row.progress;
  return mark && mark.plan_id === row.plan.id && mark.plan_version === row.plan.version && mark.item_index === row.index && mark.local_date === date ? mark : undefined;
}

/** A suggestion for the next tap. Derivation never saves a mark or changes a plan. */
export function dailyRhythm(items: DayItem[], date: string, ready: boolean, activeWorkout = false) {
  const rows = ready ? items.filter(row => row.date === date && !row.plan.deleted_at) : [];
  const done = rows.filter(row => currentDayMark(row, date)?.status === 'done').length;
  const remaining = rows.filter(row => {
    const status = currentDayMark(row, date)?.status;
    return status !== 'done' && status !== 'skipped';
  });
  const workout = remaining.filter(row => row.plan.kind === 'workout');
  const meal = remaining.find(row => row.plan.kind === 'meal');
  const next = !ready ? 'loading' : activeWorkout ? 'resume' : workout.length ? 'workout' : meal ? 'meal' : rows.length ? 'review' : 'plan';
  return { done, total: rows.length, complete: rows.length > 0 && done === rows.length, next, workout, meal } as const;
}

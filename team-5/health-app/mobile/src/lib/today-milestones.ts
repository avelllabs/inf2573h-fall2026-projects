import { currentDayMark } from './daily-rhythm';
import { mealSlotOf } from './meal-slots';
import type { DayItem } from './plan-dashboard';

export type TodayMilestone = {
  key: string; label: string; rows: DayItem[];
  state: 'planned' | 'partial' | 'done' | 'skipped';
};

/** One node per planned meal or distinct workout session, with exact-date progress. */
export function todayMilestones(items: DayItem[], date: string): TodayMilestone[] {
  const rows = items.filter(row => row.date === date && !row.plan.deleted_at);
  const groups: { key: string; label: string; order: number; rows: DayItem[] }[] = [];
  const mealOrder = { breakfast: 0, lunch: 1, dinner: 3, snack: 4 };
  const labels = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snack' };
  for (const row of rows) {
    if (row.plan.kind === 'workout') {
      const key = `workout:${row.plan.id}:${row.plan.version}`;
      const existing = groups.find(group => group.key === key);
      if (existing) existing.rows.push(row);
      else groups.push({ key, label: 'Workout', order: 2, rows: [row] });
    } else if (row.plan.kind === 'meal') {
      const slot = mealSlotOf(row);
      groups.push({ key: `meal:${row.plan.id}:${row.plan.version}:${row.index}`, label: slot ? labels[slot] : 'Meal', order: slot ? mealOrder[slot] : 5, rows: [row] });
    }
  }
  const ordered = groups.sort((a, b) => a.order - b.order);
  const seen = new Map<string, number>();
  return ordered.map(group => {
    const duplicate = ordered.filter(other => other.label === group.label).length > 1;
    const ordinal = (seen.get(group.label) ?? 0) + 1; seen.set(group.label, ordinal);
    const marks = group.rows.map(row => currentDayMark(row, date)?.status);
    const state = marks.every(mark => mark === 'done') ? 'done' : marks.every(mark => mark === 'skipped') ? 'skipped'
      : marks.some(mark => mark === 'done' || mark === 'partial') ? 'partial' : 'planned';
    return { key: group.key, label: duplicate ? `${group.label} ${ordinal}` : group.label, rows: group.rows, state };
  });
}

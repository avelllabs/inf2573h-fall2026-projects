import type { DayItem } from './plan-dashboard';
import { currentDayMark } from './daily-rhythm';
import { parseLocalDate } from './journal-data';

export type WorkoutDayStatus = 'empty' | 'rest' | 'completed' | 'partial' | 'incomplete' | 'skipped' | 'planned';

/** The Coach's explicit rest note is deliberately narrow; unknown free text remains a movement. */
export const isRestDayItem = (item: Pick<DayItem['item'], 'label' | 'minutes' | 'exercise'>) => item.exercise == null && item.minutes === 0 && typeof item.label === 'string' && item.label.trim().toLowerCase() === 'rest day';

/** Calendar history is read-only execution: only exact saved marks establish completion. */
export function workoutDayState(items: DayItem[], date: string, today: string) {
  const validDates = Boolean(parseLocalDate(date) && parseLocalDate(today));
  const historical = validDates && date < today;
  const scheduled = items.filter(row => row.date === date && row.plan.kind === 'workout' && !row.plan.deleted_at);
  const restRows = scheduled.filter(row => isRestDayItem(row.item));
  const rows = scheduled.filter(row => !isRestDayItem(row.item));
  const marks = rows.map(row => currentDayMark(row, date)?.status);
  const done = marks.filter(status => status === 'done').length;
  const partial = marks.filter(status => status === 'partial').length;
  const skipped = marks.filter(status => status === 'skipped').length;
  const remaining = rows.filter((_, index) => marks[index] !== 'done' && marks[index] !== 'skipped');
  const status: WorkoutDayStatus = !rows.length ? restRows.length ? 'rest' : 'empty'
    : done === rows.length ? 'completed'
      : done > 0 || partial > 0 ? 'partial'
        : historical ? 'incomplete'
          : skipped === rows.length ? 'skipped' : 'planned';
  return { rows, restRows, done, partial, skipped, remaining, status, historical, canStart: validDates && !historical && remaining.length > 0 };
}

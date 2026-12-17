import { findExercise } from '../../../shared/exercises';
import { currentDayMark } from './daily-rhythm';
import { parseLocalDate } from './journal-data';
import type { DayItem } from './plan-dashboard';
import { isRestDayItem } from './workout-day-state';

export type TrainingHeroMode = 'cardio' | 'strength' | 'rest' | 'neutral';
export type TrainingHeroSelection = {
  mode: TrainingHeroMode; date: string | null; source: 'day' | 'upcoming' | 'empty'; rows: DayItem[]; label: string;
};
const labels: Record<TrainingHeroMode, string> = { cardio: 'Cardio', strength: 'Strength', rest: 'Rest', neutral: 'Movement' };

/** A visual category, never a physiological inference from names, weights or duration. */
export function trainingHeroMode(rows: readonly DayItem[]): TrainingHeroMode {
  if (!rows.length) return 'neutral';
  if (rows.every(row => isRestDayItem(row.item))) return 'rest';
  const modes = rows.map(row => {
    const exercise = row.item.exercise;
    return exercise && typeof exercise.exercise_id === 'string' && typeof exercise.catalog_version === 'string'
      ? findExercise(exercise.exercise_id, exercise.catalog_version)?.trainingMode : undefined;
  });
  if (modes.every(mode => mode === 'cardio')) return 'cardio';
  if (modes.every(mode => mode === 'strength')) return 'strength';
  return 'neutral';
}

/** Uses resolved schedule dates and exact saved completion marks; never changes the plan. */
export function selectTrainingHero(items: readonly DayItem[], date: string, options: { allowUpcoming?: boolean; todayDate?: string } = {}): TrainingHeroSelection {
  const empty: TrainingHeroSelection = { mode: 'neutral', date: null, source: 'empty', rows: [], label: 'Movement' };
  if (!parseLocalDate(date) || (options.todayDate && !parseLocalDate(options.todayDate))) return empty;
  const scheduled = items.filter(row => row.plan.kind === 'workout' && !row.plan.deleted_at && row.date && parseLocalDate(row.date));
  const pending = (row: DayItem) => !['done', 'skipped'].includes(currentDayMark(row, row.date!)?.status ?? '');
  const selection = (rows: DayItem[], selectedDate: string, source: 'day' | 'upcoming'): TrainingHeroSelection => {
    const movements = rows.filter(row => !isRestDayItem(row.item));
    // Match the existing launch contract: separate plans are separate sessions.
    const remaining = movements.filter(pending);
    const candidates = remaining.length ? remaining : movements;
    const first = candidates[0];
    const session = first ? candidates.filter(row => row.plan.id === first.plan.id && row.plan.version === first.plan.version) : rows;
    const mode = trainingHeroMode(session);
    return { mode, date: selectedDate, source, rows: session, label: labels[mode] };
  };
  const current = scheduled.filter(row => row.date === date);
  if (current.length) return selection(current, date, 'day');
  // Train/history remain tied to the selected day. Today may preview a future session,
  // but a blank date is never described as rest, and no launch/completion is inferred.
  if (!options.allowUpcoming || (options.todayDate && date < options.todayDate)) return empty;
  const future = scheduled.filter(row => row.date! > date && !isRestDayItem(row.item) && pending(row));
  const nextDate = future.reduce<string | null>((next, row) => next === null || row.date! < next ? row.date! : next, null);
  return nextDate ? selection(future.filter(row => row.date === nextDate), nextDate, 'upcoming') : empty;
}

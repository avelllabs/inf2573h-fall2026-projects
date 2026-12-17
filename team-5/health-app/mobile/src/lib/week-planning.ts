import type { DayItem } from './plan-dashboard';
import { shiftDate } from './plan-dashboard';
import { parseLocalDate } from './journal-data';

/** Calendar-only Monday–Sunday dates. Labels such as “Monday” never recur. */
export function planningWeekDates(date: string): string[] {
  const parsed = parseLocalDate(date);
  if (!parsed) return [];
  const monday = shiftDate(date, -((parsed.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, index) => shiftDate(monday, index));
}

export function summarizePlanningWeek(items: DayItem[], date: string) {
  const days = planningWeekDates(date).map(key => {
    const scheduled = items.filter(row => row.date === key && !row.plan.deleted_at);
    const workouts = scheduled.filter(row => row.plan.kind === 'workout');
    const meals = scheduled.filter(row => row.plan.kind === 'meal');
    const timed = workouts.filter(row => typeof row.item.minutes === 'number' && Number.isFinite(row.item.minutes) && row.item.minutes >= 0);
    return { date: key, workouts, meals, knownMinutes: timed.reduce((sum, row) => sum + row.item.minutes!, 0), unknownDurations: workouts.length - timed.length };
  });
  return {
    days,
    trainingDays: days.filter(day => day.workouts.length > 0).length,
    workoutCount: days.reduce((sum, day) => sum + day.workouts.length, 0),
    mealCount: days.reduce((sum, day) => sum + day.meals.length, 0),
    knownMinutes: days.reduce((sum, day) => sum + day.knownMinutes, 0),
    unknownDurations: days.reduce((sum, day) => sum + day.unknownDurations, 0),
  };
}

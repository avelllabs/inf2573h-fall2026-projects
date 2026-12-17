/**
 * Reminder settings and the pure planner for on-device notifications.
 * Copy is English-only and never names a workout, food, weight or other health detail,
 * because notifications show on the lock screen.
 */
export type ReminderSettings = {
  /** True once the person turned reminders on and the system permission was granted. */
  enabled: boolean;
  checkIn: { on: boolean; minutes: number };
  workout: { on: boolean; minutes: number };
  /** On-device nudge after 2 quiet days, plus the server's one-time 7-day nudge. */
  comeback: boolean;
  /** Server push on Sunday evening. */
  weeklyRecap: boolean;
};
export type ReminderKind = 'check-in' | 'workout' | 'comeback';
export type PlannedReminder = { id: string; kind: ReminderKind; at: Date; title: string; body: string };
export type ReminderInput = {
  now: Date;
  /** Local YYYY-MM-DD dates that hold a not-yet-done planned workout. */
  workoutDates: readonly string[];
  checkedInToday: boolean;
  /** Server check-ins/rewards use UTC days; suppress by the firing instant's UTC day. */
  checkedInUtcDays?: readonly string[];
};

export const DEFAULT_REMINDERS: ReminderSettings = {
  enabled: false,
  checkIn: { on: true, minutes: 20 * 60 },
  workout: { on: true, minutes: 8 * 60 },
  comeback: true,
  weeklyRecap: true,
};
/** Days ahead to schedule; iOS keeps at most 64 pending notifications per app. */
export const REMINDER_HORIZON_DAYS = 7;
export const COMEBACK_AFTER_DAYS = 2;
export const COMEBACK_MINUTES = 18 * 60;
/** Half-hour steps across the day, for the time wheel. */
export const REMINDER_TIMES: readonly number[] = Array.from({ length: 48 }, (_, i) => i * 30);

const CHECK_IN_COPY = [
  ['Quick check-in', 'How are you feeling today? One tap is all it takes.'],
  ['Your daily check-in', 'Take ten seconds to check in with yourself.'],
  ['Time to check in', 'A small daily check-in keeps your plan on track.'],
] as const;
const WORKOUT_COPY = [
  ['Today is a training day', 'Your session is ready when you are. Even 10 minutes counts.'],
  ['Ready to move?', 'You planned to train today. Open Forme to start.'],
] as const;
const COMEBACK_COPY = ['We saved your spot', 'Pick up where you left off. One small step is enough today.'] as const;

const validMinutes = (value: unknown, fallback: number) =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < 24 * 60 ? value : fallback;

/** Accepts anything read back from storage and returns complete, valid settings. */
export function normalizeReminders(raw: unknown): ReminderSettings {
  const value = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  const slot = (key: 'checkIn' | 'workout') => {
    const item = value[key] && typeof value[key] === 'object' ? value[key] as Record<string, unknown> : {};
    return { on: typeof item.on === 'boolean' ? item.on : DEFAULT_REMINDERS[key].on, minutes: validMinutes(item.minutes, DEFAULT_REMINDERS[key].minutes) };
  };
  return {
    enabled: value.enabled === true,
    checkIn: slot('checkIn'),
    workout: slot('workout'),
    comeback: typeof value.comeback === 'boolean' ? value.comeback : DEFAULT_REMINDERS.comeback,
    weeklyRecap: typeof value.weeklyRecap === 'boolean' ? value.weeklyRecap : DEFAULT_REMINDERS.weeklyRecap,
  };
}

export function formatReminderTime(minutes: number): string {
  const hour = Math.floor(minutes / 60), minute = minutes % 60;
  const suffix = hour < 12 ? 'AM' : 'PM', display = hour % 12 === 0 ? 12 : hour % 12;
  return `${display}:${String(minute).padStart(2, '0')} ${suffix}`;
}

const pad = (n: number) => String(n).padStart(2, '0');
const dateKey = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
/** Local wall-clock time on the day `offset` days after `now` (DST-safe: built from calendar fields). */
function at(now: Date, offset: number, minutes: number): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, Math.floor(minutes / 60), minutes % 60, 0, 0);
}

/**
 * Every notification to schedule from `now`, replacing whatever was scheduled before.
 * Called on each app open, so the comeback reminder keeps moving out while the app is used,
 * and check-in reminders stop after the horizon if the app is never opened again.
 */
export function planReminders(settings: ReminderSettings, input: ReminderInput): PlannedReminder[] {
  if (!settings.enabled) return [];
  const { now } = input, out: PlannedReminder[] = [];
  const workoutDays = new Set(input.workoutDates);
  for (let day = 0; day < REMINDER_HORIZON_DAYS; day++) {
    const key = dateKey(at(now, day, 0));
    const checkInAt = at(now, day, settings.checkIn.minutes);
    const alreadyCheckedIn = input.checkedInUtcDays
      ? input.checkedInUtcDays.includes(checkInAt.toISOString().slice(0, 10))
      : day === 0 && input.checkedInToday;
    if (settings.checkIn.on && !alreadyCheckedIn) {
      const when = checkInAt;
      const [title, body] = CHECK_IN_COPY[day % CHECK_IN_COPY.length];
      if (when > now) out.push({ id: `check-in:${key}`, kind: 'check-in', at: when, title, body });
    }
    if (settings.workout.on && workoutDays.has(key)) {
      const when = at(now, day, settings.workout.minutes);
      const [title, body] = WORKOUT_COPY[day % WORKOUT_COPY.length];
      if (when > now) out.push({ id: `workout:${key}`, kind: 'workout', at: when, title, body });
    }
  }
  if (settings.comeback) {
    const when = at(now, COMEBACK_AFTER_DAYS, COMEBACK_MINUTES);
    out.push({ id: 'comeback', kind: 'comeback', at: when, title: COMEBACK_COPY[0], body: COMEBACK_COPY[1] });
  }
  return out.sort((a, b) => a.at.getTime() - b.at.getTime());
}

/** Local dates of planned workouts in the reminder horizon that are not marked done. */
export function upcomingWorkoutDates(
  items: readonly { plan: { kind: string }; date: string | null; progress?: { status?: string; local_date?: string } }[],
  now: Date,
): string[] {
  const first = dateKey(now), last = dateKey(at(now, REMINDER_HORIZON_DAYS - 1, 0));
  const dates = new Set<string>();
  for (const item of items) {
    if (item.plan.kind !== 'workout' || !item.date || item.date < first || item.date > last) continue;
    if ((item.progress?.status === 'done' || item.progress?.status === 'skipped') && item.progress.local_date === item.date) continue;
    dates.add(item.date);
  }
  return [...dates].sort();
}

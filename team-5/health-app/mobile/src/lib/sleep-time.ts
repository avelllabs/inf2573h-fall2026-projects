/** Local civil times only: no date, timezone conversion, or implied sleep duration. */
export const MINUTES_PER_DAY = 24 * 60;
export const TIME_STEP = 15;
export const LAST_DIAL_MINUTE = MINUTES_PER_DAY - TIME_STEP;
export const DIAL_START_ANGLE = 120;
export const DIAL_SWEEP_ANGLE = 300;

export function parseClockTime(value: string): number | null {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return null;
  const [hours, minutes] = value.split(':').map(Number);
  return hours * 60 + minutes;
}

export function formatClockTime(minutes: number): string {
  const wrapped = ((Math.round(minutes) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  return `${String(Math.floor(wrapped / 60)).padStart(2, '0')}:${String(wrapped % 60).padStart(2, '0')}`;
}

export function shiftClockTime(value: string, delta: number, fallback: string): string {
  return formatClockTime((parseClockTime(value) ?? parseClockTime(fallback) ?? 0) + delta);
}

/** Angles follow screen coordinates: zero is right, positive is clockwise. */
export function minuteToDialAngle(minutes: number): number {
  return DIAL_START_ANGLE + Math.min(LAST_DIAL_MINUTE, Math.max(0, minutes)) / LAST_DIAL_MINUTE * DIAL_SWEEP_ANGLE;
}

export function pointToDialMinute(x: number, y: number, center: number): number {
  const angle = Math.atan2(y - center, x - center) * 180 / Math.PI;
  const relative = ((angle - DIAL_START_ANGLE) % 360 + 360) % 360;
  // The empty arc snaps to its nearest endpoint rather than jumping through the day.
  if (relative > DIAL_SWEEP_ANGLE) return relative < (DIAL_SWEEP_ANGLE + 360) / 2 ? LAST_DIAL_MINUTE : 0;
  return Math.round(relative / DIAL_SWEEP_ANGLE * LAST_DIAL_MINUTE / TIME_STEP) * TIME_STEP;
}

export function dialPoint(angle: number, radius: number, center: number) {
  const radians = angle * Math.PI / 180;
  return { x: center + Math.cos(radians) * radius, y: center + Math.sin(radians) * radius };
}

/** Decorative day/night cycle, not an estimate of local sunrise or sunset. */
export function sunElevation(minutes: number): number {
  return -Math.cos(minutes / MINUTES_PER_DAY * Math.PI * 2);
}

/** A recurring local clock schedule, independent of date, timezone or actual sleep. */
export const CLOCK_DAY_MINUTES = 1440;
export const PREVIEW_BEDTIME = '23:00';
export const PREVIEW_WAKE_TIME = '07:00';
export type SleepEndpoint = 'bedtime' | 'wake';

export function clockMinutes(value: string): number | null {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return null;
  const [hours, minutes] = value.split(':').map(Number);
  return hours * 60 + minutes;
}

export function wrapClockMinutes(minutes: number): number {
  return ((minutes % CLOCK_DAY_MINUTES) + CLOCK_DAY_MINUTES) % CLOCK_DAY_MINUTES;
}

/** Round only the persisted HH:mm; dragging itself keeps its fractional angle. */
export function clockText(minutes: number): string {
  const rounded = wrapClockMinutes(Math.round(minutes));
  return `${String(Math.floor(rounded / 60)).padStart(2, '0')}:${String(rounded % 60).padStart(2, '0')}`;
}

export function clockRingAngle(minutes: number): number {
  return minutes / CLOCK_DAY_MINUTES * 360;
}

export function minutesAtRingAngle(angle: number): number {
  return wrapClockMinutes(angle / 360 * CLOCK_DAY_MINUTES);
}

/** Clockwise from midnight at the top. The ring has no endpoint or empty gap. */
export function ringPoint(angle: number, radius: number, center: number) {
  const radians = angle * Math.PI / 180;
  return { x: center + Math.sin(radians) * radius, y: center - Math.cos(radians) * radius };
}

export function pointerRingAngle(x: number, y: number, center: number): number {
  return (Math.atan2(x - center, center - y) * 180 / Math.PI + 360) % 360;
}

/** Keep the next angle on the adjacent turn, including repeated midnight crossings. */
export function unwrapRingAngle(previous: number, nextWrapped: number): number {
  const previousWrapped = ((previous % 360) + 360) % 360;
  const delta = ((nextWrapped - previousWrapped + 540) % 360 + 360) % 360 - 180;
  return previous + delta;
}

/** Retain the initial grab offset, so touching an edge of a handle does not jump it. */
export function advanceRingDrag(handleAngle: number, previousPointer: number, nextPointer: number): number {
  return handleAngle + unwrapRingAngle(previousPointer, nextPointer) - previousPointer;
}

export function timeInBedMinutes(bedtime: string, wakeTime: string): number | null {
  const bed = clockMinutes(bedtime);
  const wake = clockMinutes(wakeTime);
  if (bed === null || wake === null || bed === wake) return null;
  return wrapClockMinutes(wake - bed);
}

/** The navy interval follows bedtime clockwise to wake time; orange is its complement. */
export function isNightMinute(minute: number, bedtime: number, wakeTime: number): boolean {
  const duration = wrapClockMinutes(wakeTime - bedtime);
  return duration > 0 && wrapClockMinutes(minute - bedtime) < duration;
}

export function schedulePreview(bedtime: string, wakeTime: string) {
  const bed = clockMinutes(bedtime);
  const wake = clockMinutes(wakeTime);
  return {
    bedtime: bed ?? clockMinutes(PREVIEW_BEDTIME)!,
    wakeTime: wake ?? clockMinutes(PREVIEW_WAKE_TIME)!,
    bedtimeSet: bed !== null,
    wakeTimeSet: wake !== null,
    duration: timeInBedMinutes(bedtime, wakeTime),
  };
}

/** A decorative solar cycle; it does not calculate local astronomical sunrise. */
export function clockSkyPosition(minutes: number) {
  const radians = wrapClockMinutes(minutes) / CLOCK_DAY_MINUTES * Math.PI * 2;
  return { elevation: -Math.cos(radians), horizontal: -Math.sin(radians) };
}

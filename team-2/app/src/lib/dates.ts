import type { ReminderPreset } from "./types";

export function dayKey(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function at(d: Date, hours: number, minutes = 0): Date {
  const out = new Date(d);
  out.setHours(hours, minutes, 0, 0);
  return out;
}

// Up to 4 am the person's day hasn't ended yet: at 1 am, "tomorrow morning" means in a few hours, not the
// morning after. The iPhone app uses the same rule (BloomDates.swift).
export const LATE_NIGHT_ENDS = 4;
export const isLateNight = (now: Date) => now.getHours() < LATE_NIGHT_ENDS;

// Turns a reminder preset into a real time, always in the future
export function presetToDate(preset: ReminderPreset, now = new Date()): Date {
  if (preset === "tonight") {
    const tonight = at(now, 21);
    if (tonight > now) return tonight;
    const later = new Date(now.getTime() + 60 * 60 * 1000);
    return later;
  }
  if (preset === "tomorrow") {
    // Late at night, the next morning is later today
    const t = new Date(now);
    if (!isLateNight(now)) t.setDate(t.getDate() + 1);
    return at(t, 9);
  }
  // weekend: next Saturday 10 am (or today if it's Saturday before 10)
  const t = new Date(now);
  const daysUntilSat = (6 - t.getDay() + 7) % 7;
  t.setDate(t.getDate() + daysUntilSat);
  const sat = at(t, 10);
  if (sat > now) return sat;
  sat.setDate(sat.getDate() + 7);
  return sat;
}

// What each quick reminder button says. It names the day it will actually ring, so late at night the buttons
// read "Today, 9 am" and "Today, 9 pm" rather than "Tomorrow" and "Tonight".
export function presetLabel(preset: ReminderPreset, now = new Date()): string {
  const when = presetToDate(preset, now);
  const today = dayKey(when) === dayKey(now);
  if (preset === "tonight") {
    if (at(now, 21) <= now) return "In an hour";
    return isLateNight(now) ? "Today, 9 pm" : "Tonight, 9 pm";
  }
  if (preset === "tomorrow") return today ? "Today, 9 am" : "Tomorrow, 9 am";
  if (today) return "Today, 10 am";
  // On a Saturday after 10 am it's the one a week away
  return now.getDay() === 6 ? "Next Saturday, 10 am" : "Saturday, 10 am";
}

export function formatWhen(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const time = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const today = dayKey(now);
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  if (dayKey(d) === today) return `Today, ${time}`;
  if (dayKey(d) === dayKey(tomorrow)) return `Tomorrow, ${time}`;
  const date = d.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
  return `${date}, ${time}`;
}

export function daysSince(iso: string, now = new Date()): number {
  const ms = now.getTime() - new Date(iso).getTime();
  return Math.max(0, Math.floor(ms / (24 * 60 * 60 * 1000)));
}

export function relativeDays(iso: string, now = new Date()): string {
  const n = daysSince(iso, now);
  if (n === 0) return "today";
  if (n === 1) return "yesterday";
  return `${n} days ago`;
}

export function greeting(now = new Date()): string {
  const h = now.getHours();
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

// Value for <input type="datetime-local">
export function toLocalInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// For use mid-sentence: "Today, 9 pm" becomes "today, 9 pm", but day and month names keep their capitals
export function inSentence(label: string): string {
  return /^(Today|Tomorrow|Tonight|In )/.test(label) ? label.charAt(0).toLowerCase() + label.slice(1) : label;
}

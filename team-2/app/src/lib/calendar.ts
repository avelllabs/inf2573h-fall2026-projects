import type { Idea, Step } from "./types";

// Puts a step's reminder into a calendar the person already uses, so it can reach them with Bloom closed.
// Google opens its own "new event" page; Apple Calendar (and most others) import an .ics file.
export type CalendarEvent = { uid: string; title: string; details: string; start: Date; minutes: number };

// Steps are meant to take 30 minutes or less
const STEP_MINUTES = 30;

export function stepCalendarEvent(step: Step, idea: Idea | undefined, origin: string): CalendarEvent {
  const link = idea ? `${origin}/garden/${idea.id}` : `${origin}/growing`;
  return {
    uid: `${step.id}@bloom`,
    title: step.text,
    details: idea ? `Next step for "${idea.title}" in Bloom: ${link}` : `From Bloom: ${link}`,
    start: new Date(step.remindAt!),
    minutes: STEP_MINUTES,
  };
}

const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const endOf = (e: CalendarEvent) => new Date(e.start.getTime() + e.minutes * 60_000);

export function googleCalendarUrl(e: CalendarEvent): string {
  const params = new URLSearchParams({ action: "TEMPLATE", text: e.title, dates: `${stamp(e.start)}/${stamp(endOf(e))}`, details: e.details });
  return `https://calendar.google.com/calendar/render?${params}`;
}

const escapeText = (text: string) => text.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

// The format allows 75 bytes per line; longer ones continue on the next line after a space
function fold(line: string): string {
  const bytes = new TextEncoder();
  const lines: string[] = [];
  let current = "";
  for (const ch of line) {
    if (bytes.encode(current + ch).length > (lines.length ? 74 : 75)) {
      lines.push(current);
      current = "";
    }
    current += ch;
  }
  lines.push(current);
  return lines.join("\r\n ");
}

export function icsFile(e: CalendarEvent, now = new Date()): string {
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Bloom//Steps//EN",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    `UID:${e.uid}`,
    `DTSTAMP:${stamp(now)}`,
    `DTSTART:${stamp(e.start)}`,
    `DTEND:${stamp(endOf(e))}`,
    `SUMMARY:${escapeText(e.title)}`,
    `DESCRIPTION:${escapeText(e.details)}`,
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${escapeText(e.title)}`,
    "TRIGGER:PT0M",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ].map(fold).join("\r\n") + "\r\n";
}

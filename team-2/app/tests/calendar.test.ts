import assert from "node:assert/strict";
import { test } from "node:test";
import { googleCalendarUrl, icsFile, stepCalendarEvent } from "../src/lib/calendar";
import type { Idea, Step } from "../src/lib/types";

const idea: Idea = { id: "i1", title: "Start a podcast", note: "", color: "cobalt", status: "growing", createdAt: "", lastWateredAt: "" };
const step: Step = { id: "s1", ideaId: "i1", text: "Brainstorm names, then pick one; maybe ten", source: "you", createdAt: "", remindAt: "2026-11-06T21:40:00.000Z" };
const event = stepCalendarEvent(step, idea, "https://bloom.example");

test("an event lasts 30 minutes and links back to the idea", () => {
  assert.equal(event.minutes, 30);
  assert.match(event.details, /Start a podcast/);
  assert.match(event.details, /https:\/\/bloom\.example\/garden\/i1/);
});

test("the Google link fills in the step, its time and its details", () => {
  const url = new URL(googleCalendarUrl(event));
  assert.equal(url.host, "calendar.google.com");
  assert.equal(url.searchParams.get("action"), "TEMPLATE");
  assert.equal(url.searchParams.get("text"), step.text);
  assert.equal(url.searchParams.get("dates"), "20261106T214000Z/20261106T221000Z");
  assert.equal(url.searchParams.get("details"), event.details);
});

test("the calendar file has the event, an alert at the reminder time, and Windows line endings", () => {
  const ics = icsFile(event, new Date("2026-11-05T12:00:00.000Z"));
  assert.ok(ics.startsWith("BEGIN:VCALENDAR\r\n"));
  assert.ok(ics.endsWith("END:VCALENDAR\r\n"));
  assert.ok(ics.includes("UID:s1@bloom\r\n"));
  assert.ok(ics.includes("DTSTAMP:20261105T120000Z\r\n"));
  assert.ok(ics.includes("DTSTART:20261106T214000Z\r\n"));
  assert.ok(ics.includes("DTEND:20261106T221000Z\r\n"));
  assert.ok(ics.includes("BEGIN:VALARM\r\nACTION:DISPLAY\r\n"));
  assert.ok(ics.includes("TRIGGER:PT0M\r\n"));
});

test("the calendar file escapes commas and semicolons", () => {
  assert.ok(icsFile(event).includes("SUMMARY:Brainstorm names\\, then pick one\; maybe ten\r\n"));
});

test("long lines fold at 75 bytes without splitting a character, and unfold to the original", () => {
  const long = stepCalendarEvent({ ...step, text: "种一朵花 ".repeat(30).trim() }, idea, "https://bloom.example");
  const ics = icsFile(long);
  for (const line of ics.split("\r\n")) assert.ok(new TextEncoder().encode(line).length <= 75, line);
  assert.ok(ics.replace(/\r\n /g, "").includes(`SUMMARY:${long.title}\r\n`));
  assert.ok(!ics.includes("�"));
});

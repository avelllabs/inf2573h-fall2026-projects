import assert from "node:assert/strict";
import { test } from "node:test";
import { presetLabel, presetToDate } from "../src/lib/dates";

// Local times, like the browser's own clock. 22 Nov 2026 is a Sunday.
const t = (s: string) => new Date(s);
const local = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

test("in the evening, the buttons mean tonight, tomorrow morning and Saturday", () => {
  const now = t("2026-11-21T18:00:00"); // Saturday 6 pm
  assert.equal(local(presetToDate("tonight", now)), "2026-11-21 21:00");
  assert.equal(presetLabel("tonight", now), "Tonight, 9 pm");
  assert.equal(local(presetToDate("tomorrow", now)), "2026-11-22 09:00");
  assert.equal(presetLabel("tomorrow", now), "Tomorrow, 9 am");
  assert.equal(local(presetToDate("weekend", now)), "2026-11-28 10:00");
  assert.equal(presetLabel("weekend", now), "Next Saturday, 10 am");
});

test("after 9 pm, tonight becomes an hour from now", () => {
  const now = t("2026-11-20T22:00:00");
  assert.equal(local(presetToDate("tonight", now)), "2026-11-20 23:00");
  assert.equal(presetLabel("tonight", now), "In an hour");
  assert.equal(presetLabel("weekend", now), "Saturday, 10 am");
});

test("late at night, tomorrow morning is later today and the buttons say so", () => {
  const now = t("2026-11-22T01:30:00"); // Sunday 1:30 am, still Saturday night for the person
  assert.equal(local(presetToDate("tomorrow", now)), "2026-11-22 09:00");
  assert.equal(presetLabel("tomorrow", now), "Today, 9 am");
  assert.equal(local(presetToDate("tonight", now)), "2026-11-22 21:00");
  assert.equal(presetLabel("tonight", now), "Today, 9 pm");
  assert.equal(presetLabel("weekend", now), "Saturday, 10 am");
});

test("from 4 am the day has started: tomorrow is the next day again", () => {
  const now = t("2026-11-22T04:00:00");
  assert.equal(local(presetToDate("tomorrow", now)), "2026-11-23 09:00");
  assert.equal(presetLabel("tomorrow", now), "Tomorrow, 9 am");
  assert.equal(presetLabel("tonight", now), "Tonight, 9 pm");
});

test("on Saturday morning, the weekend button is today", () => {
  const now = t("2026-11-21T08:00:00");
  assert.equal(local(presetToDate("weekend", now)), "2026-11-21 10:00");
  assert.equal(presetLabel("weekend", now), "Today, 10 am");
});

test("every button is always in the future", () => {
  for (let h = 0; h < 24; h++) {
    const now = t(`2026-11-21T${String(h).padStart(2, "0")}:30:00`);
    for (const p of ["tonight", "tomorrow", "weekend"] as const) assert.ok(presetToDate(p, now) > now, `${p} at ${h}:30`);
  }
});

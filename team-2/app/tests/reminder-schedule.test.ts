import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_REMINDERS, MORNING_ID, diffPending, nextMorning, notificationId, planNotifications } from "../src/lib/reminder-schedule";
import { MORNING_LINES, morningLine } from "../src/lib/today";
import type { BloomData, Idea, Step } from "../src/lib/types";

const now = new Date(2026, 10, 9, 10, 0, 0); // 9 Nov 2026, 10:00 local time

const idea = (id: string, status: Idea["status"] = "growing"): Idea => ({
  id, title: `Idea ${id}`, note: "", color: "cobalt", status, createdAt: now.toISOString(), lastWateredAt: now.toISOString(),
});
const step = (id: string, ideaId: string, remindAt: Date | null, extra: Partial<Step> = {}): Step => ({
  id, ideaId, text: `Step ${id}`, source: "you", createdAt: now.toISOString(), remindAt: remindAt?.toISOString() ?? null, doneAt: null, notifiedAt: null, ...extra,
});
const garden = (ideas: Idea[], steps: Step[], morning = false): BloomData => ({
  ideas, steps, materials: [], settings: { morningEnabled: morning, morningTime: "08:00", lastMorningShown: null },
});
const at = (h: number, dayOffset = 0) => new Date(2026, 10, 9 + dayOffset, h, 0, 0);

test("each future reminder on a growing idea becomes one scheduled notification that opens the idea", () => {
  const plan = planNotifications(garden([idea("a")], [step("s1", "a", at(19))]), now);
  assert.equal(plan.length, 1);
  assert.equal(plan[0].id, notificationId("s1"));
  assert.equal(plan[0].at.getTime(), at(19).getTime());
  assert.equal(plan[0].url, "/garden/a");
  assert.match(plan[0].title, /Idea a/);
});

test("done, past, unreminded and rested or finished ideas' steps are not scheduled", () => {
  const plan = planNotifications(garden(
    [idea("a"), idea("b", "bloomed"), idea("c", "composted")],
    [
      step("done", "a", at(19), { doneAt: now.toISOString() }),
      step("past", "a", at(9)),
      step("none", "a", null),
      step("bloomed", "b", at(19)),
      step("composted", "c", at(19)),
      step("orphan", "missing", at(19)),
    ],
  ), now);
  assert.deepEqual(plan, []);
});

test("ids are stable per step and never collide with the morning note", () => {
  assert.equal(notificationId("abc"), notificationId("abc"));
  assert.notEqual(notificationId("abc"), notificationId("abd"));
  for (const id of ["", "x", "a-long-step-id-1234567890"]) assert.ok(notificationId(id) >= 1000 && notificationId(id) <= 2_147_483_647);
  assert.ok(notificationId("anything") !== MORNING_ID);
});

test("only the soonest reminders fit, because iOS keeps 64 at most", () => {
  const steps = Array.from({ length: 70 }, (_, i) => step(`s${i}`, "a", new Date(at(11).getTime() + (70 - i) * 60_000)));
  const plan = planNotifications(garden([idea("a")], steps), now);
  assert.equal(plan.length, MAX_REMINDERS);
  assert.equal(plan[0].id, notificationId("s69"));
});

test("the morning note is the next 08:00 in local time, with that morning's steps", () => {
  assert.equal(nextMorning("08:00", now)?.getTime(), at(8, 1).getTime());
  assert.equal(nextMorning("11:30", now)?.getTime(), new Date(2026, 10, 9, 11, 30).getTime());
  assert.equal(nextMorning("14:00", now), null);
  const plan = planNotifications(garden([idea("a")], [step("tomorrow", "a", at(9, 1))], true), now);
  const morning = plan.find((p) => p.kind === "morning")!;
  assert.equal(morning.id, MORNING_ID);
  assert.equal(morning.at.getTime(), at(8, 1).getTime());
  // Encouraging and private: how many steps are waiting, never what they are
  assert.equal(morning.title, "Good morning 🌱");
  assert.match(morning.body, /^1 small step is waiting in your garden\. /);
  assert.doesNotMatch(morning.body, /Step tomorrow/);
  assert.equal(planNotifications(garden([idea("a")], [], false), now).some((p) => p.kind === "morning"), false);
});

test("an edited reminder is rescheduled, an unchanged one is left alone, a removed one is cancelled", () => {
  const before = planNotifications(garden([idea("a")], [step("keep", "a", at(19)), step("edit", "a", at(20)), step("gone", "a", at(21))]), now);
  const pending = before.map((p) => ({ id: p.id, key: p.key }));
  const after = planNotifications(garden([idea("a")], [step("keep", "a", at(19)), step("edit", "a", at(22))]), now);
  const { cancel, schedule } = diffPending(after, pending);
  assert.deepEqual(new Set(cancel), new Set([notificationId("edit"), notificationId("gone")]));
  assert.deepEqual(schedule.map((p) => p.id), [notificationId("edit")]);
});

test("signing out clears every notification Bloom scheduled", () => {
  const pending = [{ id: notificationId("a"), key: "k" }, { id: MORNING_ID, key: "m" }];
  assert.deepEqual(diffPending([], pending), { cancel: [notificationId("a"), MORNING_ID], schedule: [] });
});

test("the morning note's encouraging line is the same all day and changes the next day", () => {
  const monday = new Date(2026, 10, 30, 8, 0), mondayNight = new Date(2026, 10, 30, 23, 0), tuesday = new Date(2026, 11, 1, 8, 0);
  assert.equal(morningLine(monday), morningLine(mondayNight));
  assert.notEqual(morningLine(monday), morningLine(tuesday));
  assert.ok(MORNING_LINES.includes(morningLine(monday)));
  // a week of mornings never repeats a line
  const week = Array.from({ length: 7 }, (_, i) => morningLine(new Date(2026, 11, 1 + i, 8)));
  assert.equal(new Set(week).size, 7);
});

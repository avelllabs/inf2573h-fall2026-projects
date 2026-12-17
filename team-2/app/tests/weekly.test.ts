import assert from "node:assert/strict";
import { test } from "node:test";
import type { Idea, Step } from "../src/lib/types";
import { weekLabel, weeklyReport, weeklySummary, weekStart } from "../src/lib/weekly";

const local = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).toISOString();
const idea = (id: string, extra: Partial<Idea> = {}): Idea => ({ id, title: id, note: "", color: "cobalt", status: "growing", createdAt: "", lastWateredAt: "", ...extra });
const step = (id: string, ideaId: string, doneAt: string | null): Step => ({ id, ideaId, text: id, source: "you", createdAt: "", doneAt });

test("weeks run Monday to Sunday", () => {
  assert.equal(weekStart(new Date(2026, 10, 5)).toDateString(), new Date(2026, 10, 2).toDateString()); // Thursday
  assert.equal(weekStart(new Date(2026, 10, 2)).toDateString(), new Date(2026, 10, 2).toDateString()); // Monday itself
  assert.equal(weekStart(new Date(2026, 10, 8)).toDateString(), new Date(2026, 10, 2).toDateString()); // Sunday
  assert.equal(weekStart(new Date(2026, 10, 5), 1).toDateString(), new Date(2026, 9, 26).toDateString());
});

test("the report counts only this week's finished steps, by day and by project", () => {
  const ideas = [idea("a"), idea("b", { status: "bloomed", finishedAt: local(2026, 11, 4) }), idea("c", { status: "bloomed", finishedAt: local(2026, 10, 1) })];
  const steps = [
    step("s1", "a", local(2026, 11, 3)), step("s2", "a", local(2026, 11, 3)), step("s3", "b", local(2026, 11, 8, 23)),
    step("old", "a", local(2026, 11, 1, 23)), step("next", "a", local(2026, 11, 9, 0)), step("open", "a", null),
  ];
  const r = weeklyReport({ ideas, steps }, weekStart(new Date(2026, 10, 5)));
  assert.equal(r.stepsDone, 3);
  assert.deepEqual(r.days.map((d) => d.steps), [0, 2, 0, 0, 0, 0, 1]);
  assert.deepEqual(r.projects.map((p) => [p.idea.id, p.steps]), [["a", 2], ["b", 1]]);
  assert.equal(r.lastWeekSteps, 1);
  assert.equal(r.blooms, 1);
  assert.equal(r.busiest?.date.getDate(), 3);
});

test("the summary celebrates more, and never mentions a slower week", () => {
  const ideas = [idea("a")];
  const week = (n: number, last: number) => [
    ...Array.from({ length: n }, (_, i) => step(`n${i}`, "a", local(2026, 11, 3))),
    ...Array.from({ length: last }, (_, i) => step(`l${i}`, "a", local(2026, 10, 27))),
  ];
  const start = weekStart(new Date(2026, 10, 5));
  assert.match(weeklySummary(weeklyReport({ ideas, steps: week(3, 1) }, start)), /3 steps across 1 project, 2 more than the week before\. Tuesday was your busiest day\./);
  const slower = weeklySummary(weeklyReport({ ideas, steps: week(1, 5) }, start));
  assert.equal(slower, "You finished 1 step across 1 project.");
  assert.match(weeklySummary(weeklyReport({ ideas, steps: [] }, start)), /^A quiet week\./);
});

test("the week label handles a change of month", () => {
  assert.equal(weekLabel(new Date(2026, 10, 2)), "Nov 2 – 8");
  assert.equal(weekLabel(new Date(2026, 9, 26)), "Oct 26 – Nov 1");
});

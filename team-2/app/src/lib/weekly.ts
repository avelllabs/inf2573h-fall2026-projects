import { dayKey } from "./dates";
import type { BloomData, Idea } from "./types";

// The weekly review, worked out from what actually happened in the garden. Weeks run Monday to Sunday.
export type WeekDay = { date: Date; steps: number };
export type WeeklyReport = {
  start: Date;
  days: WeekDay[];
  stepsDone: number;
  lastWeekSteps: number;
  projects: { idea: Idea; steps: number }[];
  blooms: number;
  busiest: WeekDay | null;
};

const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

export function weekStart(now = new Date(), weeksAgo = 0): Date {
  const sinceMonday = (now.getDay() + 6) % 7;
  return addDays(now, -sinceMonday - weeksAgo * 7);
}

export function weeklyReport(data: Pick<BloomData, "ideas" | "steps">, start: Date): WeeklyReport {
  const end = addDays(start, 7);
  const lastStart = addDays(start, -7);
  const within = (iso: string | null | undefined, from: Date, to: Date) => {
    if (!iso) return false;
    const t = new Date(iso).getTime();
    return t >= from.getTime() && t < to.getTime();
  };
  const done = data.steps.filter((s) => within(s.doneAt, start, end));
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(start, i);
    return { date, steps: done.filter((s) => dayKey(new Date(s.doneAt!)) === dayKey(date)).length };
  });
  const projects = data.ideas
    .map((idea) => ({ idea, steps: done.filter((s) => s.ideaId === idea.id).length }))
    .filter((p) => p.steps > 0)
    .sort((a, b) => b.steps - a.steps);
  const busiest = days.reduce<WeekDay | null>((top, d) => (d.steps > (top?.steps ?? 0) ? d : top), null);
  return {
    start,
    days,
    stepsDone: done.length,
    lastWeekSteps: data.steps.filter((s) => within(s.doneAt, lastStart, start)).length,
    projects,
    blooms: data.ideas.filter((i) => i.status === "bloomed" && within(i.finishedAt, start, end)).length,
    busiest,
  };
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

// Written to stay gentle: a slower week is never compared with a better one
export function weeklySummary(r: WeeklyReport): string {
  if (!r.stepsDone) return "A quiet week. Ideas rest when you do, and they'll be here when you're ready.";
  const more = r.stepsDone - r.lastWeekSteps;
  const parts = [`You finished ${plural(r.stepsDone, "step")} across ${plural(r.projects.length, "project")}${more > 0 && r.lastWeekSteps > 0 ? `, ${more} more than the week before` : ""}.`];
  if (r.busiest && r.busiest.steps > 1) parts.push(`${r.busiest.date.toLocaleDateString("en", { weekday: "long" })} was your busiest day.`);
  if (r.blooms) parts.push(`${plural(r.blooms, "project")} bloomed.`);
  return parts.join(" ");
}

export function weekLabel(start: Date): string {
  const end = addDays(start, 6);
  const month = (d: Date) => d.toLocaleDateString("en", { month: "short" });
  return start.getMonth() === end.getMonth()
    ? `${month(start)} ${start.getDate()} – ${end.getDate()}`
    : `${month(start)} ${start.getDate()} – ${month(end)} ${end.getDate()}`;
}

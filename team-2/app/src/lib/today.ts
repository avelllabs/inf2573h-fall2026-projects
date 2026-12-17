import { dayKey } from "./dates";
import type { BloomData, Step } from "./types";

// What's on a given day. Kept free of React so the in-app list, the morning note and the iPhone's
// scheduled notifications all agree. store.tsx re-exports these.

// Steps the person has dragged keep their order; the rest follow in the list's usual order after them
export function byOrder(a: Step, b: Step): number {
  return (a.order ?? Infinity) - (b.order ?? Infinity) || 0;
}

// `keyOf` turns a moment into its "YYYY-MM-DD" day. In the browser that's the device's own day; the server (the MCP
// connector) passes one for the person's time zone instead of its own.
export function todaysSteps(data: BloomData, now = new Date(), keyOf: (d: Date) => string = dayKey) {
  const today = keyOf(now);
  const live = new Set(data.ideas.filter((i) => i.status === "growing").map((i) => i.id));
  const due = data.steps.filter((s) => live.has(s.ideaId) && !s.doneAt && s.remindAt && keyOf(new Date(s.remindAt)) <= today);
  const doneToday = data.steps.filter((s) => live.has(s.ideaId) && s.doneAt && keyOf(new Date(s.doneAt)) === today);
  const open = data.steps.filter((s) => live.has(s.ideaId) && !s.doneAt && !s.remindAt);
  const upcoming = data.steps
    .filter((s) => live.has(s.ideaId) && !s.doneAt && s.remindAt && keyOf(new Date(s.remindAt)) > today)
    .sort((a, b) => (a.remindAt! < b.remindAt! ? -1 : 1));
  due.sort((a, b) => byOrder(a, b) || (a.remindAt! < b.remindAt! ? -1 : 1));
  open.sort(byOrder);
  return { due, doneToday, open, upcoming };
}

// Gentle lines for the morning note, one a day, so it never reads like the same check-in.
// The same list as morningLines in the iPhone app (BloomCore/Growth.swift).
export const MORNING_LINES = [
  "Just one is enough to help something grow.",
  "Pick the easiest one. It still counts.",
  "A few minutes is plenty for today.",
  "Your ideas are ready whenever you are.",
  "Start small. Your garden will notice.",
  "One small step today is enough.",
  "No rush. Water just one idea today.",
];

// The line for the day `now` falls on: the same all day, a different one tomorrow, the same as on the iPhone
export function morningLine(now = new Date()): string {
  const day = now.getFullYear() * 372 + (now.getMonth() + 1) * 31 + now.getDate();
  return MORNING_LINES[day % MORNING_LINES.length];
}

// The morning note for the day that `now` falls on. It's encouraging and private: it says how many steps are
// waiting but not what they are, since anyone can see a lock screen. Opening Bloom shows the steps themselves.
export function morningDigestFor(data: BloomData, now = new Date()): { title: string; body: string } {
  const { due, open } = todaysSteps(data, now);
  const list = (due.length ? due : open).slice(0, 3);
  const title = "Good morning 🌱";
  if (!list.length) return { title, body: "Your garden is resting today. Plant an idea whenever one comes to you." };
  const n = due.length || list.length;
  const waiting = n === 1 ? "1 small step is waiting in your garden." : `${n} small steps are waiting in your garden.`;
  return { title, body: `${waiting} ${morningLine(now)}` };
}

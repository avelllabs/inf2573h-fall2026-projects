import type { PetalColor } from "./types";

// Team gardens are a prototype: there's no shared backend yet, so teammates are samples (the page says so)
// and a team garden lives in one person's own garden. Never show these as if they were real people.
export type SampleFlower = { id: string; author: string; title: string; steps: number; done: number; status: "growing" | "bloomed"; color: PetalColor; cheers: number; stepsThisWeek: number };

export const SAMPLE_TEAMMATES: SampleFlower[] = [
  { id: "c-pod", author: "Noor", title: "Start a podcast with my sister", steps: 7, done: 7, status: "bloomed", color: "cobalt", cheers: 4, stepsThisWeek: 4 },
  { id: "c-bike", author: "Theo", title: "Fix up the old road bike", steps: 5, done: 3, status: "growing", color: "butter", cheers: 2, stepsThisWeek: 2 },
  { id: "c-site", author: "Ana", title: "Put my design work online", steps: 8, done: 5, status: "growing", color: "plum", cheers: 3, stepsThisWeek: 3 },
];

export const SAMPLE_TEAM_NAMES = Array.from(new Set(SAMPLE_TEAMMATES.map((f) => f.author)));

const FRIEND_COLORS: PetalColor[] = ["periwinkle", "blush", "butter", "plum", "cobalt"];

// A sample teammate wears their flower's colour. Anyone else keeps the same colour every time, picked from their name.
export function personColor(name: string): PetalColor {
  const sample = SAMPLE_TEAMMATES.find((f) => f.author === name);
  if (sample) return sample.color;
  const sum = Array.from(name).reduce((total, ch) => total + (ch.codePointAt(0) ?? 0), 0);
  return FRIEND_COLORS[sum % FRIEND_COLORS.length];
}

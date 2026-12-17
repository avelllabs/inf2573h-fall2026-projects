import { IDEA_NAME_MAX } from "./home";
import type { BloomData, PetalColor, Settings } from "./types";

// The garden's ground rules, shared by the page (store.tsx) and the server (the MCP connector), so an idea planted
// from someone's own AI looks exactly like one planted in Bloom. No React here.

export const DEFAULT_SETTINGS: Settings = { morningEnabled: true, morningTime: "08:00", lastMorningShown: null };
export const EMPTY_GARDEN: BloomData = { ideas: [], steps: [], materials: [], settings: DEFAULT_SETTINGS };
export const PETAL_COLORS: PetalColor[] = ["cobalt", "blush", "periwinkle", "plum", "butter"];

// An idea's name: the first line of the note, at most 50 characters, cut at a word where possible
export function titleFrom(note: string): string {
  const first = note.trim().split("\n")[0].replace(/\s+/g, " ");
  const clean = first.charAt(0).toUpperCase() + first.slice(1);
  return clampName(clean);
}

export function clampName(name: string): string {
  const n = name.trim();
  if (n.length <= IDEA_NAME_MAX) return n;
  const cut = n.slice(0, IDEA_NAME_MAX - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > 30 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

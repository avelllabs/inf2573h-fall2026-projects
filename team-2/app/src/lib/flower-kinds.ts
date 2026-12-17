import type { Idea } from "./types";

// Which kind of flower each idea grows, and the new kinds a garden finds as its ideas bloom. Shared by the page,
// the server (the MCP connector) and the album; the iPhone app has the same rules in BloomCore/Flowers.swift.
// No React here, and no drawing: the names and pictures are in garden-art/flowers.js.

// Every garden starts with these five, in the order older ideas were given them by id
export const FIRST_FLOWERS = ["cosmos", "dandelion", "tulip", "bellflower", "aster"];
// Each idea that blooms finds the next of these, in this order
export const FOUND_FLOWERS = ["lotus", "plum", "orchid", "iris", "chrysanthemum", "poppy", "morning-glory"];
export const ALL_FLOWERS = [...FIRST_FLOWERS, ...FOUND_FLOWERS];

// A stable number per id, the same as stableHash() in the iPhone app
export function idHash(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return Math.abs(h);
}

// The kind an idea grows. New ideas keep the kind they were given when planted; ideas planted before there was a
// choice get one of the first five from their id, as they always have, so no flower ever changes.
export function flowerOf(idea: Pick<Idea, "id" | "flower">): string {
  if (idea.flower && ALL_FLOWERS.includes(idea.flower)) return idea.flower;
  return FIRST_FLOWERS[idHash(idea.id) % FIRST_FLOWERS.length];
}

export type FoundFlower = { kind: string; at: string; by: Idea };

const bloomedAt = (i: Idea) => i.finishedAt ?? i.lastWateredAt;

// The kinds this garden has found: one for each idea that bloomed, oldest bloom first, with when and which idea
export function foundFlowers(ideas: Idea[]): FoundFlower[] {
  const bloomed = ideas
    .filter((i) => i.status === "bloomed")
    .sort((a, b) => (bloomedAt(a) < bloomedAt(b) ? -1 : bloomedAt(a) > bloomedAt(b) ? 1 : a.id < b.id ? -1 : 1));
  return FOUND_FLOWERS.slice(0, bloomed.length).map((kind, n) => ({ kind, at: bloomedAt(bloomed[n]), by: bloomed[n] }));
}

// Every kind a new idea could grow now
export function flowersToPlant(ideas: Idea[]): string[] {
  return [...FIRST_FLOWERS, ...foundFlowers(ideas).map((f) => f.kind)];
}

// The kind for an idea being planted now: any of the garden's flowers, picked at random
export function pickFlower(ideas: Idea[], random: () => number = Math.random): string {
  const kinds = flowersToPlant(ideas);
  return kinds[Math.min(kinds.length - 1, Math.floor(random() * kinds.length))];
}

// The flower found when this idea bloomed, if it found one
export function foundBy(ideas: Idea[], ideaId: string): FoundFlower | undefined {
  return foundFlowers(ideas).find((f) => f.by.id === ideaId);
}

// Types for flowers.js (plain JavaScript geometry, kept as-is so the design preview and the app share one drawing)

export type FlowerStage = "seed" | "sprout" | "bud" | "bloom";
export type Pigment = "cobalt" | "blush" | "periwinkle" | "plum" | "butter";
export type Species = { id: string; name: string; zh: string; water?: boolean };

export const INK: string;
export const PIGMENTS: Record<Pigment, [string, string]>;
export const SPECIES: Species[];
/** The five kinds every garden starts with, in the order ideas are given them by id */
export const STARTERS: string[];
export const STAGES: FlowerStage[];
export const VIEWBOX: string;
/** The part every species paints into, with a margin: "x y width height" */
export const VIEWBOX_GARDEN: string;

export function hashString(s: string): number;
/** The shared SVG filters (washes, ink, pencil), once per page */
export function filterDefs(): string;
export function sceneFilterDefs(): string;
/** One plant as SVG content (no <svg> wrapper); the same id always draws the same plant */
export function plantMarkup(opts: { species: string | Species; stage: FlowerStage; color?: Pigment | null; id?: string }): string;
export function plantSvg(
  opts: { species: string | Species; stage: FlowerStage; color?: Pigment | null; id?: string },
  frame?: { width?: number; defs?: boolean; label?: string; garden?: boolean },
): string;

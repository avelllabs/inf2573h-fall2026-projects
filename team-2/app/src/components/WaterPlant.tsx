import { plantState, stageLabel } from "./Plant";
import { plantMarkup, VIEWBOX_GARDEN } from "@/lib/garden-art/flowers";
import { flowerOf } from "@/lib/flower-kinds";
import type { Idea, Step } from "@/lib/types";

// Bloom's flowers: drawn in code with brush ink, watercolour washes and pencil grain (lib/garden-art/flowers.js).
// Each idea grows its own kind (picked when it was planted, or one of the first five from its id for older ideas)
// in its own colour; the same idea always draws the same flower. The shared filters come from <PlantFilters /> in
// the root layout.

const [VX, VY, VW, VH] = VIEWBOX_GARDEN.split(" ").map(Number);

type Props = { idea: Idea; steps: Step[]; size?: number; className?: string };

export function WaterPlant({ idea, steps, size = 72, className }: Props) {
  const { stage, resting } = plantState(idea, steps);
  const markup = plantMarkup({ species: flowerOf(idea), stage, color: idea.color, id: idea.id });

  return (
    <svg
      viewBox={`${VX} ${VY} ${VW} ${VH}`}
      width={size}
      height={(size * VH) / VW}
      overflow="visible"
      className={`water-plant ${resting ? "is-resting" : ""} ${className ?? ""}`}
      role="img"
      aria-label={`${idea.title}: ${stageLabel(stage, resting)}`}
    >
      {/* A resting plant leans over a little, from where it meets the ground */}
      <g transform={resting ? "rotate(10 60 150)" : undefined} dangerouslySetInnerHTML={{ __html: markup }} />
    </svg>
  );
}

// A kind of flower on its own, in its natural colours: for the album and the moment a new one is found.
// `ghost` draws one still to find as a faint pencil outline.
export function FlowerArt({ kind, size, ghost = false, label }: { kind: string; size: number; ghost?: boolean; label?: string }) {
  const markup = plantMarkup({ species: kind, stage: "bloom", color: null, id: "album" });
  return (
    <svg
      viewBox={`${VX} ${VY} ${VW} ${VH}`}
      width={size}
      height={(size * VH) / VW}
      overflow="visible"
      className={`flower-art ${ghost ? "is-ghost" : ""}`}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      dangerouslySetInnerHTML={{ __html: markup }}
    />
  );
}

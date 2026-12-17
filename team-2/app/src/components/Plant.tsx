import type { Idea, PetalColor, Step } from "@/lib/types";
import { daysSince } from "@/lib/dates";

export type Stage = "seed" | "sprout" | "bud" | "bloom";

export const PETAL: Record<PetalColor, { fill: string; shadow: string }> = {
  // Colours come from the active theme (see --petal-* in globals.css)
  cobalt: { fill: "var(--petal-cobalt)", shadow: "var(--petal-cobalt-2)" },
  blush: { fill: "var(--petal-blush)", shadow: "var(--petal-blush-2)" },
  periwinkle: { fill: "var(--petal-periwinkle)", shadow: "var(--petal-periwinkle-2)" },
  plum: { fill: "var(--petal-plum)", shadow: "var(--petal-plum-2)" },
  butter: { fill: "var(--petal-butter)", shadow: "var(--petal-butter-2)" },
};

export const WILT_DAYS = 7;

export function plantState(idea: Idea, steps: Step[]) {
  const mine = steps.filter((s) => s.ideaId === idea.id);
  const done = mine.filter((s) => s.doneAt).length;
  // seed: no step yet · sprout: has a next step (first bud) · bud: steps done · bloom: finished
  let stage: Stage = "seed";
  if (idea.status === "bloomed") stage = "bloom";
  else if (done >= 1) stage = "bud";
  else if (mine.length) stage = "sprout";
  const resting = idea.status === "growing" && daysSince(idea.lastWateredAt) >= WILT_DAYS;
  return { stage, done, resting };
}

export function stageLabel(stage: Stage, resting: boolean) {
  if (resting) return "Resting";
  return { seed: "Seed", sprout: "First bud", bud: "Growing", bloom: "In bloom" }[stage];
}

type Props = { idea: Idea; steps: Step[]; size?: number; className?: string };

// Riso-style plant: every coloured shape is printed twice, slightly offset, like two ink layers
export function Plant({ idea, steps, size = 120, className }: Props) {
  const { stage, done, resting } = plantState(idea, steps);
  const c = PETAL[idea.color] ?? PETAL.cobalt;
  const leaf = "var(--leaf-ink)";
  const leafShadow = "var(--leaf-2)";
  const stemTop = stage === "seed" ? 128 : stage === "sprout" ? 96 : stage === "bud" ? 62 : 46;
  const scale = stage === "bloom" ? Math.min(1.45, 0.85 + done * 0.08) : 1;
  const droop = resting ? "rotate(14 60 140)" : undefined;

  return (
    <svg viewBox="0 0 120 160" width={size} height={(size * 160) / 120} className={className} role="img" aria-label={`${idea.title}: ${stageLabel(stage, resting)}`} style={resting ? { filter: "saturate(0.45)", opacity: 0.85 } : undefined}>
      <ellipse cx="60" cy="146" rx="38" ry="7" fill="var(--soil)" />
      <ellipse cx="58" cy="144" rx="30" ry="5" fill="var(--soil-2)" />

      {stage === "seed" && (
        <g>
          <ellipse cx="62" cy="134" rx="9" ry="6" fill={c.shadow} />
          <ellipse cx="60" cy="132" rx="9" ry="6" fill="var(--seed)" />
          <path d="M60 127 C60 120 64 116 68 114" stroke={leaf} strokeWidth="2.5" fill="none" strokeLinecap="round" />
        </g>
      )}

      {stage !== "seed" && (
        <g transform={droop}>
          <path d={`M60 142 C58 120 62 ${stemTop + 30} 60 ${stemTop}`} stroke={leafShadow} strokeWidth="5" fill="none" transform="translate(2 1)" />
          <path d={`M60 142 C58 120 62 ${stemTop + 30} 60 ${stemTop}`} stroke={leaf} strokeWidth="3.5" fill="none" strokeLinecap="round" />
          <path d="M60 124 C44 120 36 108 38 98 C50 102 58 110 60 124 Z" fill={leafShadow} transform="translate(2 2)" />
          <path d="M60 124 C44 120 36 108 38 98 C50 102 58 110 60 124 Z" fill={leaf} />
          {stage !== "sprout" && (
            <>
              <path d="M61 112 C76 108 84 96 82 86 C70 90 62 98 61 112 Z" fill={leafShadow} transform="translate(2 2)" />
              <path d="M61 112 C76 108 84 96 82 86 C70 90 62 98 61 112 Z" fill={leaf} />
            </>
          )}

          {stage === "sprout" && (
            <g>
              <circle cx="62" cy={stemTop + 1} r="6" fill={c.shadow} />
              <circle cx="60" cy={stemTop} r="6" fill={c.fill} />
            </g>
          )}

          {stage === "bud" && (
            <g>
              <path d={`M60 ${stemTop + 4} C70 ${stemTop - 4} 80 ${stemTop} 86 ${stemTop + 8}`} stroke={leaf} strokeWidth="2" fill="none" />
              {[0, 1, 2].slice(0, Math.min(3, done)).map((n) => {
                const x = 66 + n * 9;
                const y = stemTop + 4 + n * 3;
                return (
                  <g key={n}>
                    <path d={`M${x - 5} ${y} Q${x} ${y + 14} ${x + 5} ${y} Q${x} ${y - 4} ${x - 5} ${y} Z`} fill={c.shadow} transform="translate(1.5 1.5)" />
                    <path d={`M${x - 5} ${y} Q${x} ${y + 14} ${x + 5} ${y} Q${x} ${y - 4} ${x - 5} ${y} Z`} fill={c.fill} />
                  </g>
                );
              })}
              <ellipse cx="62" cy={stemTop + 1} rx="6" ry="9" fill={c.shadow} />
              <ellipse cx="60" cy={stemTop} rx="6" ry="9" fill={c.fill} />
            </g>
          )}

          {stage === "bloom" && (
            <g transform={`translate(60 ${stemTop}) scale(${scale})`}>
              {Array.from({ length: 6 + Math.min(done, 8) }).map((_, i, arr) => {
                const a = (i / arr.length) * 360;
                return (
                  <g key={i} transform={`rotate(${a})`}>
                    <ellipse cx="2" cy="-15" rx="7" ry="13" fill={c.shadow} />
                    <ellipse cx="0" cy="-16" rx="7" ry="13" fill={c.fill} className="petal-ink" />
                  </g>
                );
              })}
              <circle cx="1.5" cy="1.5" r="8" fill="var(--center-2)" />
              <circle cx="0" cy="0" r="8" fill="var(--center)" />
            </g>
          )}
        </g>
      )}
    </svg>
  );
}

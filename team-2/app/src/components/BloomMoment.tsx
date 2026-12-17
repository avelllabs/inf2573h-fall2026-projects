"use client";

import Link from "next/link";
import { useEffect, useRef, type CSSProperties } from "react";
import { HILL_BACK, HILL_FRONT } from "@/lib/garden-card";
import { foundBy } from "@/lib/flower-kinds";
import { SPECIES } from "@/lib/garden-art/flowers";
import { useBloom } from "@/lib/store";
import { holdSurvey } from "@/lib/study-survey-client";
import type { Idea, Step } from "@/lib/types";
import { plantState } from "./Plant";
import { FlowerArt, WaterPlant } from "./WaterPlant";

// Where each petal flies, spread evenly by the golden angle so it looks scattered but never bunches up
const PETALS = Array.from({ length: 28 }, (_, i) => {
  const angle = (i * 137.5 * Math.PI) / 180;
  const reach = 150 + ((i * 37) % 210);
  return {
    x: Math.round(Math.cos(angle) * reach),
    // Each one lifts to its own height, then drifts down past the flower
    lift: -(50 + ((i * 71) % 210)),
    y: 110 + ((i * 43) % 280),
    size: 9 + (i % 4) * 3,
    spin: 120 + ((i * 53) % 300),
    delay: 950 + ((i * 29) % 420),
    accent: i % 4 === 3,
  };
});

// A popup for the moment an idea blooms: the plant rises, the flower opens and its petals scatter. The sound is timed to match.
export function BloomMoment({ idea, steps, onClose }: { idea: Idea; steps: Step[]; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const { done } = plantState(idea, steps);
  const { data } = useBloom();
  // Each bloom finds a new kind of flower, until all of them are found
  const found = foundBy(data.ideas, idea.id);
  const foundName = found && SPECIES.find((s) => s.id === found.kind)?.name;

  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
    // Focus starts on the card, so neither button looks pressed before anyone has chosen. Tab still reaches both.
    card.current?.focus();
    // Any study ratings wait until this has been closed
    holdSurvey(true);
    return () => holdSurvey(false);
  }, []);

  return (
    <dialog ref={dialog} className="bloom-moment" aria-labelledby="bloom-title" onClose={onClose} onClick={(e) => { if (e.target === dialog.current) dialog.current?.close(); }}>
      <div ref={card} className={`bloom-card ${found ? "has-found" : ""}`} tabIndex={-1}>
        <span className="bloom-sun" aria-hidden="true" />
        <svg className="bloom-land" viewBox="0 0 1000 420" preserveAspectRatio="none" aria-hidden="true">
          <path className="team-hill-back" d={HILL_BACK} />
          <path className="team-hill-front" d={HILL_FRONT} />
        </svg>
        <div className="bloom-words">
          <h2 id="bloom-title" className="display-sm">It bloomed!</h2>
          <p className="h2">{idea.title}</p>
          <p className="sub">{done > 0 ? `${done} ${done === 1 ? "step" : "steps"}, from seed to bloom` : "From seed to bloom"}</p>
          {idea.finishNote && <p className="sub">&ldquo;{idea.finishNote}&rdquo;</p>}
        </div>
        <div className="bloom-flower">
          <span className="bloom-burst" aria-hidden="true">
            {PETALS.map((p, i) => (
              <span
                key={i}
                className="bloom-petal"
                style={{ "--x": `${p.x}px`, "--lift": `${p.lift}px`, "--y": `${p.y}px`, "--spin": `${p.spin}deg`, "--size": `${p.size}px`, animationDelay: `${p.delay}ms`, background: `var(--petal-${idea.color}${p.accent ? "-2" : ""})` } as CSSProperties}
              />
            ))}
          </span>
          <WaterPlant idea={idea} steps={steps} size={240} />
        </div>
        {found && (
          <div className="bloom-found">
            <span className="bloom-found-art"><FlowerArt kind={found.kind} size={44} /></span>
            <div className="bloom-found-words">
              <p className="bloom-found-title">New flower found: {foundName}</p>
              <p className="sub">It&rsquo;s pressed in your album, and it can grow from the next ideas you plant.</p>
            </div>
            <Link href="/garden/flowers" className="btn btn-ghost btn-sm">See your flowers</Link>
          </div>
        )}
        <div className="bloom-actions row center">
          <Link href="/garden" className="btn btn-dark">See it in your garden</Link>
          <button type="button" className="btn btn-ghost" onClick={() => dialog.current?.close()}>Stay here</button>
        </div>
      </div>
    </dialog>
  );
}

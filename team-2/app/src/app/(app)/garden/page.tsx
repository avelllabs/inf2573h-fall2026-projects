"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { plantState, stageLabel } from "@/components/Plant";
import { FlowerArt, WaterPlant } from "@/components/WaterPlant";
import { DreamScene } from "@/components/GardenArt";
import { ALL_FLOWERS, FIRST_FLOWERS, foundFlowers } from "@/lib/flower-kinds";
import { useBloom } from "@/lib/store";
import type { Idea, Step } from "@/lib/types";

const fmt = (iso: string) => new Date(iso).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function StepHistory({ steps }: { steps: Step[] }) {
  const done = steps.filter((s) => s.doneAt).sort((a, b) => (a.doneAt! < b.doneAt! ? -1 : 1));
  const open = steps.filter((s) => !s.doneAt);
  return (
    <ul className="history">
      {done.map((s) => (
        <li key={s.id}>
          <span>{s.text}</span>
          <span className="history-date">{fmt(s.doneAt!)}</span>
        </li>
      ))}
      {open.map((s) => (
        <li key={s.id} className="is-open">
          <span>{s.text}</span>
          <span className="history-date">{s.remindAt ? fmt(s.remindAt) : "to do"}</span>
        </li>
      ))}
    </ul>
  );
}

type Pick = { id: string; left: number; top: number; arrow: number; above: boolean };
const CARD_W = 320;

// The small card that opens beside a flower: its stage, the steps it took, and a way in
function FlowerCard({ idea, steps, pick, onClose }: { idea: Idea; steps: Step[]; pick: Pick; onClose: (refocus: boolean) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const mine = steps.filter((s) => s.ideaId === idea.id);
  const state = plantState(idea, steps);

  useEffect(() => {
    ref.current?.focus();
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose(true);
    const down = (e: MouseEvent) => {
      const t = e.target as HTMLElement;
      // Clicking another flower switches the card, so leave that to the flower's own click
      if (!ref.current?.contains(t) && !t.closest(".plot")) onClose(false);
    };
    window.addEventListener("keydown", key);
    document.addEventListener("mousedown", down);
    return () => {
      window.removeEventListener("keydown", key);
      document.removeEventListener("mousedown", down);
    };
  }, [onClose]);

  return (
    <div
      ref={ref}
      className={`flower-card ${pick.above ? "is-above" : ""}`}
      role="dialog"
      aria-labelledby="fc-title"
      tabIndex={-1}
      style={{ left: pick.left, top: pick.top, ["--arrow" as string]: `${pick.arrow}px` }}
    >
      <div className="flower-card-head">
        <p className="eyebrow">
          {idea.status === "bloomed" ? `bloomed · ${fmt(idea.finishedAt ?? idea.lastWateredAt)}` : stageLabel(state.stage, state.resting).toLowerCase()}
        </p>
        <button type="button" className="icon-btn" aria-label="Close" onClick={() => onClose(true)}>
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
        </button>
      </div>
      <h3 id="fc-title" className="flower-card-title">
        <Link href={`/garden/${idea.id}`}>{idea.title}</Link>
      </h3>
      <p className="meta">{plural(state.done, "step")} done, planted {fmt(idea.createdAt)}</p>
      {idea.finishNote && <p className="flower-card-note">&ldquo;{idea.finishNote}&rdquo;</p>}
      {mine.length > 0 ? <StepHistory steps={mine} /> : <p className="meta">No steps yet.</p>}
      <Link href={`/garden/${idea.id}`} className="link">Open this idea</Link>
    </div>
  );
}

function GardenGrid({ ideas, steps }: { ideas: Idea[]; steps: Step[] }) {
  // One flower per idea, oldest first, like plots filling in over time
  const planted = [...ideas].sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
  const wrap = useRef<HTMLDivElement>(null);
  const [pick, setPick] = useState<Pick | null>(null);
  const picked = pick ? planted.find((i) => i.id === pick.id) : undefined;
  const bloomedCount = ideas.filter((i) => i.status === "bloomed").length;
  const growingCount = ideas.length - bloomedCount;
  // Empty plots fill out the rows (10 across on a laptop, 5 on a phone), with room to grow
  const empty = Math.max(20, Math.ceil((planted.length + 5) / 10) * 10) - planted.length;

  function open(e: React.MouseEvent<HTMLButtonElement>, id: string) {
    if (pick?.id === id) return setPick(null);
    const b = e.currentTarget.getBoundingClientRect();
    const w = wrap.current!.getBoundingClientRect();
    const width = Math.min(CARD_W, w.width - 16);
    const centre = b.left + b.width / 2 - w.left;
    const left = Math.max(8, Math.min(centre - width / 2, w.width - width - 8));
    // Open below the flower unless it sits near the bottom of the window
    const above = window.innerHeight - b.bottom < 320 && b.top > 360;
    setPick({ id, left, top: above ? b.top - w.top - 10 : b.bottom - w.top + 10, arrow: centre - left, above });
  }

  const close = useCallback((refocus: boolean) => {
    setPick((p) => {
      if (p && refocus) wrap.current?.querySelector<HTMLElement>(`[data-plot="${p.id}"]`)?.focus();
      return null;
    });
  }, []);

  useEffect(() => {
    // The card is placed from the flower's position, so a resize just closes it
    const resize = () => setPick(null);
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);

  return (
    <div className="plots dream" ref={wrap}>
      <DreamScene />
      <ul className="plot-grid" aria-label="One flower per idea. Choose one to see its story.">
        {planted.map((idea) => (
          <li key={idea.id}>
            <button
              type="button"
              data-plot={idea.id}
              className={`plot ${pick?.id === idea.id ? "on" : ""}`}
              aria-expanded={pick?.id === idea.id}
              aria-haspopup="dialog"
              title={idea.title}
              onClick={(e) => open(e, idea.id)}
            >
              <WaterPlant idea={idea} steps={steps} size={72} />
            </button>
          </li>
        ))}
        {Array.from({ length: empty }, (_, i) => (
          <li key={`e${i}`} className="plot-empty" aria-hidden="true" />
        ))}
      </ul>
      <div className="plots-foot">
        <span>{plural(bloomedCount, "idea")} bloomed · {growingCount} growing</span>
        <span>click a flower to see its story</span>
      </div>
      {pick && picked && <FlowerCard key={picked.id} idea={picked} steps={steps} pick={pick} onClose={close} />}
    </div>
  );
}

export default function GardenPage() {
  const { data, loadSample } = useBloom();
  const live = data.ideas.filter((i) => i.status !== "composted");
  const composted = data.ideas.filter((i) => i.status === "composted");
  const first = [...live].sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1))[0];
  const found = foundFlowers(data.ideas);

  return (
    <div className="page garden-page">
      <header className="page-head row-between">
        <div>
          <p className="eyebrow">since {first ? fmt(first.createdAt) : "today"}</p>
          <h1 className="garden-title">Your garden</h1>
        </div>
        <div className="row">
          {/* The way into the album, and how many flowers are found */}
          <Link href="/garden/flowers" className="btn btn-ghost btn-sm album-link">
            <FlowerArt kind="cosmos" size={18} />
            Your flowers <span className="album-count">{FIRST_FLOWERS.length + found.length}/{ALL_FLOWERS.length}</span>
          </Link>
          <Link href="/new" className="btn btn-dark btn-sm">Plant an idea</Link>
        </div>
      </header>

      {data.ideas.length === 0 ? (
        <div className="card empty big-empty">
          <p className="hand big">An empty plot, ready for seeds.</p>
          <p className="sub">Every idea you plant grows here. Finished ones stay in bloom for good.</p>
          <div className="row center">
            <Link href="/new" className="btn btn-dark">Plant your first idea</Link>
            <button type="button" className="btn btn-ghost" onClick={() => loadSample()}>Load the demo garden</button>
          </div>
        </div>
      ) : (
        <>
          {live.length > 0 ? <GardenGrid ideas={live} steps={data.steps} /> : <p className="hand big">Nothing growing right now.</p>}
          {composted.length > 0 && (
            <details className="compost">
              <summary>Compost ({composted.length})</summary>
              <p className="sub">Ideas you let go. They fed the soil.</p>
              <ul className="mini">
                {composted.map((i) => (
                  <li key={i.id}><Link href={`/garden/${i.id}`}>{i.title}</Link></li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </div>
  );
}

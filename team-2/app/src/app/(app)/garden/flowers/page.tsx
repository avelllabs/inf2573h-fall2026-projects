"use client";

import Link from "next/link";
import { plantState } from "@/components/Plant";
import { FlowerArt } from "@/components/WaterPlant";
import { SPECIES } from "@/lib/garden-art/flowers";
import { ALL_FLOWERS, FIRST_FLOWERS, FOUND_FLOWERS, foundFlowers, type FoundFlower } from "@/lib/flower-kinds";
import { useBloom } from "@/lib/store";

// The album: every kind of flower, each pressed on its own page. The first five are there from the start; each idea
// that blooms finds the next one (lib/flower-kinds.ts). Ones still to find are a faint pencil ghost on a dashed page.

const nameOf = (kind: string) => SPECIES.find((s) => s.id === kind)?.name ?? kind;
const day = (iso: string) => new Date(iso).toLocaleDateString([], { month: "short", day: "numeric" });
// Strips of tape, a different colour and tilt on each page
const TAPES = ["#f4c9d4", "#c9d9c2", "#cdd3f3", "#f6dfb3", "#dcd2f0"];

type AlbumPage = { kind: string; found?: FoundFlower; start?: boolean; toGo?: number };

export default function FlowersPage() {
  const { data } = useBloom();
  const found = foundFlowers(data.ideas);
  const next = FOUND_FLOWERS[found.length];
  const pages: AlbumPage[] = [
    // the newest finds first, then the five from the start, then the ones still to find, in the order they come
    ...[...found].reverse().map((f) => ({ kind: f.kind, found: f })),
    ...FIRST_FLOWERS.map((kind) => ({ kind, start: true })),
    ...FOUND_FLOWERS.slice(found.length).map((kind, i) => ({ kind, toGo: i + 1 })),
  ];

  // The growing idea nearest to blooming: the most of its steps done
  const closest = data.ideas
    .filter((i) => i.status === "growing")
    .map((idea) => {
      const total = data.steps.filter((s) => s.ideaId === idea.id).length;
      const { done } = plantState(idea, data.steps);
      return { idea, done, total };
    })
    .filter((c) => c.total > 0)
    .sort((a, b) => b.done / b.total - a.done / a.total || b.done - a.done)[0];

  return (
    <div className="page garden-page album-page">
      <Link href="/garden" className="back">← Garden</Link>
      <header className="page-head">
        <p className="eyebrow">{FIRST_FLOWERS.length + found.length} of {ALL_FLOWERS.length} found</p>
        <h1 className="garden-title">Your flowers</h1>
        <p className="sub">Every idea you bring into bloom finds a new kind of flower. Each idea you plant grows one of your flowers, picked at random.</p>
      </header>

      <section className="card album-next">
        {next ? (
          <>
            {/* In its own colours, so it's easy to see what's coming */}
            <span className="album-next-art"><FlowerArt kind={next} size={68} /></span>
            <div className="album-next-words">
              <h2 className="h2">Next: {nameOf(next)}</h2>
              <p className="sub">
                {closest
                  ? <>Found when your next idea blooms. Closest: &ldquo;{closest.idea.title}&rdquo;, {closest.done} of {closest.total} steps done.</>
                  : "Found when your next idea blooms."}
              </p>
            </div>
            {closest
              ? <Link href={`/garden/${closest.idea.id}`} className="btn btn-dark btn-sm">Open this idea</Link>
              : <Link href="/new" className="btn btn-dark btn-sm">Plant an idea</Link>}
          </>
        ) : (
          <div className="album-next-words">
            <h2 className="h2">All {ALL_FLOWERS.length} found</h2>
            <p className="sub">Every idea you plant grows one of them.</p>
          </div>
        )}
      </section>

      <ul className="album" aria-label="Your flowers">
        {pages.map((p, i) => {
          const name = nameOf(p.kind);
          const have = !p.toGo;
          return (
            <li key={p.kind} className={`album-sheet ${have ? "" : "is-locked"}`}>
              {have && <span className="album-tape" aria-hidden="true" style={{ background: TAPES[i % TAPES.length], rotate: `${(i % 3) * 3 - 4}deg` }} />}
              <span className="album-art"><FlowerArt kind={p.kind} size={112} ghost={!have} /></span>
              <h3 className="album-name">{name}</h3>
              {p.found && (
                <p className="album-when">
                  Found {day(p.found.at)}
                  <span className="album-by">when &ldquo;{p.found.by.title}&rdquo; bloomed</span>
                </p>
              )}
              {p.start && <p className="album-when">From the start</p>}
              {p.toGo && <p className="album-when">{p.toGo === 1 ? "Your next bloom" : `Bloom ${p.toGo} more ideas`}</p>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

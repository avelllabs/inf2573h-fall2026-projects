"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AiBadge } from "@/components/AiBadge";
import { DreamScene } from "@/components/GardenArt";
import { FlowerArt, WaterPlant } from "@/components/WaterPlant";
import { FREE_MONTHLY_BREAKDOWNS } from "@/lib/credits";
import { ALL_FLOWERS, FIRST_FLOWERS } from "@/lib/flower-kinds";
import { SPECIES } from "@/lib/garden-art/flowers";
import { samplePlant } from "@/lib/sample";
import { useBloom } from "@/lib/store";
import type { Idea } from "@/lib/types";
import todayOnIphone from "./iphone-today.jpg";

// "New to Bloom? Get to know it": what Bloom is, for someone arriving cold, with the demo and paths to log in or get started.
// The short entry screen at / links here. A signed-in visitor goes straight on to Home.
// The phone is a screenshot of the iPhone app's Today screen in the demo garden; everything else is drawn with the
// app's own components, so it stays true to the app.
// Motion: the hero rises in on load (CSS only). Further down, anything marked data-reveal fades up the first time it
// scrolls into view, and data-play starts a small scene inside (flowers growing, album pages, the chat). Both only
// switch on when the browser allows motion, so with Reduce Motion everything is simply there.

// A sample idea growing a chosen kind of flower
function sample(id: string, kind: string, color: Idea["color"], status: Idea["status"], steps: number, done: number) {
  const plant = samplePlant(id, color, status, steps, done);
  return { ...plant, idea: { ...plant.idea, flower: kind } };
}

const GROWTH = [
  { label: "Seed", line: "You plant it, half-formed", plant: sample("lp-seed", "cosmos", "blush", "growing", 0, 0) },
  { label: "First bud", line: "It has a next step", plant: sample("lp-bud", "cosmos", "blush", "growing", 1, 0) },
  { label: "Growing", line: "Every step waters it", plant: sample("lp-grow", "cosmos", "blush", "growing", 3, 2) },
  { label: "In bloom", line: "You say when it’s done", plant: sample("lp-bloom", "cosmos", "blush", "bloomed", 5, 5) },
];

const STEPS = [
  { title: "Plant it", body: "Type or say the project, however messy. That’s enough to start." },
  { title: "Take a small step", body: "The AI suggests a few 30-minute steps. Keep the ones you like, or write your own." },
  { title: "Watch it grow", body: "Each step you finish waters its flower. You decide when it’s in bloom." },
];

// A few pages of the flower album, as they look in the app: the newest find first, then one from the start, then the
// next to find
const ALBUM = [
  { kind: "plum", when: "Found Nov 26", by: "Run my first 5K" },
  { kind: "lotus", when: "Found Nov 12", by: "Start a podcast" },
  { kind: "cosmos", when: "From the start" },
  { kind: "orchid", when: "Your next bloom", locked: true },
];
const TAPES = ["#f4c9d4", "#c9d9c2", "#cdd3f3"];
const nameOf = (kind: string) => SPECIES.find((s) => s.id === kind)?.name ?? kind;

const PLACES = [
  { title: "On the web", body: "Plant ideas and plan your week on any computer." },
  { title: "On your iPhone", body: "Tick off a step wherever you are, with a kind note each morning." },
  { title: "With your AI assistant", body: "Connect Claude or another assistant, and ask it to plant an idea or add steps." },
];

const PROMISES = [
  { title: "A kind note each morning", body: "At the time you choose, with a new line of encouragement every day. Never a list of what’s overdue." },
  { title: "You stay in charge", body: "Anything the AI suggests is marked AI. Nothing is kept until you choose it." },
  { title: "Grow together", body: "Share a garden with friends. Your flowers grow side by side, and you cheer each other on." },
];

export default function WelcomePage() {
  const { ready, profile, startDemo } = useBloom();
  const router = useRouter();
  const [demoBusy, setDemoBusy] = useState(false);
  const page = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (ready && profile) router.replace("/today");
  }, [ready, profile, router]);

  useEffect(() => {
    const root = page.current;
    if (!root || !("IntersectionObserver" in window) || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    root.dataset.motion = "on";
    const seen = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          (entry.target as HTMLElement).dataset.shown = "";
          seen.unobserve(entry.target);
        }
      },
      { rootMargin: "0px 0px -12% 0px", threshold: 0.15 },
    );
    root.querySelectorAll("[data-reveal], [data-play]").forEach((el) => seen.observe(el));
    return () => seen.disconnect();
  }, []);

  const openDemo = async () => {
    setDemoBusy(true);
    await startDemo();
    router.push("/today");
  };

  return (
    <div className="lp" ref={page}>
      <header className="lp-nav">
        <Link href="/" className="lp-brand" aria-label="Bloom: back to sign in">Bloom</Link>
        <nav className="lp-nav-links" aria-label="Account">
          <Link href="/" className="lp-signin">Log in</Link>
          <Link href="/" className="btn btn-blue btn-sm">Get started</Link>
        </nav>
      </header>

      <main>
        <section className="lp-hero">
          <div className="lp-hero-copy">
            <h1 className="lp-title">From someday to <mark>started.</mark></h1>
            <p className="lp-lede">
              Got a project you keep meaning to start? Type it in, half-formed. Bloom breaks it into small steps you can do tonight, and every step you finish helps it grow into a flower.
            </p>
            <div className="lp-actions">
              <Link href="/" className="btn btn-blue">Get started</Link>
              <button type="button" className="btn btn-ghost" disabled={!ready || demoBusy} onClick={openDemo}>Try the demo garden</button>
            </div>
            <p className="lp-fine">The demo needs no sign-in. It starts fresh every visit.</p>
          </div>
          <figure className="lp-phone">
            <Image
              src={todayOnIphone}
              alt="Bloom on iPhone: the Today screen, with a small watercolour garden, this week’s calendar and today’s steps."
              sizes="(max-width: 860px) 260px, 300px"
              loading="eager"
              placeholder="blur"
            />
          </figure>
        </section>

        <section className="lp-how" aria-labelledby="how">
          <div className="lp-how-copy">
            <h2 id="how" className="lp-h2" data-reveal="">Plant it. Take a step. Watch it grow.</h2>
            <ol className="lp-steps">
              {STEPS.map((s, i) => (
                <li key={s.title} data-reveal="">
                  <span className="lp-step-n" aria-hidden="true">{i + 1}</span>
                  <div>
                    <h3>{s.title}</h3>
                    <p>{s.body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
          <figure className="lp-shot" data-reveal="" aria-label="Bloom suggesting small steps for a podcast project">
            <p className="lp-shot-eyebrow">Planted · Start a podcast with my best friend</p>
            <p className="lp-shot-title">What’s the smallest next step?</p>
            <div className="lp-plan">
              <p className="lp-plan-head"><AiBadge by="gemini" /> Small steps for this project</p>
              <ul>
                <li className="on"><span className="lp-tick" aria-hidden="true" /><span className="sr-only">Kept: </span>Brainstorm ten show names on a call</li>
                <li className="on"><span className="lp-tick" aria-hidden="true" /><span className="sr-only">Kept: </span>Draft an outline for episode one</li>
                <li><span className="lp-tick" aria-hidden="true" />Record a test chat on your phones</li>
              </ul>
            </div>
          </figure>
        </section>

        <section className="lp-growth-wrap" aria-labelledby="grow">
          <h2 id="grow" className="lp-h2" data-reveal="">Every step helps it grow.</h2>
          <div className="lp-growth-scene dream" data-reveal="">
            <DreamScene />
            <ul className="lp-growth">
              {GROWTH.map((g) => (
                <li key={g.label}>
                  <span className="lp-growth-art"><WaterPlant idea={g.plant.idea} steps={g.plant.steps} size={170} /></span>
                  <strong>{g.label}</strong>
                  <span>{g.line}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="lp-album-wrap" aria-labelledby="album">
          <div data-reveal="">
            <h2 id="album" className="lp-h2">Every bloom finds a new flower.</h2>
            <p className="lp-body">
              Your garden starts with {FIRST_FLOWERS.length} kinds of flower. Each idea you bring into bloom adds a new one to your album, until you’ve found all {ALL_FLOWERS.length}.
            </p>
          </div>
          <ul className="album lp-album" data-play="" aria-label="Pages from the flower album">
            {ALBUM.map((p, i) => (
              <li key={p.kind} className={`album-sheet ${p.locked ? "is-locked" : ""}`}>
                {!p.locked && <span className="album-tape" aria-hidden="true" style={{ background: TAPES[i % TAPES.length], rotate: `${(i % 3) * 3 - 4}deg` }} />}
                <span className="album-art"><FlowerArt kind={p.kind} size={104} ghost={p.locked} /></span>
                <h3 className="album-name">{nameOf(p.kind)}</h3>
                <p className="album-when">
                  {p.when}
                  {p.by && <span className="album-by">when &ldquo;{p.by}&rdquo; bloomed</span>}
                </p>
              </li>
            ))}
          </ul>
        </section>

        <section className="lp-where" aria-labelledby="where">
          <div data-reveal="">
            <h2 id="where" className="lp-h2">One garden, wherever you are.</h2>
            <p className="lp-body">Sign in with Google, and the same garden follows you everywhere.</p>
            <ul className="lp-places">
              {PLACES.map((p) => (
                <li key={p.title}>
                  <h3>{p.title}</h3>
                  <p>{p.body}</p>
                </li>
              ))}
            </ul>
          </div>
          <figure className="lp-chat" data-play="" aria-label="Asking Claude to plant an idea, which then appears in Bloom">
            <p className="lp-chat-you">Add “learn to make dumplings” to my Bloom garden, with a few small first steps.</p>
            <p className="lp-chat-typing" aria-hidden="true"><span /><span /><span /></p>
            <p className="lp-chat-ai">
              <strong>Claude</strong>
              Planted “Learn to make dumplings” with 3 small steps. First up: pick one recipe and list what to buy.
            </p>
            {/* The first step, as it now shows on Today */}
            <div className="lp-chat-landed">
              <span className="lp-check" aria-hidden="true" />
              <div>
                <strong>Pick one recipe and list what to buy</strong>
                <span>Learn to make dumplings · in Bloom, just now</span>
              </div>
            </div>
          </figure>
        </section>

        <section className="lp-band" aria-labelledby="promise">
          <h2 id="promise" className="lp-h2" data-reveal="">Gentle on purpose.</h2>
          <ul className="lp-promises">
            {PROMISES.map((p) => (
              <li key={p.title} data-reveal="">
                <h3>{p.title}</h3>
                <p>{p.body}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="lp-cta" data-reveal="" aria-labelledby="cta">
          <h2 id="cta" className="lp-h2">What’s your someday project?</h2>
          <p>Plant it in under a minute.</p>
          <div className="lp-actions">
            <Link href="/" className="btn lp-btn-pink">Get started</Link>
            <button type="button" className="btn lp-ghost-light" disabled={!ready || demoBusy} onClick={openDemo}>Explore the demo</button>
          </div>
          <p className="lp-fine">Free to use, with {FREE_MONTHLY_BREAKDOWNS} AI suggestions a month.</p>
        </section>
      </main>

      <footer className="lp-footer">
        <span>Bloom · INF2573 Group 2</span>
        <Link href="/privacy">Privacy Policy</Link>
      </footer>
    </div>
  );
}

"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Plant } from "./Plant";
import { samplePlant } from "@/lib/sample";

// Bloom's opening: one pink flower blossoms close up in the foreground, the view pulls back to a calm field
// of Bloom's own flowers receding to the horizon, then "Bloom" and "Every idea starts as a seed" appear in
// the sky and it fades into the app. About 5.5 seconds, skippable, a still frame under Reduce Motion.
//
// No flash of the page underneath: the markup is in the server HTML for "/", hidden by CSS unless
// INTRO_GATE (an inline script that runs before the first paint) marks this launch as one that plays:
// once per app launch (sessionStorage), only at the start page, never during a sign-in return.
// The overlay only covers the page; session restore and redirects carry on underneath it.

const SEEN = "bloom:v1:intro-seen";

export const INTRO_GATE = `(function(){try{var l=location,q=l.search;if(l.pathname!=="/"||/[?&](code|error)=/.test(q)||l.hash.indexOf("access_token")>-1||sessionStorage.getItem(${JSON.stringify(SEEN)}))return;sessionStorage.setItem(${JSON.stringify(SEEN)},"1");document.documentElement.setAttribute("data-intro","play")}catch(e){}})()`;

// Small deterministic random, so the field is the same every launch
function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

// A calm, cool field (cobalt and periwinkle) with blush accents and a few butter highlights,
// spread evenly rather than in blocks. The pink hero flower is the one warm focal point up front.
const PALETTE = ["periwinkle", "cobalt", "periwinkle", "blush", "cobalt", "periwinkle", "blush", "butter"] as const;

type Bloomlet = { key: string; x: number; y: number; size: number; depth: number; sway: boolean; delay: number; plant: ReturnType<typeof samplePlant> };

const FIELD: Bloomlet[] = (() => {
  const r = rng(11);
  const rows = 7;
  const out: Bloomlet[] = [];
  let colorAt = 0;
  for (let row = 0; row < rows; row++) {
    const t = row / (rows - 1); // 0 far … 1 near
    const size = 18 + Math.pow(t, 1.7) * 86;
    const y = 52 + Math.pow(t, 1.2) * 42; // horizon at 52%, leaving the sky for the titles
    const step = (size * 0.62) / 4.02; // gentle overlap
    for (let x = -6 + r() * step; x < 106; x += step * (0.85 + r() * 0.35)) {
      // keep a clearing around the hero flower in the two nearest rows
      if (t > 0.7 && Math.abs(x - 50) < 16) continue;
      colorAt = (colorAt + 1 + Math.floor(r() * 3)) % PALETTE.length;
      const bloomed = r() > 0.22;
      out.push({
        key: `r${row}-${out.length}`,
        x, y: y + (r() - 0.5) * (1.5 + t * 3), size: size * (0.9 + r() * 0.2), depth: t,
        sway: t > 0.5, delay: r() * 3,
        plant: samplePlant(`intro-${out.length}`, PALETTE[colorAt], bloomed ? "bloomed" : "growing", 5, bloomed ? 5 : 2 + Math.floor(r() * 3)),
      });
    }
  }
  return out;
})();
const BUD = samplePlant("intro-hero-bud", "blush", "growing", 5, 2);
const HERO = samplePlant("intro-hero", "blush", "bloomed", 5, 5);

export function Intro() {
  const path = usePathname();
  const [phase, setPhase] = useState<"pending" | "on" | "leaving" | "off">("pending");

  useEffect(() => {
    const html = document.documentElement;
    const finish = () => { html.removeAttribute("data-intro"); setPhase("off"); };
    if (html.getAttribute("data-intro") !== "play") {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPhase("off");
      return;
    }
    setPhase("on");
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const leave = setTimeout(() => setPhase("leaving"), reduce ? 1600 : 5400);
    const done = setTimeout(finish, reduce ? 2000 : 6100);
    return () => { clearTimeout(leave); clearTimeout(done); };
  }, []);

  if (phase === "off" || (phase === "pending" && path !== "/")) return null;
  const skip = () => { document.documentElement.removeAttribute("data-intro"); setPhase("off"); };

  return (
    <div className={`intro ${phase === "leaving" ? "leaving" : ""}`} role="dialog" aria-label="Bloom" onClick={skip}>
      <div className="intro-stage" aria-hidden="true">
        <div className="intro-sky" />
        {FIELD.map((f) => (
          <span
            key={f.key}
            className={`intro-flower ${f.sway ? "sway" : ""}`}
            style={{
              left: `${f.x}%`, top: `${f.y}%`, zIndex: Math.round(f.depth * 100),
              // Depth from opacity and the horizon haze only. A CSS filter here (blur/saturate) made WebKit draw
              // each far flower into its own layer, whose edges showed as grey seams while the field scaled.
              opacity: 0.38 + f.depth * 0.62,
              animationDelay: `${f.delay}s`,
            }}
          >
            <Plant idea={f.plant.idea} steps={f.plant.steps} size={f.size} />
          </span>
        ))}
        <div className="intro-haze" />
        <span className="intro-hero">
          <Plant idea={BUD.idea} steps={BUD.steps} size={150} className="intro-bud" />
          <Plant idea={HERO.idea} steps={HERO.steps} size={150} className="intro-bloom" />
        </span>
      </div>
      <div className="intro-words">
        <p className="intro-title">Bloom</p>
        <p className="intro-line">Every idea starts as a seed</p>
      </div>
      <button type="button" className="intro-skip" onClick={skip}>Skip</button>
    </div>
  );
}

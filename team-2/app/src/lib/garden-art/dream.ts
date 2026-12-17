// The dreamy garden (design review option H): coloured pencil laid in soft horizontal strokes. A pastel sky with a
// crescent moon and a small glowing sun, a low blue-violet horizon, and a pale plain the flowers grow on.
// Everything is generated once from a fixed seed, so server and browser draw exactly the same picture.

export const DREAM_SKY_VIEWBOX = "0 0 1000 240"; // the horizon runs along the bottom edge
export const DREAM_PLAIN_VIEWBOX = "0 0 1000 600"; // stretched to fit whatever is below the horizon

export const DREAM_FILTERS = `
  <filter id="bf-pencilH" x="-20%" y="-60%" width="140%" height="220%" color-interpolation-filters="sRGB">
    <feTurbulence type="fractalNoise" baseFrequency="0.02" numOctaves="2" seed="4" result="w"/>
    <feDisplacementMap in="SourceGraphic" in2="w" scale="5" xChannelSelector="R" yChannelSelector="G" result="shape"/>
    <feGaussianBlur in="shape" stdDeviation="14 3.5" result="soft"/>
    <feTurbulence type="fractalNoise" baseFrequency="0.35 1.5" numOctaves="2" seed="17" result="t"/>
    <feColorMatrix in="t" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 2.2 -0.35" result="tooth"/>
    <feComposite in="soft" in2="tooth" operator="in"/>
  </filter>
  <filter id="bf-glow" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="6"/></filter>`;

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const f = (n: number) => n.toFixed(1);
const streak = (x: number, y: number, len: number, h: number, color: string, a: number) =>
  `<rect x="${f(x)}" y="${f(y)}" width="${f(len)}" height="${f(h)}" rx="${f(h / 2)}" fill="${color}" fill-opacity="${a.toFixed(2)}" filter="url(#bf-pencilH)"/>`;

function sky(): string {
  const r = rng(11);
  const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)];
  let s = `<rect width="1000" height="240" fill="#f5f2f1"/>`;
  [["#e4e2ee", 0, 110], ["#ece4ea", 80, 90], ["#f6e7e1", 150, 60]].forEach(([c, y, h]) => { s += streak(-40, y as number, 1080, h as number, c as string, 0.9); });
  // soft clouds, then a band of periwinkle cloud above the horizon
  for (let i = 0; i < 7; i++) s += streak(100 + r() * 700, 120 + r() * 40, 120 + r() * 160, 12 + r() * 8, pick(["#fffaf2", "#f9e4df"]), 0.8);
  for (let i = 0; i < 8; i++) s += streak(-120 + r() * 900, 168 + r() * 30, 260 + r() * 360, 16 + r() * 12, pick(["#b4bfe8", "#c2cbee", "#aab6e4"]), 0.45 + r() * 0.2);
  for (let i = 0; i < 4; i++) s += streak(150 + r() * 600, 188 + r() * 14, 100 + r() * 120, 10, "#f8dccf", 0.6);
  // low blue-violet hills and a thin band of teal fields along the horizon
  s += `<path d="M-20 214 C120 200 230 210 360 204 C500 196 620 212 760 202 C860 196 940 206 1020 204 L1020 236 L-20 236 Z" fill="#a3acd8" fill-opacity="0.75" filter="url(#bf-pencilH)"/>`;
  for (let i = 0; i < 6; i++) s += streak(-150 + r() * 900, 224 + r() * 10, 300 + r() * 400, 8 + r() * 5, pick(["#9cc2b0", "#b3d0c0", "#c3b8dc"]), 0.6);
  return s;
}

function plain(): string {
  const r = rng(23);
  const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)];
  let s = `<rect width="1000" height="600" fill="#f5f2f1"/>`;
  // long horizontal strokes of pale pastel that melt into each other, wider towards the front
  for (let i = 0; i < 46; i++) {
    const y = r() * 600, near = y / 600;
    s += streak(-200 + r() * 1000, y, 450 + r() * 600, 18 + near * 34 + r() * 10, pick(["#f4d6de", "#d6ece0", "#ddd8f1", "#f7efdf", "#f6dfcf", "#cfe6ea"]), 0.4 + r() * 0.3);
  }
  return s;
}

// A crescent moon and a small glowing sun, each drawn on its own so it keeps its shape however wide the sky is,
// and can move across it with the time of day (skyLights below)
const MOON = `M 80 24 A 26 26 0 1 0 98 72 A 21 21 0 1 1 80 24 Z`;
export const DREAM_SUN_VIEWBOX = "202 10 60 60"; // centred on the sun, with room for its glow
export const DREAM_SUN = `<circle cx="232" cy="40" r="14" fill="#fff1cf" filter="url(#bf-glow)"/><circle cx="232" cy="40" r="7" fill="#ffe6ad"/>`;
export const DREAM_MOON_VIEWBOX = "38.5 9.75 80 80"; // centred on the crescent, with room for its glow
export const DREAM_MOON = `<path d="${MOON}" fill="#fffaf0" filter="url(#bf-glow)" opacity="0.9"/><path d="${MOON}" fill="#fff6e4"/>`;

// Where the sun and moon are at a time of day, as fractions of the sky: x across from the left, y down from the top
// to the horizon. The sun is up from 5:30 am to 6:30 pm and the moon from 5:30 pm to 6:30 am, so around dusk and
// dawn both are in the sky and it's never empty. Each rises low on the left, is highest at noon or midnight and sets
// low on the right, just above the hills, fading in and out over the half hour nearest the horizon. Uses the
// device's own clock. The same as skyLights() in the iPhone app's BloomCore/Flowers.swift.
export type SkyLight = { x: number; y: number; opacity: number };
const UP_HOURS = 13; // each is up for thirteen hours, overlapping the other by an hour at each end
export function skyLights(at: Date): { sun: SkyLight | null; moon: SkyLight | null } {
  const hour = at.getHours() + at.getMinutes() / 60;
  const arc = (t: number): SkyLight | null => {
    if (t <= 0 || t >= 1) return null;
    const r = (n: number) => Math.round(n * 1000) / 1000;
    const fade = Math.min(t, 1 - t) * UP_HOURS * 2; // 1 once it's half an hour above the horizon
    return { x: r(0.1 + 0.8 * t), y: r(0.72 - 0.42 * Math.sin(Math.PI * t)), opacity: r(Math.min(1, fade)) };
  };
  return { sun: arc((hour - 5.5) / UP_HOURS), moon: arc((((hour - 17.5) % 24) + 24) % 24 / UP_HOURS) };
}

export const DREAM_SKY = sky();
export const DREAM_PLAIN = plain();

// Bloom's flowers, drawn in code: 12 species, each with a seed, first bud, growing and bloom stage.
// Moved here from the design review (docs/design-review/ink-garden-v3/flowers.js), which keeps its own copy for
// the preview pages. Filter ids are prefixed "bf-" so they can't collide with anything else on a page; the
// filters themselves are added once per page by <PlantFilters />.
// Bloom ink garden · v3 design preview
//
// Every plant is drawn in code, so the garden can hold many species, each with a seed, sprout, bud and bloom,
// and no two plants of a species are quite the same (the idea's id seeds small differences).
// The look borrows hand techniques rather than a digital gradient:
//   - ink lines that swell and taper like a brush, in Bloom's indigo ink instead of black;
//   - lotus-stalk ink dots;
//   - watercolour washes with uneven density, a darker rim where pigment pools, and granulation;
//   - "salt" speckle in the darker leaf washes;
//   - coloured-pencil grain for the ground;
//   - lots of empty paper around each plant.
// The page background is not touched: plants are transparent and sit on Bloom's own paper colour.

export const INK = "#1e2a5a"; // Bloom's ink

const C = {
  ink: INK,
  inkSoft: "#4a5280",
  slate: "#5d7092",
  blueGrey: "#8fa3bd",
  celadon: "#a7bfae",
  moss: "#8aa67c",
  sage: "#b4cba5",
  yellowGreen: "#c6d08c",
  stalk: "#9fb293",
  blush: "#ec9ab3",
  blushPale: "#f5c9d6",
  rose: "#d9718f",
  coral: "#e88a78",
  peri: "#8e9deb",
  periPale: "#c4cbf3",
  cobalt: "#3f5fcf",
  plum: "#8a72c4",
  lilac: "#c2b3ea",
  butter: "#efc25c",
  ochre: "#c98b45",
  umber: "#8a6a4a",
  white: "#fbf8f2",
};

// Bloom's five petal colours (idea.color), as watercolour pigments: [main, pale]
export const PIGMENTS = {
  cobalt: [C.cobalt, C.periPale],
  blush: [C.blush, C.blushPale],
  periwinkle: [C.peri, C.periPale],
  plum: [C.plum, C.lilac],
  butter: [C.butter, "#f7e2a6"],
};

// ---------- randomness and geometry ----------

export function hashString(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const n2 = (n) => Math.round(n * 100) / 100;
const pt = (p) => `${n2(p[0])} ${n2(p[1])}`;
const between = (r, a, b) => a + (b - a) * r();
const rad = (d) => (d * Math.PI) / 180;

function cubic(p0, p1, p2, p3, n = 24) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1), u = 1 - t;
    out.push([
      u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
      u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
    ]);
  }
  return out;
}

function tangentAt(pts, i) {
  const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l = Math.hypot(dx, dy) || 1;
  return [dx / l, dy / l];
}

// A brush stroke: a filled outline that swells and tapers, with a slightly uneven edge
function brushPath(pts, width, r, { start = 0.22, end = 0.7, jitter = 0.3, min = 0.12, endPow = 0.8 } = {}) {
  const L = [], R = [];
  pts.forEach((p, i) => {
    const t = i / (pts.length - 1);
    const [tx, ty] = tangentAt(pts, i);
    const prof = t < start ? Math.pow(t / start, 0.55) : t > end ? Math.pow((1 - t) / (1 - end), endPow) : 1;
    const half = Math.max(min, width * prof * (1 + jitter * (r() - 0.5))) / 2;
    L.push([p[0] - ty * half, p[1] + tx * half]);
    R.push([p[0] + ty * half, p[1] - tx * half]);
  });
  return `M${L.map(pt).join(" L")} L${R.reverse().map(pt).join(" L")} Z`;
}

const pointsAlong = (pts, t) => pts[Math.min(pts.length - 1, Math.round(t * (pts.length - 1)))];

// ---------- drawing context ----------

class Canvas {
  constructor(seed) {
    this.r = rng(seed);
    this.layers = { ground: [], back: [], leaves: [], stems: [], petals: [], ink: [], top: [], head: [] };
    this.washId = `wash${Math.floor(this.r() * 4)}`;
    this.headBuf = null;
  }
  push(layer, s) {
    if (this.headBuf && (layer === "petals" || layer === "ink" || layer === "top")) this.headBuf[layer].push(s);
    else this.layers[layer].push(s);
  }
  // Everything drawn for the flower head between these two calls is scaled k about (x, y)
  beginHead(x, y, k) { this.headBuf = { x, y, k, petals: [], ink: [], top: [] }; }
  endHead() {
    const h = this.headBuf;
    this.headBuf = null;
    if (!h) return;
    this.layers.head.push(`<g transform="translate(${n2(h.x)} ${n2(h.y)}) scale(${n2(h.k)}) translate(${n2(-h.x)} ${n2(-h.y)})">${h.petals.join("")}${h.ink.join("")}${h.top.join("")}</g>`);
  }
  // Watercolour wash. Use fill-opacity so the filter sees the transparency.
  wash(layer, d, color, alpha = 0.7, filter = this.washId, extra = "") {
    this.push(layer, `<path d="${d}" fill="${color}" fill-opacity="${n2(alpha)}" filter="url(#bf-${filter})"${extra}/>`);
  }
  ink(layer, d, alpha = 0.9, color = C.ink) {
    this.push(layer, `<path d="${d}" fill="${color}" fill-opacity="${n2(alpha)}" filter="url(#bf-ink)"/>`);
  }
  stroke(layer, pts, width, alpha = 0.9, opts = {}, color = C.ink) {
    this.ink(layer, brushPath(pts, width, this.r, opts), alpha, color);
  }
  dot(layer, x, y, rx, ry, ang, color = C.ink, alpha = 0.85) {
    this.push(layer, `<ellipse cx="${n2(x)}" cy="${n2(y)}" rx="${n2(rx)}" ry="${n2(ry)}" transform="rotate(${n2(ang)} ${n2(x)} ${n2(y)})" fill="${color}" fill-opacity="${n2(alpha)}"/>`);
  }
  toString() {
    const L = this.layers;
    if (this.headBuf) this.endHead();
    return [...L.ground, ...L.back, ...L.leaves, ...L.stems, ...L.petals, ...L.ink, ...L.top, ...L.head].join("");
  }
}

// ---------- shared parts ----------

const GROUND = 150;

function ground(c) {
  const r = c.r;
  // A few loose coloured-pencil hatches along the ground, not a solid shadow
  const strokes = 5 + Math.floor(r() * 4);
  for (let i = 0; i < strokes; i++) {
    const x = 60 + between(r, -22, 16), len = between(r, 5, 11), y = GROUND + between(r, -0.5, 2.5);
    const a = rad(between(r, -16, 6)), dx = Math.cos(a) * len, dy = Math.sin(a) * len;
    const col = i % 3 === 2 ? C.peri : C.yellowGreen;
    c.push("ground", `<path d="M${n2(x)} ${n2(y)} q${n2(dx / 2)} ${n2(dy / 2 + between(r, -0.8, 0.8))} ${n2(dx)} ${n2(dy)}" stroke="${col}" stroke-width="${n2(between(r, 1, 1.8))}" stroke-linecap="round" fill="none" stroke-opacity="0.7" filter="url(#bf-pencil)"/>`);
  }
  // A few quick grass ticks, never symmetrical
  const ticks = 2 + Math.floor(r() * 3);
  for (let i = 0; i < ticks; i++) {
    const x = 60 + between(r, -18, 18), h = between(r, 3, 6.5), lean = between(r, -4, 4);
    c.stroke("ground", cubic([x, GROUND + 1], [x, GROUND - h * 0.4], [x + lean * 0.5, GROUND - h * 0.8], [x + lean, GROUND - h], 8), 0.8, 0.5, { start: 0.1, end: 0.3 }, C.moss);
  }
}

// A small pond for water plants: an oval of pale water, a lighter glint, a few ripples, a floating pad and a
// couple of grass tufts at the edge. Drawn instead of the usual ground.
function pondGround(c) {
  const r = c.r, cx = 60 + between(r, -2, 2), cy = GROUND + 0.5;
  c.push("ground", `<ellipse cx="${n2(cx)}" cy="${n2(cy)}" rx="31" ry="6.8" fill="#bccaee" fill-opacity="0.75" filter="url(#bf-${c.washId})"/>`);
  c.push("ground", `<ellipse cx="${n2(cx - 4)}" cy="${n2(cy - 1.6)}" rx="20" ry="3.2" fill="#e2e8f8" fill-opacity="0.75" filter="url(#bf-${c.washId})"/>`);
  for (let i = 0; i < 3; i++) {
    const x = cx - 18 + i * 14 + between(r, -3, 3), y = cy + between(r, -2.5, 3), w = between(r, 5, 9);
    c.push("ground", `<path d="M${n2(x - w)} ${n2(y)} q${n2(w)} ${n2(-1.2)} ${n2(w * 2)} 0" stroke="#7f8fd6" stroke-opacity="0.45" stroke-width="0.5" fill="none" stroke-linecap="round"/>`);
  }
  const px = cx + between(r, 11, 17), py = cy + between(r, 0.5, 2);
  c.push("ground", `<path d="M${n2(px)} ${n2(py)} L${n2(px + 7.5)} ${n2(py - 1)} A7.5 2.4 0 1 0 ${n2(px + 7.2)} ${n2(py + 0.8)} Z" fill="#a7bfae" fill-opacity="0.85" filter="url(#bf-${c.washId})"/>`);
  for (const side of [-1, 1]) {
    const x = cx + side * between(r, 27, 31), h = between(r, 4, 7);
    c.stroke("ground", cubic([x, cy + 1], [x, cy - h * 0.4], [x + side * 1.5, cy - h * 0.8], [x + side * 2.5, cy - h], 8), 0.8, 0.55, { start: 0.1, end: 0.3 }, C.moss);
  }
}

function seed(c) {
  const r = c.r, x = 60 + between(r, -3, 3);
  c.wash("petals", `M${x - 4} ${GROUND - 1} C${x - 4} ${GROUND - 5} ${x + 4} ${GROUND - 5.5} ${x + 4.5} ${GROUND - 1.5} C${x + 4} ${GROUND + 1} ${x - 3.5} ${GROUND + 1} ${x - 4} ${GROUND - 1} Z`, C.umber, 0.75);
  c.stroke("ink", cubic([x + 1, GROUND - 4], [x + 1.5, GROUND - 7], [x + 4, GROUND - 9.5], [x + 6.5, GROUND - 9], 10), 0.9, 0.85, { start: 0.2, end: 0.5 }, C.moss);
}

// A stem from the ground to the head, as a gentle S curve. Returns its points.
function stemPts(c, top, bend = 0) {
  const r = c.r;
  const b = bend || between(r, -6, 6);
  return cubic([60, GROUND], [60 - b * 0.6, GROUND - (GROUND - top[1]) * 0.35], [top[0] + b * 0.4, top[1] + (GROUND - top[1]) * 0.35], top, 28);
}

function plainStem(c, pts, width = 1.3) {
  const r = c.r;
  c.stroke("stems", pts, width * 1.9, 0.55, { start: 0.02, end: 0.94, jitter: 0.2, min: width }, C.stalk);
  // the ink only runs along parts of the stem, as if the brush lifted
  let i = Math.floor(r() * 3);
  while (i < pts.length - 3) {
    const len = 6 + Math.floor(r() * 10);
    const seg = pts.slice(i, Math.min(pts.length, i + len));
    if (seg.length > 2) c.stroke("stems", seg.map(([x, y]) => [x + 0.35, y]), width * 0.6, between(r, 0.45, 0.7), { start: 0.25, end: 0.75, jitter: 0.3 });
    i += len + 2 + Math.floor(r() * 4);
  }
}

// Lotus stalk: a pale wash with ink dots along both edges
function dottedStalk(c, pts, width = 2.6) {
  const r = c.r;
  c.stroke("stems", pts, width, 0.42, { start: 0.02, end: 0.97, jitter: 0.15, min: width * 0.7 }, C.stalk);
  c.stroke("stems", pts.map(([x, y]) => [x + width * 0.35, y]), width * 0.3, 0.35, { start: 0.1, end: 0.9 }, C.moss);
  for (let i = 2; i < pts.length - 2; i++) {
    if (r() < 0.3) continue;
    const [x, y] = pts[i], [tx, ty] = tangentAt(pts, i);
    const side = r() < 0.5 ? -1 : 1;
    const off = width * 0.5 + between(r, -0.2, 0.4);
    const ang = (Math.atan2(ty, tx) * 180) / Math.PI;
    c.dot("ink", x - ty * off * side, y + tx * off * side, between(r, 0.35, 0.75), between(r, 0.25, 0.45), ang, C.ink, between(r, 0.6, 0.95));
  }
}

// A leaf as a wash with a broken ink midrib. ang 0 = pointing right.
function leaf(c, x, y, ang, len, wid, color = C.sage, { vein = true, alpha = 0.7, curl = 0 } = {}) {
  const r = c.r, a = rad(ang), ca = Math.cos(a), sa = Math.sin(a);
  const P = (u, v) => [x + u * ca - v * sa, y + u * sa + v * ca];
  const k = (r() - 0.5) * 0.3;
  const d = `M${pt(P(0, 0))} C${pt(P(len * 0.25, -wid * (1 + k)))} ${pt(P(len * 0.7, -wid * (0.9 - k)))} ${pt(P(len, curl))} C${pt(P(len * 0.65, wid * (0.8 + k)))} ${pt(P(len * 0.2, wid * 0.9))} ${pt(P(0, 0))} Z`;
  c.wash("leaves", d, color, alpha);
  if (vein) c.stroke("ink", cubic(P(len * 0.08, 0), P(len * 0.35, -wid * 0.12), P(len * 0.6, -wid * 0.05), P(len * 0.82, curl * 0.7), 12), 0.7, 0.55, { start: 0.15, end: 0.55 }, C.inkSoft);
}

// A petal pointing along ang (deg, 0 = up), base at (x, y)
function petalPath(x, y, ang, len, wid, r, { asym = 0.2, tip = 0.18, base = 0.5, notch = 0 } = {}) {
  const a = (r() - 0.5) * asym;
  const lw = wid * (1 + a), rw = wid * (1 - a);
  let d = `M0 0 C${n2(-lw * base)} ${n2(-len * 0.12)} ${n2(-lw)} ${n2(-len * 0.55)} ${n2(-wid * tip)} ${n2(-len * 0.96)}`;
  if (notch) {
    d += ` L${n2(-wid * tip * 0.4)} ${n2(-len * (0.96 - notch))} L0 ${n2(-len * 1.0)} L${n2(wid * tip * 0.4)} ${n2(-len * (0.96 - notch))} L${n2(wid * tip)} ${n2(-len * 0.96)}`;
  } else {
    d += ` Q0 ${n2(-len * 1.04)} ${n2(wid * tip)} ${n2(-len * 0.95)}`;
  }
  d += ` C${n2(rw)} ${n2(-len * 0.55)} ${n2(rw * base)} ${n2(-len * 0.12)} 0 0 Z`;
  return { d, transform: `translate(${n2(x)} ${n2(y)}) rotate(${n2(ang)})` };
}

function petal(c, layer, x, y, ang, len, wid, color, alpha, opts) {
  const { d, transform } = petalPath(x, y, ang, len, wid, c.r, opts);
  c.wash(layer, d, color, alpha, c.washId, ` transform="${transform}"`);
}

// Ink along part of a petal's edge, near the tip: the brush only touches where the light turns
function petalTipInk(c, x, y, ang, len, wid, side = 1, alpha = 0.8, w = 0.8) {
  const a = rad(ang), ca = Math.cos(a), sa = Math.sin(a);
  const P = (u, v) => [x + u * ca - v * sa, y + u * sa + v * ca];
  const s = side;
  const pts = cubic(P(s * wid * 0.55, -len * 0.74), P(s * wid * 0.38, -len * 0.86), P(s * wid * 0.15, -len * 0.97), P(0, -len), 12);
  c.stroke("ink", pts, w, alpha, { start: 0.35, end: 0.8 });
}

// ---------- species ----------
// Each draws sprout, bud or bloom on the canvas. seed() handles the seed stage for all.

function genericSprout(c, color = C.sage) {
  const r = c.r, top = [60 + between(r, -3, 3), GROUND - between(r, 16, 22)];
  const pts = stemPts(c, top, between(r, -2, 2));
  plainStem(c, pts, 1);
  leaf(c, top[0], top[1] + 2, between(r, -170, -150), between(r, 9, 12), 3.4, color, { vein: false });
  leaf(c, top[0], top[1] + 1, between(r, -30, -10), between(r, 10, 13), 3.6, color, { vein: false });
}

const lotus = {
  id: "lotus", name: "Lotus", zh: "荷", water: true,
  draw(c, stage, pig) {
    const r = c.r;
    const pink = pig ? pig[0] : C.blush, pale = pig ? pig[1] : C.blushPale;
    // A leaf on its own stalk, tipped like a parasol, in blue-grey with salt speckle
    const lf = stage === "sprout" ? null : [60 + between(r, -19, -13), between(r, 114, 120)];
    if (stage === "sprout") {
      // A rolled young leaf just breaking through, and one small floating leaf
      const tip = [60 + between(r, -2, 2), GROUND - 24];
      dottedStalk(c, stemPts(c, tip, 2), 1.8);
      c.wash("leaves", `M${tip[0] - 2.2} ${tip[1] + 10} C${tip[0] - 3} ${tip[1] + 2} ${tip[0] - 1} ${tip[1] - 3} ${tip[0] + 0.5} ${tip[1] - 6} C${tip[0] + 2} ${tip[1] - 1} ${tip[0] + 2.5} ${tip[1] + 5} ${tip[0] + 2} ${tip[1] + 10} Z`, C.celadon, 0.85);
      return;
    }
    if (lf) {
      dottedStalk(c, cubic([60, GROUND], [58, GROUND - 20], lf, [lf[0] + 2, lf[1] + 4], 20), 2.2);
      const rx = between(r, 24, 28), ry = rx * between(r, 0.4, 0.5), tilt = between(r, -16, -6);
      const t = rad(tilt), ct = Math.cos(t), st = Math.sin(t);
      const P = ([u, v]) => [lf[0] + u * ct - v * st, lf[1] + u * st + v * ct];
      const rim = (a) => {
        const wob = 1 + 0.09 * Math.sin(a * 5 + 1.3) + (r() - 0.5) * 0.08;
        return [rx * Math.cos(a) * wob, ry * Math.sin(a) * wob];
      };
      // The leaf is swept in as overlapping wedges from the centre, each a slightly different tone
      const wedges = 9;
      const tones = ["#9fb7c0", "#8ea8b5", "#a9c1b4", "#b7c9c9"];
      for (let i = 0; i < wedges; i++) {
        const a0 = (i / wedges) * Math.PI * 2 - 0.12, a1 = ((i + 1) / wedges) * Math.PI * 2 + 0.12;
        const mid = (a0 + a1) / 2;
        const d = `M${pt(P([0, 0]))} L${pt(P(rim(a0)))} Q${pt(P(rim(mid).map((v) => v * 1.04)))} ${pt(P(rim(a1)))} Z`;
        c.wash("back", d, tones[i % tones.length], between(r, 0.32, 0.5), i % 3 === 0 ? "salt" : c.washId);
      }
      // a darker turned-up edge on one side, and the paler centre where the stalk meets the leaf
      const edge = [];
      for (let i = 0; i <= 8; i++) edge.push(P(rim(Math.PI * (0.95 + i * 0.06))).map((v) => v));
      c.stroke("back", edge, 2.2, 0.35, { start: 0.1, end: 0.8 }, C.slate);
      c.push("back", `<circle cx="${n2(lf[0])}" cy="${n2(lf[1])}" r="2.2" fill="${C.white}" fill-opacity="0.55" filter="url(#bf-${c.washId})"/>`);
      // veins radiating from the centre, a few quick strokes, never all of them
      for (let i = 0; i < 7; i++) {
        if (r() < 0.25) continue;
        const a = (i / 7) * Math.PI * 2 + r() * 0.4;
        const e = rim(a).map((v) => v * 0.82);
        c.stroke("ink", cubic(P([0, 0]), P(e.map((v) => v * 0.3)), P(e.map((v) => v * 0.65)), P(e), 10), 0.45, 0.4, { start: 0.15, end: 0.55 }, C.inkSoft);
      }
    }
    const head = [60 + between(r, 4, 10), stage === "bud" ? 96 : 80];
    dottedStalk(c, stemPts(c, [head[0], head[1] + 8], between(r, -5, 5)), 2.4);
    if (stage === "bud") {
      // A closed bud, pointed, with the ink touching only one side and the tip
      const [x, y] = head;
      c.beginHead(x, y, 1.2);
      const d = `M${x} ${y + 9} C${x - 8} ${y + 4} ${x - 6} ${y - 9} ${x + 0.5} ${y - 16} C${x + 6} ${y - 9} ${x + 8} ${y + 4} ${x} ${y + 9} Z`;
      c.wash("petals", d, pale, 0.75);
      c.wash("petals", `M${x - 1.5} ${y - 6} C${x - 1} ${y - 10} ${x} ${y - 13} ${x + 0.5} ${y - 16} C${x + 3} ${y - 11} ${x + 3} ${y - 7} ${x + 2} ${y - 4} Z`, pink, 0.7);
      c.stroke("ink", cubic([x - 6.5, y + 2], [x - 6, y - 6], [x - 3, y - 11], [x + 0.5, y - 16], 14), 0.8, 0.85, { start: 0.25, end: 0.7 });
      c.stroke("ink", cubic([x + 0.5, y - 16], [x + 1.5, y - 15], [x + 2.5, y - 13], [x + 3, y - 12], 6), 1.3, 0.9, { start: 0.1, end: 0.4 });
      return;
    }
    // In bloom: a cup of petals seen from the side, pale with deeper tips, ink only at the tips
    const [x, y] = head;
    c.beginHead(x, y + 6, 1.3);
    const petals = [
      [-58, 21, 8], [58, 21, 8], [-28, 24, 9], [28, 24, 9], [0, 25, 9.5], [-12, 20, 8], [14, 19, 8],
    ];
    petals.forEach(([ang, len, wid], i) => {
      const a = ang + between(r, -6, 6), l = len * between(r, 0.92, 1.08);
      const back = i < 2;
      petal(c, "petals", x, y + 6, a, l, wid, pale, back ? 0.55 : 0.68, { asym: 0.3, tip: 0.12 });
      petal(c, "petals", x, y + 6, a + between(r, -2, 2), l * 0.42, wid * 0.55, pink, 0.55, { asym: 0.3, tip: 0.2 });
      // translate the deeper glaze to the tip
      const { d, transform } = petalPath(x, y + 6, a, l, wid, rng(i + 7), { asym: 0.3, tip: 0.12 });
      c.push("ink", `<path d="${d}" transform="${transform}" fill="none" stroke="${C.ink}" stroke-width="0.3" stroke-opacity="0.38" stroke-dasharray="${n2(between(r, 6, 14))} ${n2(between(r, 2, 5))}" filter="url(#bf-ink)"/>`);
      if (i >= 2 && r() < 0.7) petalTipInk(c, x, y + 6, a, l, wid, r() < 0.5 ? -1 : 1, 0.85, 0.45);
    });
    // seed head peeking out, and a few stamens
    c.wash("petals", `M${x - 4} ${y + 2} C${x - 3} ${y - 2} ${x + 3} ${y - 2} ${x + 4} ${y + 2} Z`, C.butter, 0.85);
    for (let i = 0; i < 6; i++) c.dot("top", x - 4 + i * 1.6 + between(r, -0.3, 0.3), y + between(r, -1.5, 0.5), 0.5, 0.35, 0, C.ochre, 0.9);
  },
};

const plum = {
  id: "plum", name: "Plum blossom", zh: "梅",
  draw(c, stage, pig) {
    const r = c.r;
    const color = pig ? pig[0] : C.blush, pale = pig ? pig[1] : C.blushPale;
    if (stage === "sprout") {
      // A woody stub with one twig and two dot buds
      const top = [60 + between(r, -2, 4), GROUND - 22];
      c.stroke("stems", cubic([60, GROUND], [59, GROUND - 8], [top[0] - 2, top[1] + 6], top, 16), 3.2, 0.85, { start: 0.02, end: 0.6, jitter: 0.6 }, C.umber);
      c.stroke("ink", cubic([60, GROUND], [59, GROUND - 8], [top[0] - 2, top[1] + 6], top, 16), 1.6, 0.8, { start: 0.05, end: 0.6, jitter: 0.8 });
      c.dot("top", top[0] + 0.5, top[1] - 1, 1.4, 1.2, 0, color, 0.9);
      c.dot("top", top[0] - 3, top[1] + 5, 1.1, 1, 0, color, 0.85);
      return;
    }
    // A trunk that kinks, in dry brush, and two side branches
    const kink = between(r, -8, 8);
    const trunk = [[60, GROUND], [57 + kink * 0.3, 122], [63 + kink, 98], [58 + kink * 0.6, stage === "bud" ? 84 : 74]];
    let pts = [];
    for (let i = 0; i < trunk.length - 1; i++) pts = pts.concat(cubic(trunk[i], [trunk[i][0] + between(r, -3, 3), (trunk[i][1] + trunk[i + 1][1]) / 2], [trunk[i + 1][0] + between(r, -2, 2), trunk[i + 1][1] + 4], trunk[i + 1], 10).slice(i ? 1 : 0));
    c.stroke("stems", pts, 3.6, 0.3, { start: 0.0, end: 0.8, jitter: 0.7 }, C.umber);
    // dry brush: the ink skips in places
    let k = 0;
    while (k < pts.length - 3) {
      const len = 5 + Math.floor(r() * 9);
      c.stroke("stems", pts.slice(k, Math.min(pts.length, k + len)).map(([px, py]) => [px - 0.6, py]), between(r, 1.6, 2.6), between(r, 0.55, 0.8), { start: 0.15, end: 0.8, jitter: 0.9 });
      k += len + 1 + Math.floor(r() * 3);
    }
    const branches = [
      [pointsAlong(pts, 0.55), [-1, -0.9], between(r, 20, 26)],
      [pointsAlong(pts, 0.72), [1, -0.7], between(r, 18, 24)],
    ];
    const tips = [pts[pts.length - 1]];
    branches.forEach(([o, [dx, dy], len]) => {
      const end = [o[0] + dx * len, o[1] + dy * len * 0.8];
      const b = cubic(o, [o[0] + dx * len * 0.3, o[1] - 4], [end[0] - dx * 5, end[1] + 3], end, 12);
      c.stroke("ink", b, 1.4, 0.7, { start: 0.0, end: 0.6, jitter: 0.8 });
      tips.push(end);
      // a short twig
      const m = pointsAlong(b, 0.6);
      const tw = [m[0] + dx * 6, m[1] - 7];
      c.stroke("ink", cubic(m, [m[0] + dx * 2, m[1] - 3], [tw[0] - dx, tw[1] + 2], tw, 8), 0.9, 0.8, { start: 0, end: 0.5 });
      tips.push(tw);
    });
    // Blossoms: five round petals, pale wash with an ink outline that breaks; stamens as fine lines and dots
    const flower = (x, y, s) => {
      const rot = between(r, 0, 72);
      for (let i = 0; i < 5; i++) {
        const a = rad(rot + i * 72);
        const cx = x + Math.cos(a) * 2.6 * s, cy = y + Math.sin(a) * 2.6 * s;
        c.push("petals", `<circle cx="${n2(cx)}" cy="${n2(cy)}" r="${n2(2.4 * s)}" fill="${pale}" fill-opacity="0.85" filter="url(#bf-${c.washId})"/>`);
        c.push("petals", `<circle cx="${n2(cx + 0.4)}" cy="${n2(cy + 0.4)}" r="${n2(1.4 * s)}" fill="${color}" fill-opacity="0.45" filter="url(#bf-${c.washId})"/>`);
        if (r() < 0.6) c.push("petals", `<circle cx="${n2(cx)}" cy="${n2(cy)}" r="${n2(2.4 * s)}" fill="none" stroke="${C.ink}" stroke-opacity="0.4" stroke-width="0.3" stroke-dasharray="${n2(between(r, 3, 7))} ${n2(between(r, 3, 6))}" filter="url(#bf-ink)"/>`);
      }
      for (let i = 0; i < 5; i++) {
        const a = rad(between(r, 0, 360)), l = between(r, 1.6, 2.8) * s;
        c.push("top", `<line x1="${n2(x)}" y1="${n2(y)}" x2="${n2(x + Math.cos(a) * l)}" y2="${n2(y + Math.sin(a) * l)}" stroke="${C.ink}" stroke-width="0.2" stroke-opacity="0.5"/>`);
        c.dot("top", x + Math.cos(a) * l, y + Math.sin(a) * l, 0.35, 0.35, 0, C.ink, 0.7);
      }
      c.dot("top", x, y, 0.8, 0.8, 0, C.butter, 0.9);
    };
    tips.forEach((t, i) => {
      if (stage === "bud" || (i % 2 === 1 && r() < 0.5)) {
        c.dot("top", t[0], t[1], 1.6, 1.4, 0, color, 0.85);
        c.dot("top", t[0] - 0.4, t[1] + 0.6, 0.6, 0.5, 0, C.ink, 0.7);
      } else flower(t[0], t[1], between(r, 1.3, 1.6));
    });
    if (stage === "bloom") {
      const m = pointsAlong(pts, 0.85);
      flower(m[0] + 5, m[1] + 2, 1.15);
      c.dot("top", m[0] - 4, m[1] + 8, 1.4, 1.2, 0, color, 0.85);
    }
  },
};

const orchid = {
  id: "orchid", name: "Orchid", zh: "兰",
  draw(c, stage, pig) {
    const r = c.r;
    const color = pig ? pig[0] : C.blushPale, pale = pig ? pig[1] : C.white;
    const n = stage === "sprout" ? 3 : 5;
    // Long arching leaves in single brush strokes, crossing once ("phoenix eye")
    for (let i = 0; i < n; i++) {
      const side = i % 2 ? 1 : -1;
      const len = stage === "sprout" ? between(r, 18, 26) : between(r, 45, 70);
      const lean = side * between(r, 0.28, 0.62);
      const x0 = 60 + between(r, -3, 3);
      const end = [x0 + lean * len, GROUND - len * between(r, 0.5, 0.85)];
      const ctrl1 = [x0 + lean * len * 0.1, GROUND - len * 0.55];
      const ctrl2 = [x0 + lean * len * 0.55, GROUND - len * between(r, 0.85, 1.05)];
      const pts = cubic([x0, GROUND], ctrl1, ctrl2, end, 30);
      c.stroke("leaves", pts, between(r, 1.7, 2.5), i % 3 === 0 ? 0.62 : 0.72, { start: 0.04, end: between(r, 0.4, 0.65), jitter: 0.5, endPow: 1.2 }, i % 3 === 0 ? C.ink : i % 3 === 1 ? "#4f6e5c" : C.moss);
    }
    if (stage === "sprout") return;
    // A flower stalk with small flowers
    const top = [60 + between(r, 6, 12), stage === "bud" ? 90 : 76];
    const stalk = cubic([60, GROUND], [61, 120], [top[0] - 4, top[1] + 14], top, 20);
    c.stroke("stems", stalk, 0.9, 0.7, { start: 0.05, end: 0.85 }, C.moss);
    const spots = [0.62, 0.8, 1];
    spots.forEach((t, i) => {
      const [x, y] = pointsAlong(stalk, t);
      if (stage === "bud" || i === 0) {
        c.wash("petals", `M${x} ${y} c-2 -1 -2 -5 1 -7 c2 2 2 5 -1 7 Z`, color, 0.8);
        c.stroke("ink", cubic([x, y], [x - 1.5, y - 2], [x - 0.5, y - 5], [x + 1, y - 7], 8), 0.5, 0.8, { start: 0.2, end: 0.5 });
        return;
      }
      c.beginHead(x, y, 1.4);
      // three narrow sepals and two petals, a speckled lip
      [[-60, 9], [60, 9], [-5, 10]].forEach(([a, l]) => {
        const aa = a + between(r, -10, 10);
        petal(c, "petals", x, y, aa, l, 2.3, pale, 0.9, { asym: 0.4, tip: 0.2 });
        const { d, transform } = petalPath(x, y, aa, l, 2.3, rng(Math.floor(r() * 1e6)), { asym: 0.4, tip: 0.2 });
        c.push("ink", `<path d="${d}" transform="${transform}" fill="none" stroke="${C.ink}" stroke-width="0.25" stroke-opacity="0.45" stroke-dasharray="${n2(between(r, 5, 9))} ${n2(between(r, 2, 4))}" filter="url(#bf-ink)"/>`);
      });
      [[-35, 6], [30, 6]].forEach(([a, l]) => petal(c, "petals", x, y, a, l, 2.2, color, 0.8, { asym: 0.3 }));
      c.wash("petals", `M${x - 2} ${y + 1} c1 3 4 3 4 0 Z`, C.white, 0.9);
      c.dot("top", x - 0.5, y + 1.6, 0.45, 0.45, 0, C.rose, 0.9);
      c.dot("top", x + 0.8, y + 2, 0.4, 0.4, 0, C.rose, 0.9);
      petalTipInk(c, x, y, -5, 10, 2.2, 1, 0.7, 0.5);
      c.endHead();
    });
  },
};

const iris = {
  id: "iris", name: "Iris", zh: "鸢尾",
  draw(c, stage, pig) {
    const r = c.r;
    const color = pig ? pig[0] : C.peri, deep = pig ? pig[0] : C.cobalt, pale = pig ? pig[1] : C.periPale;
    const blades = stage === "sprout" ? 3 : 4;
    for (let i = 0; i < blades; i++) {
      const len = stage === "sprout" ? between(r, 16, 24) : between(r, 40, 62);
      const x0 = 60 + (i - blades / 2) * 2.5;
      const lean = (i - (blades - 1) / 2) * between(r, 3, 6);
      const pts = cubic([x0, GROUND], [x0 + lean * 0.2, GROUND - len * 0.4], [x0 + lean * 0.7, GROUND - len * 0.8], [x0 + lean, GROUND - len], 22);
      c.stroke("leaves", pts, between(r, 3.6, 4.6), 0.6, { start: 0.0, end: 0.55, jitter: 0.2, endPow: 1 }, i % 2 ? C.sage : C.moss);
      c.stroke("ink", pts.map(([x, y]) => [x + 1.4, y]), 0.6, 0.5, { start: 0.1, end: 0.6 }, C.inkSoft);
    }
    if (stage === "sprout") return;
    const head = [60 + between(r, -4, 6), stage === "bud" ? 82 : 74];
    plainStem(c, stemPts(c, [head[0], head[1] + 6], between(r, -3, 3)), 1.2);
    const [x, y] = head;
    if (stage === "bud") {
      c.beginHead(x, y, 1.2);
      c.wash("petals", `M${x} ${y + 8} C${x - 4} ${y + 2} ${x - 3} ${y - 8} ${x + 1} ${y - 14} C${x + 4} ${y - 7} ${x + 4} ${y + 2} ${x} ${y + 8} Z`, deep, 0.7);
      c.wash("petals", `M${x - 1} ${y + 8} C${x - 6} ${y + 2} ${x - 5} ${y - 2} ${x - 3} ${y - 4} C${x - 2} ${y} ${x} ${y + 4} ${x - 1} ${y + 8} Z`, C.sage, 0.8);
      c.stroke("ink", cubic([x + 3, y + 4], [x + 3.5, y - 3], [x + 2.5, y - 9], [x + 1, y - 14], 10), 0.7, 0.85);
      return;
    }
    c.beginHead(x, y, 1.35);
    // three standards up, three falls drooping; a butter beard on each fall
    [[-20, 14], [18, 13], [0, 16]].forEach(([a, l]) => petal(c, "petals", x, y, a + between(r, -6, 6), l, 4.6, pale, 0.78, { asym: 0.35, tip: 0.3 }));
    [[-125, 17], [125, 16], [178, 14]].forEach(([a, l]) => {
      const aa = a + between(r, -8, 8);
      petal(c, "petals", x, y + 1, aa, l, 5.4, color, 0.72, { asym: 0.4, tip: 0.35 });
      petal(c, "petals", x, y + 1, aa, l * 0.55, 3, deep, 0.6, { asym: 0.3 });
      const bx = x + Math.sin(rad(aa)) * l * 0.35, by = y + 1 - Math.cos(rad(aa)) * l * 0.35;
      c.dot("top", bx, by, 1.6, 0.6, aa + 90, C.butter, 0.9);
      petalTipInk(c, x, y + 1, aa, l, 5.4, r() < 0.5 ? 1 : -1, 0.75, 0.7);
    });
  },
};

const chrysanthemum = {
  id: "chrysanthemum", name: "Chrysanthemum", zh: "菊",
  draw(c, stage, pig) {
    const r = c.r;
    const color = pig ? pig[0] : C.butter, pale = pig ? pig[1] : "#f7e2a6";
    if (stage === "sprout") return genericSprout(c, C.moss);
    const head = [60 + between(r, -6, 6), stage === "bud" ? 88 : 76];
    const pts = stemPts(c, [head[0], head[1] + 4], between(r, -6, 6));
    plainStem(c, pts, 1.3);
    // lobed leaves, in darker ink-green wash
    [[0.35, -1], [0.55, 1], [0.75, -1]].forEach(([t, s]) => {
      const [x, y] = pointsAlong(pts, t);
      leaf(c, x, y, s < 0 ? between(r, -175, -150) : between(r, -30, -5), between(r, 12, 15), 5, "#6f8f6a", { alpha: 0.7 });
      leaf(c, x + s * 6, y - 2, s < 0 ? -160 : -20, 7, 3.4, "#6f8f6a", { vein: false, alpha: 0.6 });
    });
    const [x, y] = head;
    if (stage === "bud") {
      c.beginHead(x, y, 1.25);
      c.push("petals", `<circle cx="${x}" cy="${y}" r="5" fill="${C.moss}" fill-opacity="0.8" filter="url(#bf-${c.washId})"/>`);
      for (let i = 0; i < 5; i++) petal(c, "petals", x, y - 2, -40 + i * 20, 7, 1.4, color, 0.8, { tip: 0.4 });
      c.stroke("ink", cubic([x - 5, y + 1], [x - 4, y + 4], [x + 2, y + 5], [x + 5, y + 2], 10), 0.6, 0.7);
      return;
    }
    // many thin curling petals, outer ones drawn as ink lines, inner as washes
    c.beginHead(x, y, 1.35);
    const N = 22;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * 360 + between(r, -6, 6);
      const l = between(r, 13, 18);
      petal(c, "petals", x, y, a, l, 1.7, i % 3 ? color : pale, 0.62, { asym: 0.5, tip: 0.45 });
      if (r() < 0.45) {
        const ra = rad(a);
        const tip = [x + Math.sin(ra) * l, y - Math.cos(ra) * l];
        const curl = [tip[0] + Math.cos(ra) * between(r, -2, 2), tip[1] + Math.sin(ra) * between(r, -2, 2)];
        c.stroke("ink", cubic([x + Math.sin(ra) * l * 0.5, y - Math.cos(ra) * l * 0.5], [x + Math.sin(ra) * l * 0.8, y - Math.cos(ra) * l * 0.8], tip, curl, 10), 0.5, 0.75, { start: 0.2, end: 0.6 });
      }
    }
    for (let i = 0; i < 12; i++) petal(c, "petals", x, y, i * 30 + between(r, -8, 8), between(r, 6, 8), 1.6, C.ochre, 0.55, { tip: 0.4 });
  },
};

const poppy = {
  id: "poppy", name: "Poppy", zh: "虞美人",
  draw(c, stage, pig) {
    const r = c.r;
    const color = pig ? pig[0] : "#ef8778", pale = pig ? pig[1] : "#f8cfc4";
    if (stage === "sprout") return genericSprout(c, C.sage);
    const head = [60 + between(r, -2, 10), stage === "bud" ? 90 : 74];
    const pts = stemPts(c, [head[0], head[1] + (stage === "bud" ? -2 : 4)], between(r, -8, 8));
    plainStem(c, pts, 0.9);
    // little hairs on the stem
    for (let i = 3; i < pts.length - 3; i += 2) {
      const [x, y] = pts[i], [tx, ty] = tangentAt(pts, i), s = i % 4 ? 1 : -1;
      c.push("ink", `<line x1="${n2(x)}" y1="${n2(y)}" x2="${n2(x - ty * 1.6 * s + tx)}" y2="${n2(y + tx * 1.6 * s + ty)}" stroke="${C.ink}" stroke-width="0.25" stroke-opacity="0.6"/>`);
    }
    leaf(c, 60, GROUND - 6, -160, 14, 3.4, C.sage, { alpha: 0.65 });
    leaf(c, 60, GROUND - 4, -25, 12, 3, C.sage, { alpha: 0.6 });
    const [x, y] = head;
    if (stage === "bud") {
      c.beginHead(x, y, 1.2);
      // nodding bud, hairy
      c.wash("petals", `M${x} ${y} C${x + 5} ${y - 1} ${x + 6} ${y + 7} ${x + 2} ${y + 10} C${x - 3} ${y + 8} ${x - 3} ${y + 2} ${x} ${y} Z`, C.moss, 0.85);
      c.wash("petals", `M${x + 2} ${y + 10} C${x + 3} ${y + 8} ${x + 4} ${y + 6} ${x + 4.5} ${y + 3} C${x + 5} ${y + 7} ${x + 4} ${y + 9} ${x + 2} ${y + 10} Z`, color, 0.8);
      c.stroke("ink", cubic([x - 2, y + 2], [x - 3, y + 6], [x - 1, y + 9], [x + 2, y + 10], 10), 0.6, 0.8);
      return;
    }
    // four crumpled petals, a heavy rim of colour, dark centre with ink stamen dots
    c.beginHead(x, y, 1.4);
    const rot = between(r, 0, 90);
    for (let i = 0; i < 4; i++) {
      const a = rot + i * 90 + between(r, -12, 12);
      petal(c, "petals", x, y, a, between(r, 13, 16), 9, pale, 0.65, { asym: 0.5, tip: 0.6, base: 0.2 });
      petal(c, "petals", x, y, a + between(r, -10, 10), between(r, 11, 14), 7.5, color, 0.6, { asym: 0.5, tip: 0.6, base: 0.2 });
    }
    c.push("petals", `<circle cx="${x}" cy="${y}" r="2.8" fill="${C.ink}" fill-opacity="0.6" filter="url(#bf-${c.washId})"/>`);
    c.push("top", `<circle cx="${x}" cy="${y}" r="1.6" fill="${C.yellowGreen}" fill-opacity="0.95"/>`);
    for (let i = 0; i < 14; i++) {
      const a = rad(between(r, 0, 360)), d = between(r, 3, 5.2);
      c.dot("top", x + Math.cos(a) * d, y + Math.sin(a) * d, 0.4, 0.4, 0, C.ink, 0.7);
    }
  },
};

const morningGlory = {
  id: "morning-glory", name: "Morning glory", zh: "牵牛",
  draw(c, stage, pig) {
    const r = c.r;
    const color = pig ? pig[0] : C.peri, pale = pig ? pig[1] : C.periPale;
    // A thin bamboo stake the vine climbs, in two ink strokes with a node
    const h = stage === "sprout" ? 34 : 86;
    c.stroke("back", cubic([66, GROUND], [66, GROUND - h * 0.3], [66.5, GROUND - h * 0.7], [67, GROUND - h], 10), 1.6, 0.35, { start: 0.0, end: 0.95, jitter: 0.1 }, C.umber);
    c.push("back", `<line x1="64.6" y1="${GROUND - h * 0.55}" x2="68.4" y2="${GROUND - h * 0.56}" stroke="${C.ink}" stroke-width="0.5" stroke-opacity="0.6"/>`);
    // the vine winds round the stake
    const pts = [];
    const turns = stage === "sprout" ? 1.2 : 3.4;
    for (let i = 0; i <= 60; i++) {
      const t = i / 60;
      pts.push([66.5 + Math.sin(t * turns * Math.PI * 2 + 0.6) * (4 + 2 * (1 - t)), GROUND - t * (h - 4)]);
    }
    c.stroke("stems", pts, 0.9, 0.8, { start: 0.02, end: 0.85, jitter: 0.4 }, C.moss);
    // heart-shaped leaves along the vine
    const leaves = stage === "sprout" ? [0.5, 0.9] : [0.18, 0.36, 0.52, 0.7];
    leaves.forEach((t, i) => {
      const [x, y] = pointsAlong(pts, t), s = i % 2 ? 1 : -1;
      const L = between(r, 8, 11);
      c.wash("leaves", `M${x} ${y} c${s * 2} ${-L * 0.5} ${s * L} ${-L * 0.6} ${s * L} ${-L * 0.1} c${-s * 1} ${L * 0.4} ${-s * L * 0.6} ${L * 0.5} ${-s * L} ${L * 0.1} Z`, C.sage, 0.75);
      c.stroke("ink", cubic([x, y], [x + s * L * 0.3, y - L * 0.15], [x + s * L * 0.6, y - L * 0.2], [x + s * L * 0.85, y - L * 0.15], 8), 0.4, 0.5, {}, C.inkSoft);
    });
    if (stage === "sprout") return;
    const [x, y] = pointsAlong(pts, 0.86);
    const fx = x - between(r, 12, 16), fy = y + between(r, -2, 4);
    if (stage === "bud") {
      // a twisted bud, like a furled umbrella
      c.stroke("stems", cubic([x, y], [x - 4, y], [fx + 4, fy + 2], [fx + 1, fy], 8), 0.6, 0.8, {}, C.moss);
      c.wash("petals", `M${fx + 1} ${fy} C${fx - 3} ${fy - 1} ${fx - 7} ${fy - 4} ${fx - 10} ${fy - 9} C${fx - 5} ${fy - 7} ${fx - 1} ${fy - 4} ${fx + 1} ${fy} Z`, color, 0.85);
      c.stroke("ink", cubic([fx, fy - 0.5], [fx - 3, fy - 2.5], [fx - 6, fy - 5], [fx - 10, fy - 9], 10), 0.5, 0.8);
      return;
    }
    // the trumpet seen from the front: a soft round wash, a paler star, a white throat
    c.stroke("stems", cubic([x, y], [x - 4, y + 1], [fx + 6, fy + 2], [fx + 3, fy], 8), 0.6, 0.8, {}, C.moss);
    c.beginHead(fx, fy, 1.25);
    const R = between(r, 10, 12);
    const ring = [];
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      const w = 1 + 0.06 * Math.sin(a * 5) + (r() - 0.5) * 0.08;
      ring.push([fx + Math.cos(a) * R * w, fy + Math.sin(a) * R * w * 0.92]);
    }
    c.wash("petals", `M${ring.map(pt).join(" L")} Z`, color, 0.7);
    for (let i = 0; i < 5; i++) {
      const a = rad(i * 72 + 15);
      c.stroke("petals", cubic([fx, fy], [fx + Math.cos(a) * R * 0.3, fy + Math.sin(a) * R * 0.3], [fx + Math.cos(a) * R * 0.6, fy + Math.sin(a) * R * 0.6], [fx + Math.cos(a) * R * 0.95, fy + Math.sin(a) * R * 0.95], 8), 2.2, 0.55, { start: 0.1, end: 0.5 }, pale);
    }
    c.push("petals", `<circle cx="${n2(fx)}" cy="${n2(fy)}" r="${n2(R * 0.28)}" fill="${C.white}" fill-opacity="0.95" filter="url(#bf-${c.washId})"/>`);
    c.stroke("ink", ring.slice(11, 18), 0.6, 0.75, { start: 0.2, end: 0.6 });
  },
};

// The five kinds the app already has, redrawn in the same hand
const cosmos = {
  id: "cosmos", name: "Cosmos", zh: "秋英",
  draw(c, stage, pig) {
    const r = c.r;
    const [color, pale] = pig || PIGMENTS.blush;
    if (stage === "sprout") return genericSprout(c, C.yellowGreen);
    const head = [60 + between(r, -6, 8), stage === "bud" ? 88 : 76];
    const pts = stemPts(c, [head[0], head[1] + 3], between(r, -7, 7));
    plainStem(c, pts, 1);
    // feathery leaves: a few fine ink-green strokes
    [0.3, 0.5, 0.68].forEach((t, i) => {
      const [x, y] = pointsAlong(pts, t), s = i % 2 ? 1 : -1;
      for (let k = 0; k < 3; k++) {
        const L = between(r, 6, 10);
        c.stroke("leaves", cubic([x, y], [x + s * L * 0.4, y - 2 - k], [x + s * L * 0.7, y - 4 - k * 2], [x + s * L, y - 3 - k * 3], 8), 0.7, 0.75, { start: 0.1, end: 0.4 }, C.moss);
      }
    });
    const [x, y] = head;
    if (stage === "bud") {
      c.beginHead(x, y, 1.3);
      c.push("petals", `<circle cx="${x}" cy="${y}" r="3.6" fill="${C.moss}" fill-opacity="0.85" filter="url(#bf-${c.washId})"/>`);
      c.wash("petals", `M${x - 2} ${y - 2} c1 -3 3 -3 4 0 Z`, color, 0.85);
      c.stroke("ink", cubic([x - 3.5, y], [x - 3, y + 3], [x + 2, y + 4], [x + 3.5, y + 1], 8), 0.5, 0.75);
      return;
    }
    // eight notched petals, turned slightly so the flower faces a little sideways
    c.beginHead(x, y, 1.45);
    const rot = between(r, 0, 45), squash = between(r, 0.7, 0.9);
    c.push("petals", `<g transform="translate(${x} ${y}) scale(1 ${n2(squash)}) translate(${-x} ${-y})">`);
    for (let i = 0; i < 8; i++) {
      const a = rot + i * 45 + between(r, -6, 6);
      petal(c, "petals", x, y, a, between(r, 14, 17), 5.2, i % 3 ? pale : color, 0.72, { asym: 0.35, tip: 0.55, notch: 0.06 });
      petal(c, "petals", x, y, a, between(r, 6, 8), 3.4, color, 0.55, { asym: 0.3 });
    }
    c.push("petals", "</g>");
    petalTipInk(c, x, y, rot + 45 * 2, 15 * squash, 5, 1, 0.6, 0.55);
    for (let i = 0; i < 14; i++) {
      const a = rad(between(r, 0, 360)), d = between(r, 0, 2.8);
      c.dot("top", x + Math.cos(a) * d, y + Math.sin(a) * d * squash, 0.6, 0.6, 0, i % 4 ? C.butter : C.ochre, 0.95);
    }
  },
};

const dandelion = {
  id: "dandelion", name: "Dandelion", zh: "蒲公英",
  draw(c, stage, pig) {
    const r = c.r;
    const color = pig ? pig[0] : C.butter;
    // serrated leaves flat on the ground
    const leafN = stage === "sprout" ? 2 : 4;
    for (let i = 0; i < leafN; i++) {
      const s = i % 2 ? 1 : -1, L = stage === "sprout" ? between(r, 10, 13) : between(r, 17, 24);
      const ang = s > 0 ? between(r, -35, -15) : between(r, -165, -145);
      const a = rad(ang), ca = Math.cos(a), sa = Math.sin(a);
      const P = (u, v) => [60 + u * ca - v * sa, GROUND - 1 + u * sa + v * ca];
      let d = `M${pt(P(0, 0))}`;
      const teeth = 4;
      for (let k = 1; k <= teeth; k++) {
        const u = (k / teeth) * L;
        d += ` L${pt(P(u - L / teeth * 0.6, -2.6))} L${pt(P(u - L / teeth * 0.2, -1.2))}`;
      }
      d += ` L${pt(P(L, 0))} L${pt(P(L * 0.6, 1.8))} L${pt(P(L * 0.2, 1.4))} Z`;
      c.wash("leaves", d, i % 2 ? C.moss : C.sage, 0.75);
    }
    if (stage === "sprout") return;
    const head = [60 + between(r, -6, 6), stage === "bud" ? 94 : 78];
    plainStem(c, stemPts(c, head, between(r, -6, 6)), 0.9);
    const [x, y] = head;
    if (stage === "bud") {
      c.beginHead(x, y, 1.25);
      c.wash("petals", `M${x - 3} ${y + 2} C${x - 3} ${y - 4} ${x - 1} ${y - 7} ${x} ${y - 8} C${x + 1} ${y - 7} ${x + 3} ${y - 4} ${x + 3} ${y + 2} Z`, color, 0.85);
      c.wash("petals", `M${x - 3.4} ${y + 2.5} C${x - 3} ${y - 1} ${x - 1} ${y - 3} ${x} ${y - 4} C${x - 0.5} ${y - 1} ${x - 1} ${y + 1} ${x - 3.4} ${y + 2.5} Z`, C.moss, 0.8);
      c.stroke("ink", cubic([x + 3, y + 2], [x + 3.2, y - 2], [x + 1.5, y - 6], [x, y - 8], 8), 0.5, 0.7);
      return;
    }
    c.beginHead(x, y, 1.3);
    // the seed clock: a faint pencil sphere, fine ink rays and seed dots, a few seeds already flying
    c.push("back", `<circle cx="${x}" cy="${y}" r="15" fill="${C.periPale}" fill-opacity="0.55" filter="url(#bf-pencil)"/>`);
    const rays = 34;
    for (let i = 0; i < rays; i++) {
      const a = (i / rays) * Math.PI * 2 + (r() - 0.5) * 0.12;
      const L = between(r, 11, 15);
      if (r() < 0.12) continue;
      c.push("ink", `<line x1="${x}" y1="${y}" x2="${n2(x + Math.cos(a) * L)}" y2="${n2(y + Math.sin(a) * L)}" stroke="${C.ink}" stroke-width="0.22" stroke-opacity="0.6"/>`);
      const tx = x + Math.cos(a) * L, ty = y + Math.sin(a) * L;
      for (let k = -1; k <= 1; k++) {
        const b = a + k * 0.35;
        c.push("ink", `<line x1="${n2(tx)}" y1="${n2(ty)}" x2="${n2(tx + Math.cos(b) * 2.2)}" y2="${n2(ty + Math.sin(b) * 2.2)}" stroke="${C.ink}" stroke-width="0.18" stroke-opacity="0.55"/>`);
      }
    }
    c.push("petals", `<circle cx="${x}" cy="${y}" r="2.4" fill="${C.ochre}" fill-opacity="0.85" filter="url(#bf-${c.washId})"/>`);
    for (let i = 0; i < 2; i++) {
      const fx = x + between(r, 16, 30), fy = y - between(r, 6, 20);
      c.push("ink", `<line x1="${n2(fx)}" y1="${n2(fy)}" x2="${n2(fx - 2)}" y2="${n2(fy + 3)}" stroke="${C.ink}" stroke-width="0.22" stroke-opacity="0.7"/>`);
      for (let k = -2; k <= 2; k++) {
        const b = -Math.PI / 2 + k * 0.4 + 0.3;
        c.push("ink", `<line x1="${n2(fx)}" y1="${n2(fy)}" x2="${n2(fx + Math.cos(b) * 2.2)}" y2="${n2(fy + Math.sin(b) * 2.2)}" stroke="${C.ink}" stroke-width="0.18" stroke-opacity="0.55"/>`);
      }
      c.dot("ink", fx - 2, fy + 3.2, 0.5, 0.35, 60, C.umber, 0.9);
    }
  },
};

const tulip = {
  id: "tulip", name: "Tulip", zh: "郁金香",
  draw(c, stage, pig) {
    const r = c.r;
    const [color, pale] = pig || PIGMENTS.blush;
    if (stage === "sprout") {
      leaf(c, 60, GROUND - 1, -100, 18, 3.6, C.sage);
      leaf(c, 60, GROUND - 1, -70, 15, 3.4, C.moss);
      return;
    }
    const head = [60 + between(r, -3, 6), stage === "bud" ? 90 : 80];
    const pts = stemPts(c, [head[0], head[1] + 7], between(r, -4, 4));
    plainStem(c, pts, 1.4);
    // two broad leaves that fold
    leaf(c, 59, GROUND - 2, between(r, -125, -110), between(r, 36, 44), 6.4, C.sage, { alpha: 0.72, curl: -3 });
    leaf(c, 61, GROUND - 2, between(r, -65, -50), between(r, 28, 34), 5.6, C.moss, { alpha: 0.62, curl: 3 });
    const [x, y] = head, s = stage === "bud" ? 0.75 : 1;
    c.beginHead(x, y + 6, stage === "bud" ? 1.25 : 1.35);
    // a cup of three petals, the front one darker at its base; ink on one edge only
    petal(c, "petals", x - 3 * s, y + 7 * s, -14, 19 * s, 6 * s, pale, 0.72, { asym: 0.2, tip: 0.25 });
    petal(c, "petals", x + 3 * s, y + 7 * s, 14, 19 * s, 6 * s, pale, 0.72, { asym: 0.2, tip: 0.25 });
    petal(c, "petals", x, y + 8 * s, between(r, -3, 3), 21 * s, 6.4 * s, color, 0.7, { asym: 0.2, tip: 0.2 });
    petal(c, "petals", x, y + 8 * s, 0, 9 * s, 4 * s, color, 0.55, { asym: 0.2 });
    petalTipInk(c, x, y + 8 * s, 0, 21 * s, 6.4 * s, r() < 0.5 ? 1 : -1, 0.8, 0.7);
  },
};

const bellflower = {
  id: "bellflower", name: "Bellflower", zh: "风铃草",
  draw(c, stage, pig) {
    const r = c.r;
    const [color, pale] = pig || PIGMENTS.periwinkle;
    if (stage === "sprout") return genericSprout(c, C.sage);
    const top = [60 + between(r, 6, 12), stage === "bud" ? 88 : 76];
    // an arching stem that bows over
    const pts = cubic([60, GROUND], [58, 110], [top[0] - 14, top[1] - 2], top, 28);
    plainStem(c, pts, 0.9);
    leaf(c, 60, GROUND - 12, -150, 13, 3.2, C.sage);
    leaf(c, 59.5, GROUND - 22, -30, 11, 2.8, C.moss);
    const bells = stage === "bud" ? [[0.6, 0.55], [0.8, 0.6], [1, 0.65]] : [[0.55, 0.85], [0.78, 1], [1, 1.1]];
    bells.forEach(([t, s]) => {
      const [bx, by] = pointsAlong(pts, t);
      const hx = bx + 1, hy = by + 3;
      c.stroke("stems", cubic([bx, by], [bx + 0.5, by + 1], [hx, hy - 1], [hx, hy], 6), 0.6, 0.8, {}, C.moss);
      const w = 6.6 * s, h = 11.5 * s;
      if (stage === "bud") {
        c.wash("petals", `M${hx - w * 0.6} ${hy} C${hx - w * 0.7} ${hy + h * 0.6} ${hx + w * 0.7} ${hy + h * 0.6} ${hx + w * 0.6} ${hy} Z`, color, 0.8);
        return;
      }
      // a bell with a scalloped mouth: pale body, deeper inside, ink along one side and the lip
      const d = `M${hx - w * 0.45} ${hy} C${hx - w * 0.75} ${hy + h * 0.5} ${hx - w * 1.05} ${hy + h * 0.85} ${hx - w * 1.1} ${hy + h} L${hx - w * 0.55} ${hy + h * 0.9} L${hx} ${hy + h * 1.02} L${hx + w * 0.55} ${hy + h * 0.9} L${hx + w * 1.1} ${hy + h} C${hx + w * 1.05} ${hy + h * 0.85} ${hx + w * 0.75} ${hy + h * 0.5} ${hx + w * 0.45} ${hy} Z`;
      c.wash("petals", d, pale, 0.8);
      c.wash("petals", `M${hx - w * 0.3} ${hy + h * 0.2} C${hx - w * 0.6} ${hy + h * 0.6} ${hx - w * 0.5} ${hy + h * 0.9} ${hx} ${hy + h} C${hx + w * 0.2} ${hy + h * 0.6} ${hx + w * 0.1} ${hy + h * 0.3} ${hx - w * 0.3} ${hy + h * 0.2} Z`, color, 0.65);
      c.stroke("ink", cubic([hx - w * 0.45, hy], [hx - w * 0.8, hy + h * 0.5], [hx - w * 1.05, hy + h * 0.85], [hx - w * 1.1, hy + h], 10), 0.6, 0.8, { start: 0.2, end: 0.6 });
      c.stroke("ink", [[hx - w * 1.1, hy + h], [hx - w * 0.55, hy + h * 0.9], [hx, hy + h * 1.02]], 0.45, 0.7, { start: 0.2, end: 0.5 });
    });
  },
};

const aster = {
  id: "aster", name: "Aster", zh: "紫菀",
  draw(c, stage, pig) {
    const r = c.r;
    const [color, pale] = pig || PIGMENTS.plum;
    if (stage === "sprout") return genericSprout(c, C.moss);
    // a little cluster: one open head and one or two side buds
    const head = [60 + between(r, -5, 5), stage === "bud" ? 90 : 78];
    const pts = stemPts(c, head, between(r, -6, 6));
    plainStem(c, pts, 1);
    [0.3, 0.5].forEach((t, i) => {
      const [x, y] = pointsAlong(pts, t);
      leaf(c, x, y, i ? between(r, -40, -20) : between(r, -165, -140), between(r, 10, 13), 2.6, C.moss);
    });
    const side = pointsAlong(pts, 0.7), sx = side[0] + 9, sy = side[1] - 8;
    c.stroke("stems", cubic(side, [side[0] + 3, side[1] - 2], [sx - 2, sy + 2], [sx, sy], 8), 0.6, 0.8, {}, C.moss);
    c.dot("petals", sx, sy, 2, 2.4, 0, color, 0.75);
    c.dot("top", sx, sy + 1.5, 1.4, 0.8, 0, C.moss, 0.8);
    const [x, y] = head;
    if (stage === "bud") {
      c.beginHead(x, y, 1.3);
      c.push("petals", `<circle cx="${x}" cy="${y}" r="3.2" fill="${C.moss}" fill-opacity="0.8" filter="url(#bf-${c.washId})"/>`);
      for (let i = 0; i < 5; i++) petal(c, "petals", x, y - 1.5, -30 + i * 15, 5, 1, color, 0.85, { tip: 0.4 });
      return;
    }
    c.beginHead(x, y, 1.45);
    const N = 20, rot = between(r, 0, 20);
    for (let i = 0; i < N; i++) petal(c, "petals", x, y, rot + (i / N) * 360 + between(r, -5, 5), between(r, 11, 14), 1.8, i % 4 ? color : pale, 0.66, { asym: 0.5, tip: 0.4 });
    c.push("petals", `<circle cx="${x}" cy="${y}" r="3.4" fill="${C.butter}" fill-opacity="0.95" filter="url(#bf-${c.washId})"/>`);
    for (let i = 0; i < 9; i++) {
      const a = rad(between(r, 0, 360)), d = between(r, 0.5, 2.8);
      c.dot("top", x + Math.cos(a) * d, y + Math.sin(a) * d, 0.45, 0.45, 0, C.ochre, 0.9);
    }
    c.stroke("ink", cubic([x - 12, y + 2], [x - 11, y + 6], [x - 7, y + 10], [x - 3, y + 12], 8), 0.45, 0.6, { start: 0.2, end: 0.6 });
  },
};

export const SPECIES = [cosmos, dandelion, tulip, bellflower, aster, lotus, plum, orchid, iris, chrysanthemum, poppy, morningGlory];
export const STARTERS = ["cosmos", "dandelion", "tulip", "bellflower", "aster"]; // the five kinds the app already has
export const STAGES = ["seed", "sprout", "bud", "bloom"];

// ---------- output ----------

// Shared filters. Four wash variants with different noise, so neighbouring plants don't share a texture.
export function filterDefs() {
  // Watercolour wash: a wobbly edge, uneven density inside, pigment pooled at the rim, and a soft paper tooth.
  const wash = (id, seed, freq, scale) => `
  <filter id="bf-${id}" x="-30%" y="-30%" width="160%" height="160%" color-interpolation-filters="sRGB">
    <feTurbulence type="fractalNoise" baseFrequency="${freq}" numOctaves="3" seed="${seed}" result="warp"/>
    <feDisplacementMap in="SourceGraphic" in2="warp" scale="${scale}" xChannelSelector="R" yChannelSelector="G" result="shape"/>
    <feTurbulence type="fractalNoise" baseFrequency="0.09" numOctaves="2" seed="${seed + 17}" result="n2"/>
    <feColorMatrix in="n2" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 2.2 -0.65" result="mottle"/>
    <feComposite in="shape" in2="mottle" operator="arithmetic" k1="0.5" k2="0.62" k3="0" k4="0" result="body"/>
    <feTurbulence type="fractalNoise" baseFrequency="0.75" numOctaves="2" seed="${seed + 3}" result="g"/>
    <feColorMatrix in="g" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 1.4 -0.2" result="tooth"/>
    <feComposite in="body" in2="tooth" operator="arithmetic" k1="0.35" k2="0.78" k3="0" k4="0" result="grainy"/>
    <feMorphology in="shape" operator="erode" radius="0.7" result="core"/>
    <feComposite in="shape" in2="core" operator="out" result="edge"/>
    <feGaussianBlur in="edge" stdDeviation="0.3" result="edgeSoft"/>
    <feComponentTransfer in="edgeSoft" result="rim"><feFuncA type="linear" slope="0.75"/></feComponentTransfer>
    <feMerge><feMergeNode in="grainy"/><feMergeNode in="rim"/></feMerge>
  </filter>`;
  return `
  ${wash("wash0", 2, 0.06, 3.2)}${wash("wash1", 31, 0.07, 3.6)}${wash("wash2", 57, 0.05, 3)}${wash("wash3", 83, 0.065, 3.4)}
  <filter id="bf-salt" x="-30%" y="-30%" width="160%" height="160%" color-interpolation-filters="sRGB">
    <feTurbulence type="fractalNoise" baseFrequency="0.05" numOctaves="3" seed="12" result="warp"/>
    <feDisplacementMap in="SourceGraphic" in2="warp" scale="4.5" xChannelSelector="R" yChannelSelector="G" result="shape"/>
    <feTurbulence type="fractalNoise" baseFrequency="0.07" numOctaves="3" seed="40" result="n2"/>
    <feColorMatrix in="n2" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 2.6 -0.85" result="mottle"/>
    <feComposite in="shape" in2="mottle" operator="arithmetic" k1="0.75" k2="0.4" result="body"/>
    <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="5" result="z"/>
    <feColorMatrix in="z" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 9 -4.9" result="zone"/>
    <feTurbulence type="fractalNoise" baseFrequency="0.5" numOctaves="2" seed="77" result="sp"/>
    <feColorMatrix in="sp" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 9 -5.6" result="spots"/>
    <feComposite in="spots" in2="zone" operator="in" result="holes"/>
    <feGaussianBlur in="holes" stdDeviation="0.3" result="holesSoft"/>
    <feComposite in="body" in2="holesSoft" operator="out" result="salted"/>
    <feMorphology in="shape" operator="erode" radius="0.8" result="core"/>
    <feComposite in="shape" in2="core" operator="out" result="edge"/>
    <feComponentTransfer in="edge" result="rim"><feFuncA type="linear" slope="0.6"/></feComponentTransfer>
    <feMerge><feMergeNode in="salted"/><feMergeNode in="rim"/></feMerge>
  </filter>
  <filter id="bf-pencil" x="-20%" y="-60%" width="140%" height="220%">
    <feTurbulence type="fractalNoise" baseFrequency="0.95 0.32" numOctaves="2" seed="21" result="t"/>
    <feColorMatrix in="t" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 2.6 -0.45" result="tooth"/>
    <feComposite in="SourceGraphic" in2="tooth" operator="in"/>
  </filter>
  <filter id="bf-ink" x="-20%" y="-20%" width="140%" height="140%">
    <feTurbulence type="fractalNoise" baseFrequency="0.6" numOctaves="2" seed="5" result="t"/>
    <feDisplacementMap in="SourceGraphic" in2="t" scale="0.6" xChannelSelector="R" yChannelSelector="G" result="d"/>
    <feTurbulence type="fractalNoise" baseFrequency="1.6" numOctaves="1" seed="8" result="dry"/>
    <feColorMatrix in="dry" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -2.2 2.25" result="dryA"/>
    <feComposite in="d" in2="dryA" operator="in"/>
  </filter>`;
}

// Washes for a whole scene (sky, hills) rather than a plant: slower noise, so large areas stay calm
export function sceneFilterDefs() {
  const wash = (id, seed) => `
    <filter id="bf-${id}" x="-10%" y="-10%" width="120%" height="120%" color-interpolation-filters="sRGB">
      <feTurbulence type="fractalNoise" baseFrequency="0.018" numOctaves="3" seed="${seed}" result="warp"/>
      <feDisplacementMap in="SourceGraphic" in2="warp" scale="9" xChannelSelector="R" yChannelSelector="G" result="shape"/>
      <feTurbulence type="fractalNoise" baseFrequency="0.025" numOctaves="2" seed="${seed + 9}" result="n2"/>
      <feColorMatrix in="n2" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 1.6 -0.3" result="mottle"/>
      <feComposite in="shape" in2="mottle" operator="arithmetic" k1="0.22" k2="0.86" result="body"/>
      <feTurbulence type="fractalNoise" baseFrequency="0.6" numOctaves="2" seed="${seed + 3}" result="g"/>
      <feColorMatrix in="g" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 0.6 0.55" result="tooth"/>
      <feComposite in="body" in2="tooth" operator="arithmetic" k1="0.3" k2="0.75" result="grainy"/>
      <feMorphology in="shape" operator="erode" radius="1.2" result="core"/>
      <feComposite in="shape" in2="core" operator="out" result="edge"/>
      <feGaussianBlur in="edge" stdDeviation="0.6" result="rim"/>
      <feMerge><feMergeNode in="grainy"/><feMergeNode in="rim"/></feMerge>
    </filter>`;
  return wash("scene0", 4) + wash("scene1", 19) + wash("scene2", 33);
}

// One plant as SVG content in a 120 × 160 box (ground at y = 150). Transparent, so it sits on any paper.
export function plantMarkup({ species, stage, color, id = "seed" }) {
  const sp = typeof species === "string" ? SPECIES.find((s) => s.id === species) : species;
  const c = new Canvas(hashString(`${sp.id}:${id}`));
  // Water plants stand in a small pond; everything else on grass
  if (sp.water) pondGround(c);
  else ground(c);
  if (stage === "seed") seed(c);
  else sp.draw(c, stage, color ? PIGMENTS[color] : null);
  return c.toString();
}

export const VIEWBOX = "0 0 120 160";
// For the garden: the part every species paints into (measured), with a margin, so plants can be drawn larger
export const VIEWBOX_GARDEN = "14 32 92 124";

export function plantSvg(opts, { width = 120, defs = false, label = "", garden = false } = {}) {
  const [, , vw, vh] = (garden ? VIEWBOX_GARDEN : VIEWBOX).split(" ").map(Number);
  const h = (width * vh) / vw;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${garden ? VIEWBOX_GARDEN : VIEWBOX}" width="${width}" height="${n2(h)}" overflow="visible" role="img" aria-label="${label}">${defs ? `<defs>${filterDefs()}</defs>` : ""}<g class="plant-body">${plantMarkup(opts)}</g></svg>`;
}

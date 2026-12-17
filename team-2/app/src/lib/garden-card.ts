// The picture behind "Share garden": a poster of the shared garden, drawn in the browser and never uploaded.
// It names the garden and its people but not anyone's projects.

export const HILL_BACK = "M0 170C180 110 380 120 560 165S860 175 1000 120V420H0Z";
export const HILL_FRONT = "M0 255C220 200 480 290 720 250S920 215 1000 235V420H0Z";

const DAY_MS = 86_400_000;
const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

// The day it's planted is day 1. Counted in calendar days, so a clock change can't skip one.
export function gardenDays(startedAt: string, now = new Date()): number {
  return Math.max(1, Math.round((midnight(now) - midnight(new Date(startedAt))) / DAY_MS) + 1) || 1;
}

const shortName = (name: string) => (name.length > 18 ? `${name.slice(0, 17).trimEnd()}…` : name);

export function gardenHeadline(friends: string[], days: number): string {
  const age = `${days} ${days === 1 ? "day" : "days"} old!`;
  if (!friends.length) return `Your garden is ${age}`;
  if (friends.length > 3) return `You, ${friends.slice(0, 2).map(shortName).join(", ")} & ${friends.length - 2} friends' garden is ${age}`;
  const names = ["You", ...friends.map(shortName)];
  const last = names.pop();
  return `${names.join(", ")} & ${last}'s garden is ${age}`;
}

export type CardFlower = { svg: SVGSVGElement; x: number; y: number; size: number };

const WIDTH = 1080;
const HEIGHT = 1350;
const MARGIN = 88;
const LAND_TOP = 420;
// Where the flowers stand, matching the page's planting bed: x and y are percentages of this
const BED = { left: 120, width: 840, top: LAND_TOP, height: 810 };
const FLOWER_SCALE = 2.2;

// Flowers keep their drawing and theme colours, and SVG can't see the page's CSS, so copy over what it needs
function landscape(flowers: CardFlower[]): string {
  const serializer = new XMLSerializer();
  const planted = [...flowers].sort((a, b) => a.y - b.y).map(({ svg, x, y, size }) => {
    const width = size * FLOWER_SCALE;
    const height = (width * 114) / 76;
    const look = getComputedStyle(svg);
    const copy = svg.cloneNode(true) as SVGSVGElement;
    copy.setAttribute("x", String(BED.left + (x / 100) * BED.width - width / 2));
    copy.setAttribute("y", String(BED.top + (y / 100) * BED.height - height));
    copy.setAttribute("width", String(width));
    copy.setAttribute("height", String(height));
    copy.style.filter = look.filter;
    copy.style.opacity = look.opacity;
    return serializer.serializeToString(copy);
  });
  const body = `
    <rect width="${WIDTH}" height="${HEIGHT}" fill="var(--peri-soft)" />
    <circle cx="${WIDTH - 210}" cy="620" r="96" fill="var(--blush-deep)" opacity="0.85" />
    <svg y="${LAND_TOP}" width="${WIDTH}" height="${HEIGHT - LAND_TOP}" viewBox="0 0 1000 420" preserveAspectRatio="none">
      <path d="${HILL_BACK}" style="fill: color-mix(in srgb, var(--leaf-ink) 38%, var(--card))" />
      <path d="${HILL_FRONT}" style="fill: color-mix(in srgb, var(--leaf-ink) 24%, var(--card))" />
    </svg>
    ${planted.join("")}`;
  const root = getComputedStyle(document.documentElement);
  const names = new Set([...body.matchAll(/var\((--[\w-]+)/g)].map((m) => m[1]));
  const tokens = [...names].map((name) => `${name}: ${root.getPropertyValue(name).trim()}`).join("; ");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" style="${tokens}">${body}</svg>`;
}

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > width) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  return line ? [...lines, line] : lines;
}

export async function gardenCard({ headline, detail, flowers }: { headline: string; detail: string; flowers: CardFlower[] }): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No canvas");

  const land = new Image();
  land.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(landscape(flowers))}`;
  await land.decode();
  ctx.drawImage(land, 0, 0, WIDTH, HEIGHT);

  const root = getComputedStyle(document.documentElement);
  const token = (name: string) => root.getPropertyValue(name).trim();
  const titleFont = (px: number) => `${token("--title-weight")} ${px}px ${token("--title")}`;
  const bodyFont = (px: number) => `${px}px ${token("--body")}`;
  await Promise.all([document.fonts.load(titleFont(100), headline), document.fonts.load(bodyFont(34), detail)]);

  const textWidth = WIDTH - MARGIN * 2;
  ctx.textBaseline = "top";
  ctx.fillStyle = token("--ink");

  // The largest size that still leaves the sky clear. The age stays together on one line.
  const words = headline.replace(/(\d+) (days?) (old!)$/, "$1\u00A0$2\u00A0$3");
  let px = 112;
  let lines: string[] = [];
  for (; px >= 56; px -= 8) {
    ctx.font = titleFont(px);
    lines = wrap(ctx, words, textWidth);
    if (lines.length * px * 1.06 <= 350) break;
  }
  let y = 92;
  for (const line of lines) {
    ctx.fillText(line, MARGIN, y);
    y += px * 1.06;
  }

  ctx.font = bodyFont(34);
  ctx.fillStyle = token("--ink-2");
  y += 14;
  for (const line of wrap(ctx, detail, textWidth).slice(0, 2)) {
    ctx.fillText(line, MARGIN, y);
    y += 44;
  }

  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = token("--ink");
  ctx.font = titleFont(56);
  ctx.fillText("Bloom", MARGIN, HEIGHT - 56);
  ctx.font = bodyFont(34);
  ctx.fillStyle = token("--ink-2");
  ctx.textAlign = "right";
  ctx.fillText("grow one idea at a time", WIDTH - MARGIN, HEIGHT - 56);

  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("No picture"))), "image/png"));
}

// Copies the in-app food sprites into the Tonight's rescue widget as vector image sets, so the
// Dynamic Island and Lock Screen show the same art as the fridge. Run after changing any sprite:
//   node scripts/live-activity-sprites.mjs
// Keys match spriteKey() in src/components/PixelFoodArt.tsx.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'targets/rescue/Assets.xcassets');

const sprites = new Map();
const art = fs.readFileSync(path.join(root, 'src/assets/pixelFoodArt.ts'), 'utf8');
for (const [, name, svg] of art.matchAll(/export const (\w+)_SVG = `([^`]+)`/g)) sprites.set(`art_${name.toLowerCase()}`, svg);
const library = fs.readFileSync(path.join(root, 'src/assets/pixelFoodLibrary.ts'), 'utf8');
for (const [, key, svg] of library.matchAll(/key: "([^"]+)"[^\n]*?svg: `([^`]+)`/g)) sprites.set(`lib_${key}`, svg);

// The streak flame from PixelFlame.tsx, drawn the same way.
const FLAME = ['...K....', '..KRK...', '..KRRK.K', '.KRORKRK', '.KROORRK', 'KROYOORK', 'KROYYORK', 'KROYYORK', '.KROORK.', '..KKKK..'];
const FLAME_FILL = { K: '#2B2B3A', R: '#F2545B', O: '#FF9A3C', Y: '#FFF3C4' };
const flameRects = FLAME.flatMap((row, y) => [...row].map((c, x) => (FLAME_FILL[c] ? `<rect x="${x}" y="${y}" width="1" height="1" fill="${FLAME_FILL[c]}"/>` : ''))).join('');
sprites.set('ui_flame', `<svg viewBox="0 0 8 10">${flameRects}</svg>`);

// Paper and Play food prints (and their Sprout), so the activity can wear those themes too. Named
// `paper-<key>` / `play-<key>`, as rescueArt() in src/lib/rescuePlan.ts expects.
const pngs = new Map();
for (const theme of ['paper', 'play']) {
  const dir = path.join(root, 'assets/theme-art', theme);
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.png'))) pngs.set(`${theme}-${file.replace(/\.png$/, '')}`, path.join(dir, file));
}

// Plain SVG that Xcode's asset compiler accepts: just a size, a viewBox and the shapes.
function clean(svg) {
  const viewBox = svg.match(/viewBox="([^"]+)"/)[1];
  const [, , w, h] = viewBox.split(/\s+/).map(Number);
  const body = svg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${viewBox}" shape-rendering="crispEdges">${body}</svg>\n`;
}

for (const entry of fs.existsSync(out) ? fs.readdirSync(out) : []) {
  if (/^((art|lib|ui)_|(paper|play)-).*\.imageset$/.test(entry)) fs.rmSync(path.join(out, entry), { recursive: true });
}
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'Contents.json'), JSON.stringify({ info: { author: 'xcode', version: 1 } }, null, 2) + '\n');
for (const [key, svg] of sprites) {
  const dir = path.join(out, `${key}.imageset`);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${key}.svg`), clean(svg));
  fs.writeFileSync(path.join(dir, 'Contents.json'), JSON.stringify({
    images: [{ filename: `${key}.svg`, idiom: 'universal' }],
    info: { author: 'xcode', version: 1 },
    properties: { 'preserves-vector-representation': true, 'template-rendering-intent': 'original' },
  }, null, 2) + '\n');
}
for (const [key, file] of pngs) {
  const dir = path.join(out, `${key}.imageset`);
  fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync(file, path.join(dir, `${key}.png`));
  fs.writeFileSync(path.join(dir, 'Contents.json'), JSON.stringify({
    images: [{ filename: `${key}.png`, idiom: 'universal' }],
    info: { author: 'xcode', version: 1 },
    properties: { 'template-rendering-intent': 'original' },
  }, null, 2) + '\n');
}
console.log(`Wrote ${sprites.size} sprites and ${pngs.size} theme prints to ${path.relative(root, out)}`);

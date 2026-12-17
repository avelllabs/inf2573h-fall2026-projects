// Draws the food pictures for the Paper and Play themes and saves them as PNGs.
//
// Why PNGs: the Paper prints use SVG filters (rough edges, paper speckle) and the Play characters a
// drop shadow, which react-native-svg can't render. resvg can, so the art is baked here once.
// Run `npm run theme-art:export` after changing a drawing.
//
// Writes assets/theme-art/<theme>/<key>.png and src/assets/themeArtPngs.ts (generated: do not edit).
import { Resvg } from '@resvg/resvg-js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SIZE = 168;

// ---------- Paper: riso / collage prints ----------
// Flat ink shapes, a halftone dot layer for shading, a slightly off-register second ink, all passed
// through a filter that roughens the edges and knocks paper speckle out of the ink.
const RISO_DEFS = `<defs>
<filter id="riso" x="-15%" y="-15%" width="130%" height="130%" color-interpolation-filters="sRGB">
  <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="4" result="warp"/>
  <feDisplacementMap in="SourceGraphic" in2="warp" scale="5" xChannelSelector="R" yChannelSelector="G" result="rough"/>
  <feTurbulence type="fractalNoise" baseFrequency="1.1" numOctaves="1" seed="9" result="grain"/>
  <feColorMatrix in="grain" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.5 1.42" result="speck"/>
  <feComposite in="rough" in2="speck" operator="in"/>
</filter>
<pattern id="ht" width="3.2" height="3.2" patternUnits="userSpaceOnUse" patternTransform="rotate(30)"><circle cx="1.6" cy="1.6" r="1" fill="#1C1A16"/></pattern>
</defs>`;
const shade = (d, o = 0.5) => `<path d="${d}" fill="url(#ht)" opacity="${o}"/>`;
const mis = (body) => `<g transform="translate(2.2 1.6)" opacity=".9">${body}</g>`;
const riso = (body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="${SIZE}" height="${SIZE}">${RISO_DEFS}<g filter="url(#riso)">${body}</g></svg>`;

const PAPER = {
  cheese:
    '<path d="M10 66L84 30l26 26z" fill="#E7B947"/><path d="M10 66h100v30H10z" fill="#D8962C"/>' +
    shade('M10 66h100v30H10z', 0.32) + shade('M70 40l14-10 26 26H90z', 0.25) +
    '<ellipse cx="34" cy="80" rx="7" ry="6" fill="#A86A18"/><ellipse cx="64" cy="86" rx="4.5" ry="4" fill="#A86A18"/><ellipse cx="92" cy="77" rx="7.5" ry="6" fill="#A86A18"/>' +
    '<ellipse cx="68" cy="50" rx="6" ry="2.6" fill="#C58E26"/><ellipse cx="44" cy="58" rx="4" ry="1.8" fill="#C58E26"/>' +
    mis('<path d="M10 66h100" stroke="#C8462E" stroke-width="2"/>'),
  carton:
    '<path d="M34 34l10-20h34l-10 20z" fill="#E9E2D2"/><path d="M68 34l10-20 12 20z" fill="#9FB4D9"/>' +
    '<rect x="34" y="34" width="34" height="74" fill="#C9D6EC"/><path d="M68 34h22v74H68z" fill="#8EA6D2"/>' +
    shade('M68 34h22v74H68z', 0.35) +
    '<rect x="34" y="62" width="34" height="28" fill="#E0674A"/><path d="M68 62h22v28H68z" fill="#B94A33"/>' +
    shade('M34 62h34v28H34z', 0.18) + '<circle cx="51" cy="76" r="7" fill="#F3ECDD"/>' +
    mis('<path d="M34 34h56v74H34z M34 34l10-20h34l12 20" fill="none" stroke="#2F5DA8" stroke-width="1.6"/>'),
  banana:
    '<path transform="translate(-8 14) rotate(6 60 60)" d="M20 30c2 34 26 62 66 62 8 0 10-7 3-9-30-6-50-26-56-55-1-5-13-6-13 2z" fill="#CF9A26"/>' +
    '<path d="M28 24c10 32 34 52 70 54 7 0 8 7 1 9-36 6-66-18-80-58-2-6 7-10 9-5z" fill="#ECC24B"/>' +
    shade('M22 34c6 30 30 52 64 56 6 0 4 4-2 4-34-2-58-28-62-60z', 0.45) +
    '<path d="M19 26l-4-10 8 2 4 7z" fill="#5E4220"/><path d="M98 83l6 2-3 5-5-2z" fill="#3E2C14"/>' +
    mis('<path d="M32 30c12 26 32 42 60 46" fill="none" stroke="#C8462E" stroke-width="1.4"/>'),
  orange:
    '<path d="M14 58a46 46 0 0 0 92 0z" fill="#E2702C"/>' + shade('M14 58a46 46 0 0 0 92 0z', 0.42) +
    '<ellipse cx="60" cy="58" rx="46" ry="14" fill="#F2C08A"/><ellipse cx="60" cy="58" rx="40" ry="11" fill="#EE9A4A"/>' +
    '<path d="M60 47v22M20 58h80M32 50l56 16M32 66l56-16M45 47.5l30 21M45 68.5l30-21" stroke="#F7DDB8" stroke-width="1.6"/>' +
    '<ellipse cx="60" cy="58" rx="6" ry="2.4" fill="#F7DDB8"/>' +
    mis('<path d="M14 58a46 46 0 0 0 92 0" fill="none" stroke="#C8462E" stroke-width="1.6"/>'),
  tub:
    '<path d="M22 50l8 46c1 6 10 10 30 10s29-4 30-10l8-46z" fill="#BCC6D2"/>' + shade('M74 50h24l-8 46c-1 6-8 9-18 10z', 0.35) +
    '<path d="M25 66h70l-2.5 14H27.5z" fill="#3E8A62"/><ellipse cx="60" cy="50" rx="38" ry="11" fill="#E9E3D4"/>' +
    '<circle cx="44" cy="46" r="7" fill="#F6F1E6"/><circle cx="58" cy="43" r="8" fill="#F6F1E6"/><circle cx="73" cy="46" r="7" fill="#F6F1E6"/><circle cx="52" cy="52" r="6" fill="#F6F1E6"/><circle cx="67" cy="53" r="6" fill="#F6F1E6"/>' +
    shade('M36 50c10 6 38 6 48 0v4c-12 6-36 6-48 0z', 0.3) +
    mis('<ellipse cx="60" cy="50" rx="38" ry="11" fill="none" stroke="#2F5DA8" stroke-width="1.4"/>'),
  spinach:
    '<path d="M58 110C26 98 14 62 32 30c24 8 36 38 26 80z" fill="#2F7A57"/><path d="M62 110c28-8 44-40 30-76-26 6-40 38-30 76z" fill="#4E9E6E"/>' +
    '<path d="M60 110C56 72 64 40 62 14c-20 16-26 52-2 96z" fill="#3D8C62"/>' + shade('M58 110C30 98 20 66 32 34c10 18 18 44 26 76z', 0.4) +
    '<path d="M60 108C58 76 61 46 62 18M60 80l-11-13M61 62l9-11M60 96l15-14M44 70l-8-8M78 70l8-9" fill="none" stroke="#D9EBD6" stroke-width="1.5" stroke-linecap="round"/>' +
    mis('<path d="M62 110c28-8 44-40 30-76" fill="none" stroke="#1F5B8F" stroke-width="1.3"/>'),
  chicken:
    '<path d="M50 70L28 92" stroke="#EADFC8" stroke-width="10" stroke-linecap="round"/><circle cx="22" cy="88" r="7" fill="#EADFC8"/><circle cx="30" cy="98" r="7" fill="#EADFC8"/>' +
    '<ellipse cx="72" cy="46" rx="34" ry="27" transform="rotate(-38 72 46)" fill="#C7733A"/>' +
    shade('M50 66c22 8 52-6 54-34 4 14 0 30-14 40-14 8-30 6-40-6z', 0.45) +
    '<path d="M56 28c10-8 26-8 36 0" fill="none" stroke="#F0C79A" stroke-width="3" stroke-linecap="round"/>' +
    mis('<ellipse cx="72" cy="46" rx="34" ry="27" transform="rotate(-38 72 46)" fill="none" stroke="#C8462E" stroke-width="1.4"/>'),
  apple:
    '<path d="M60 34c-12-10-40-6-42 22-2 26 16 52 30 52 6 0 8-3 12-3s6 3 12 3c14 0 32-26 30-52-2-28-30-32-42-22z" fill="#C9433A"/>' +
    shade('M78 36c16 6 24 22 22 40-2 18-16 32-26 32 10-14 14-46 4-72z', 0.45) +
    '<path d="M60 34c0-10 2-16 6-22" stroke="#5E4220" stroke-width="4" stroke-linecap="round" fill="none"/>' +
    '<path d="M64 22c6-10 18-12 26-8-4 10-16 14-26 8z" fill="#4E9E6E"/>' +
    '<path d="M34 50c2-8 8-12 14-12" stroke="#F3B8A8" stroke-width="3" stroke-linecap="round" fill="none"/>' +
    mis('<path d="M60 34c-12-10-40-6-42 22-2 26 16 52 30 52" fill="none" stroke="#2F5DA8" stroke-width="1.4"/>'),
  egg:
    '<ellipse cx="50" cy="70" rx="24" ry="30" fill="#EFE3CB"/>' + shade('M60 44c14 10 18 34 8 50-6 6-14 6-14 6 12-16 12-40 6-56z', 0.35) +
    '<ellipse cx="80" cy="80" rx="22" ry="27" fill="#D9A97A"/>' + shade('M92 58c10 10 12 30 4 44-6 6-12 6-12 6 10-14 12-34 8-50z', 0.45) +
    '<path d="M36 56c2-8 8-12 12-12" stroke="#FBF5E8" stroke-width="3" stroke-linecap="round" fill="none"/>' +
    mis('<ellipse cx="80" cy="80" rx="22" ry="27" fill="none" stroke="#C8462E" stroke-width="1.4"/>'),
  bread:
    '<path d="M14 62c0-18 14-28 46-28s46 10 46 28c0 6-4 8-8 9v27H22V71c-4-1-8-3-8-9z" fill="#D49A54"/>' +
    shade('M22 76h76v22H22z', 0.4) +
    '<path d="M34 46l8 12M54 42l6 13M74 44l4 13M90 50l2 10" stroke="#F3D7A6" stroke-width="3" stroke-linecap="round"/>' +
    mis('<path d="M14 62c0-18 14-28 46-28s46 10 46 28" fill="none" stroke="#C8462E" stroke-width="1.5"/>'),
  bowl:
    '<path d="M12 56h96c0 26-20 44-48 44S12 82 12 56z" fill="#D9D2C1"/>' + shade('M70 58h38c0 22-14 38-36 42 10-10 16-26-2-42z', 0.38) +
    '<path d="M18 56c6-16 22-22 42-22s36 6 42 22z" fill="#E0674A"/>' +
    '<circle cx="42" cy="48" r="5" fill="#ECC24B"/><circle cx="62" cy="44" r="5" fill="#4E9E6E"/><circle cx="80" cy="50" r="4.5" fill="#ECC24B"/>' +
    '<path d="M40 104h40" stroke="#B5AD9A" stroke-width="6" stroke-linecap="round"/>' +
    mis('<path d="M12 56h96c0 26-20 44-48 44S12 82 12 56z" fill="none" stroke="#2F5DA8" stroke-width="1.4"/>'),
  jar:
    '<rect x="38" y="16" width="44" height="14" fill="#C8462E"/>' + shade('M66 16h16v14H66z', 0.4) +
    '<path d="M34 34c0-4 4-6 8-6h36c4 0 8 2 8 6v62c0 6-4 10-10 10H44c-6 0-10-4-10-10z" fill="#E6A44A"/>' +
    shade('M70 30h8c4 0 8 2 8 6v60c0 6-4 10-10 10h-6z', 0.42) +
    '<rect x="40" y="56" width="40" height="26" fill="#F1E8D6"/><path d="M46 69h28" stroke="#C8462E" stroke-width="3"/>' +
    mis('<rect x="34" y="28" width="52" height="78" rx="9" fill="none" stroke="#2F5DA8" stroke-width="1.4"/>'),
  bottle:
    '<rect x="51" y="8" width="18" height="12" fill="#2F7A57"/>' +
    '<path d="M50 20h20v12c10 6 14 14 14 24v46a8 8 0 0 1-8 8H44a8 8 0 0 1-8-8V56c0-10 4-18 14-24z" fill="#8EA6D2"/>' +
    shade('M70 30c10 6 14 14 14 26v46a8 8 0 0 1-8 8h-6z', 0.4) +
    '<rect x="40" y="60" width="40" height="30" fill="#F1E8D6"/><circle cx="60" cy="75" r="8" fill="#E0674A"/>' +
    mis('<path d="M50 20h20v12c10 6 14 14 14 24v46a8 8 0 0 1-8 8H44a8 8 0 0 1-8-8V56c0-10 4-18 14-24z" fill="none" stroke="#C8462E" stroke-width="1.4"/>'),
  // Not food: the sleeping sprout for the calm widget and the basket for Shopping mode.
  sprout:
    '<path d="M60 52V30" stroke="#2F7A57" stroke-width="5" stroke-linecap="round"/>' +
    '<path d="M60 34c0-14 12-20 24-18-2 14-12 20-24 18z" fill="#4E9E6E"/><path d="M60 38c0-12-10-18-20-16 2 12 10 18 20 16z" fill="#3D8C62"/>' +
    '<ellipse cx="60" cy="78" rx="34" ry="28" fill="#9FC9A8"/>' + shade('M74 54c14 8 22 26 12 42-6 8-16 10-24 10 14-14 20-34 12-52z', 0.4) +
    '<path d="M44 76q5 4 10 0M66 76q5 4 10 0" fill="none" stroke="#1C1A16" stroke-width="2.5" stroke-linecap="round"/>' +
    '<path d="M86 30h10l-10 10h10" fill="none" stroke="#2F5DA8" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>' +
    mis('<ellipse cx="60" cy="78" rx="34" ry="28" fill="none" stroke="#C8462E" stroke-width="1.4"/>'),
  basket:
    '<path d="M36 48c0-16 10-24 24-24s24 8 24 24" fill="none" stroke="#8A6A3A" stroke-width="6" stroke-linecap="round"/>' +
    '<path d="M16 48h88l-10 54H26z" fill="#E7B947"/>' + shade('M70 48h34l-10 54H66z', 0.42) +
    '<path d="M30 60h60M28 74h64M30 88h60" stroke="#C8962E" stroke-width="2.5"/>' +
    '<circle cx="44" cy="44" r="9" fill="#C9433A"/><path d="M62 30c4 6 4 14 0 20-4-6-4-14 0-20z" fill="#4E9E6E"/>' +
    mis('<path d="M16 48h88l-10 54H26z" fill="none" stroke="#2F5DA8" stroke-width="1.4"/>'),
};

// ---------- Play: cartoon characters with a hard drop shadow ----------
const INK = '#1A1446';
const face = (cx, cy) =>
  `<circle cx="${cx - 7}" cy="${cy}" r="3.2" fill="${INK}"/><circle cx="${cx + 7}" cy="${cy}" r="3.2" fill="${INK}"/>` +
  `<path d="M${cx - 6} ${cy + 7} q6 6 12 0" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`;
const play = (body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-3 -3 72 72" width="${SIZE}" height="${SIZE}"><defs>` +
  `<filter id="sh" x="-10%" y="-10%" width="130%" height="130%"><feDropShadow dx="2" dy="3.5" stdDeviation="0" flood-color="${INK}" flood-opacity="0.9"/></filter>` +
  `</defs><g filter="url(#sh)">${body}</g></svg>`;
const S = `stroke="${INK}" stroke-width="3" stroke-linejoin="round"`;

const PLAY = {
  cheese:
    `<path d="M6 44L46 14l12 14v16z" fill="#FFD23F" ${S}/><path d="M6 44h52v10H6z" fill="#FFC21A" ${S}/>` +
    '<circle cx="48" cy="24" r="3" fill="#E8A800"/><circle cx="20" cy="49" r="2.5" fill="#E8A800"/>' +
    `<circle cx="31" cy="34" r="3" fill="${INK}"/><circle cx="43" cy="34" r="3" fill="${INK}"/><path d="M31 42q6 -5 12 0" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`,
  carton:
    `<path d="M18 22l6-12h16l6 12v34H18z" fill="#fff" ${S}/><path d="M18 22h28" stroke="${INK}" stroke-width="3"/>` +
    `<rect x="18" y="44" width="28" height="12" fill="#2B59FF" ${S}/>` + face(32, 31),
  banana:
    `<path d="M10 18c6 26 30 38 46 26 2-2 0-5-3-4-14 5-30-6-34-24-1-4-10-3-9 2z" fill="#FFF3B0" ${S}/>` +
    `<path d="M12 14l-3-6 6 1" fill="#6B4E16" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/>` + face(32, 34),
  orange:
    `<circle cx="32" cy="36" r="22" fill="#FFB547" ${S}/><path d="M32 14c2-6 8-8 12-7-1 5-6 8-12 7z" fill="#5CC46B" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/>` +
    face(32, 34),
  tub:
    `<path d="M12 24l4 28c1 4 7 6 16 6s15-2 16-6l4-28z" fill="#fff" ${S}/><path d="M13.5 34h37l-1.5 9h-34z" fill="#2B59FF" stroke="${INK}" stroke-width="2.5"/>` +
    `<ellipse cx="32" cy="24" rx="21" ry="7" fill="#fff" ${S}/>` + face(32, 48),
  spinach:
    `<path d="M32 60C14 54 6 34 16 14c14 4 22 22 16 46z" fill="#3FAE55" ${S}/><path d="M32 60c16-6 24-24 18-44-14 2-22 22-18 44z" fill="#5CC46B" ${S}/>` +
    face(36, 38),
  chicken:
    `<path d="M26 40L14 52" stroke="${INK}" stroke-width="9" stroke-linecap="round"/><path d="M26 40L14 52" stroke="#FFF3E0" stroke-width="4" stroke-linecap="round"/>` +
    `<circle cx="11" cy="50" r="5" fill="#FFF3E0" stroke="${INK}" stroke-width="2.5"/><circle cx="16" cy="56" r="5" fill="#FFF3E0" stroke="${INK}" stroke-width="2.5"/>` +
    `<ellipse cx="38" cy="26" rx="20" ry="17" transform="rotate(-35 38 26)" fill="#E8964A" ${S}/>` + face(39, 25),
  apple:
    `<path d="M32 18c-8-6-24-3-24 14 0 14 9 26 17 26 3 0 5-2 7-2s4 2 7 2c8 0 17-12 17-26 0-17-16-20-24-14z" fill="#FF6B57" ${S}/>` +
    `<path d="M32 18c0-6 1-9 4-12" stroke="${INK}" stroke-width="3" stroke-linecap="round" fill="none"/><path d="M35 10c4-5 10-6 14-4-2 5-9 7-14 4z" fill="#5CC46B" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/>` +
    face(32, 36),
  egg:
    `<ellipse cx="32" cy="34" rx="18" ry="23" fill="#FFF7E8" ${S}/><path d="M20 26c2-5 5-8 9-9" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round" fill="none"/>` +
    face(32, 36),
  bread:
    `<path d="M6 30c0-12 10-18 26-18s26 6 26 18c0 4-3 5-5 6v20H11V36c-2-1-5-2-5-6z" fill="#F2B866" ${S}/>` +
    '<path d="M18 22l3 5M30 19l2 6M42 21l1 5" stroke="#FFE0A8" stroke-width="2.5" stroke-linecap="round"/>' + face(32, 40),
  bowl:
    `<path d="M6 30h52c0 14-11 24-26 24S6 44 6 30z" fill="#C2D3FF" ${S}/><path d="M10 30c3-9 12-13 22-13s19 4 22 13z" fill="#FF9F1C" ${S}/>` +
    '<circle cx="22" cy="24" r="3" fill="#FFD23F"/><circle cx="34" cy="21" r="3" fill="#5CC46B"/><circle cx="44" cy="25" r="2.5" fill="#FFD23F"/>' + face(32, 40),
  jar:
    `<rect x="18" y="6" width="28" height="9" rx="2" fill="#FF6B57" ${S}/><rect x="14" y="15" width="36" height="43" rx="8" fill="#FF9F1C" ${S}/>` +
    `<rect x="19" y="28" width="26" height="20" rx="3" fill="#FFF7E8" stroke="${INK}" stroke-width="2.5"/>` + face(32, 36),
  bottle:
    `<rect x="26" y="4" width="12" height="8" rx="2" fill="#3DDC84" ${S}/><path d="M26 12h12v7c6 4 9 9 9 15v20a5 5 0 0 1-5 5H22a5 5 0 0 1-5-5V34c0-6 3-11 9-15z" fill="#8B5CF6" ${S}/>` +
    `<rect x="20" y="34" width="24" height="16" rx="3" fill="#FFF7E8" stroke="${INK}" stroke-width="2.5"/>` + face(32, 41),
  basket:
    `<path d="M20 26c0-9 5-14 12-14s12 5 12 14" fill="none" stroke="${INK}" stroke-width="3.5" stroke-linecap="round"/>` +
    `<path d="M7 26h50l-6 30H13z" fill="#FFD23F" ${S}/><path d="M12 38h40" stroke="${INK}" stroke-width="2.5"/>` +
    `<circle cx="22" cy="22" r="6" fill="#FF6B57" ${S}/>` + face(32, 46),
  sprout:
    `<path d="M32 22v-10" stroke="${INK}" stroke-width="3.5" stroke-linecap="round"/><path d="M32 14c0-8 8-11 14-10-1 8-8 11-14 10z" fill="#5CC46B" ${S}/>` +
    `<ellipse cx="32" cy="40" rx="21" ry="18" fill="#5CC46B" ${S}/><circle cx="24" cy="38" r="3.5" fill="${INK}"/><circle cx="40" cy="38" r="3.5" fill="${INK}"/>` +
    `<path d="M26 46q6 5 12 0" fill="none" stroke="${INK}" stroke-width="3.5" stroke-linecap="round"/>`,
};

const outRoot = path.join(root, 'assets', 'theme-art');
fs.rmSync(outRoot, { recursive: true, force: true });
const manifest = {};
for (const [theme, set, wrap] of [['paper', PAPER, riso], ['play', PLAY, play]]) {
  fs.mkdirSync(path.join(outRoot, theme), { recursive: true });
  manifest[theme] = Object.keys(set);
  for (const [key, body] of Object.entries(set)) {
    const png = new Resvg(wrap(body), { fitTo: { mode: 'width', value: SIZE } }).render().asPng();
    fs.writeFileSync(path.join(outRoot, theme, `${key}.png`), png);
  }
}

const lines = [
  '// Generated by scripts/theme-art/build.mjs — do not edit. Run `npm run theme-art:export` instead.',
  '',
];
for (const [theme, keys] of Object.entries(manifest)) {
  lines.push(`export const ${theme.toUpperCase()}_ART: Record<string, number> = {`);
  for (const key of keys) lines.push(`  ${key}: require('../../assets/theme-art/${theme}/${key}.png'),`);
  lines.push('};', '');
}
fs.writeFileSync(path.join(root, 'src/assets/themeArtPngs.ts'), lines.join('\n'));
console.log(`Wrote ${Object.values(manifest).flat().length} pictures to assets/theme-art`);

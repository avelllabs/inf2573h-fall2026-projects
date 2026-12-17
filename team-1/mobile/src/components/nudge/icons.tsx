import React from 'react';
import { SvgXml } from 'react-native-svg';

import { activeTheme } from '@/theme/active';
import { colors } from '@/theme/colors';

// Small pixel icons for banners and widgets. Drawn on a tiny grid with crisp edges, like the food sprites.
const svg = (w: number, h: number, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" shape-rendering="crispEdges">${body}</svg>`;

const INK = '#2B2B3A';
const ICONS = {
  basket: svg(14, 12, `<path fill="${INK}" d="M4 0h6v1H4zM4 1h1v2H4zM9 1h1v2H9zM0 3h14v2H0z"/><rect x="1.5" y="5.5" width="11" height="5" fill="#FFD447" stroke="${INK}"/>`),
  house: svg(16, 14,
    `<path fill="${INK}" d="M7 0h2v1H7zM6 1h4v1H6zM5 2h6v1H5zM4 3h8v1H4zM3 4h10v1H3zM2 5h12v1H2z"/>` +
    `<path fill="#F2545B" d="M7 1h2v1H7zM6 2h4v1H6zM5 3h6v1H5zM4 4h8v1H4z"/>` +
    `<rect x="3.5" y="6.5" width="9" height="6" fill="#FFF1D6" stroke="${INK}"/><rect x="7.5" y="8.5" width="2" height="4" fill="#FFBD71" stroke="${INK}"/>`),
  receipt: svg(10, 14, `<rect x="0.5" y="0.5" width="9" height="13" fill="#FFFFFF" stroke="${INK}"/><path fill="${INK}" d="M2 3h6v1H2zM2 5h6v1H2zM2 7h6v1H2zM2 9h4v1H2z"/>`),
  tick: svg(12, 10, `<path fill="#FFFFFF" d="M0 5h2v2H0zM2 7h2v2H2zM4 5h2v2H4zM6 3h2v2H6zM8 1h2v2H8z"/>`),
} as const;

export type IconName = keyof typeof ICONS;

export function PixelIcon({ name, width, color }: { name: IconName; width: number; color?: string }) {
  const [w, h] = { basket: [14, 12], house: [16, 14], receipt: [10, 14], tick: [12, 10] }[name];
  let xml: string = color ? ICONS[name].replace(/#FFFFFF/g, color) : ICONS[name];
  // On a dark theme the ink outline would vanish, so it takes the theme's (light) ink instead.
  if (activeTheme().dark) xml = xml.split(INK).join(colors.ink);
  return <SvgXml xml={xml} width={width} height={(width * h) / w} />;
}

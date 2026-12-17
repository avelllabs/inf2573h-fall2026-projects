import React from 'react';
import Svg, { Rect } from 'react-native-svg';

import { colors } from '@/theme/colors';
import { themedConst } from '@/theme/theme';

// 8×10 pixel flame for the streak badge: ink outline, red edge, orange body, pale core.
const GRID = [
  '...K....',
  '..KRK...',
  '..KRRK.K',
  '.KRORKRK',
  '.KROORRK',
  'KROYOORK',
  'KROYYORK',
  'KROYYORK',
  '.KROORK.',
  '..KKKK..',
];

const FILL: Record<string, string> = themedConst(() => ({
  K: colors.ink,
  R: colors.red,
  O: colors.orange,
  Y: '#FFF3C4',
}));

// Cells overlap slightly so no hairline seams show between pixels.
export function PixelFlame({ size = 15 }: { size?: number }) {
  return (
    <Svg width={(size * 8) / 10} height={size} viewBox="0 0 8 10">
      {GRID.flatMap((row, y) =>
        [...row].map((cell, x) => (FILL[cell] ? <Rect key={`${x}-${y}`} x={x} y={y} width={1.04} height={1.04} fill={FILL[cell]} /> : null))
      )}
    </Svg>
  );
}

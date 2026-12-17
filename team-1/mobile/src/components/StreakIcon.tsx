import React from 'react';
import Svg, { Path } from 'react-native-svg';

import { PixelFlame } from '@/components/PixelFlame';
import { colors } from '@/theme/colors';
import { isPaper, type Theme } from '@/theme/theme';

const FLAME = 'M12 3c3 4 6 6.5 6 11a6 6 0 0 1-12 0c0-2.5 1.2-4.2 3-6 .5 2 1.5 3 3 3-1-3 0-5.5 0-8z';

// The streak flame in each theme's icon style: pixel sprite, thin line (Paper), or a chunky
// outlined flame (Play).
export function StreakIcon({ theme, size = 15 }: { theme: Theme; size?: number }) {
  if (theme.id === 'pixel') return <PixelFlame size={size} />;
  if (isPaper(theme)) {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Path d={FLAME} stroke={colors.red} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      </Svg>
    );
  }
  return (
    <Svg width={size + 3} height={size + 3} viewBox="0 0 24 24">
      <Path d={FLAME} fill={colors.orange} stroke={colors.ink} strokeWidth={2.4} strokeLinejoin="round" />
    </Svg>
  );
}

import { PAPER_ART, PLAY_ART } from '@/assets/themeArtPngs';
import { SPRITE_PNGS } from '@/assets/spritePngs';
import { spriteKeyFor } from '@/components/PixelFoodArt';
import { themeArtKey } from '@/lib/themeArt';
import type { ThemeId } from '@/theme/themes';
import type { FoodCategory } from '@/types/fridge';

// Which picture file a widget or notification uses for a food, in the app theme's art style: pixel
// sprites, Paper riso prints or Play characters. Keys are file names, prefixed per theme so the files
// of different themes never overwrite each other in the shared widget folder.
export interface ThemeArtFiles {
  keyOf: (food: { category: FoodCategory; name: string }) => string;
  sproutAsleep: string;
  basket: string;
  source: (key: string) => number | undefined;
}

function prefixed(prefix: 'paper' | 'play', art: Record<string, number>): ThemeArtFiles {
  return {
    keyOf: (food) => `${prefix}-${themeArtKey(food.category, food.name)}`,
    sproutAsleep: `${prefix}-sprout`,
    basket: `${prefix}-basket`,
    source: (key) => (key.startsWith(`${prefix}-`) ? art[key.slice(prefix.length + 1)] : undefined),
  };
}

const PIXEL: ThemeArtFiles = {
  keyOf: (food) => spriteKeyFor(food.category, food.name),
  sproutAsleep: 'sprout_asleep',
  basket: 'basket',
  source: (key) => SPRITE_PNGS[key],
};

export function themeArtFiles(theme: ThemeId): ThemeArtFiles {
  if (theme === 'paper' || theme === 'paperDark') return prefixed('paper', PAPER_ART);
  if (theme === 'play') return prefixed('play', PLAY_ART);
  return PIXEL;
}

// The active theme's palette. Reading colors.ink gives the current theme's ink, so read it at render
// time (in a component or a themedStyles factory), never once at module load.
// The original pixel-art values live in themes.ts.
import { activeTheme } from './active';
import type { Palette } from './themes';

export type { Palette } from './themes';

export const colors: Palette = new Proxy({} as Palette, {
  get: (_, key) => activeTheme().colors[key as keyof Palette],
  has: (_, key) => key in activeTheme().colors,
  ownKeys: () => Reflect.ownKeys(activeTheme().colors),
  getOwnPropertyDescriptor: (_, key) => Reflect.getOwnPropertyDescriptor(activeTheme().colors, key),
});

export type FreshnessStatus = 'fresh' | 'expiring' | 'expired';

export const freshnessColor: Record<FreshnessStatus, { fg: string; bg: string }> = {
  get fresh() {
    return { fg: colors.fresh, bg: colors.freshBg };
  },
  get expiring() {
    return { fg: colors.expiring, bg: colors.expiringBg };
  },
  get expired() {
    return { fg: colors.expired, bg: colors.expiredBg };
  },
};

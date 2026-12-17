// Theme lookups that work outside React and without React Native, so plain modules (and tests) can use them.
import { useSettingsStore } from '@/store/settingsStore';

import { THEMES, type Theme, type ThemeId } from './themes';

// The theme in use right now. Safe outside React (stylesheets, module code).
export function activeTheme(): Theme {
  return THEMES[useSettingsStore.getState().themeId] ?? THEMES.paper;
}

// A module-level lookup table built from theme colours (tones, badge fills). Rebuilt per theme like
// themedStyles, so `TABLE.key` always reads the active theme.
export function themedConst<T extends object>(factory: () => T): T {
  const cache = new Map<ThemeId, T>();
  const current = (): T => {
    const id = activeTheme().id;
    let value = cache.get(id);
    if (!value) {
      value = factory();
      cache.set(id, value);
    }
    return value;
  };
  const target = (Array.isArray(factory()) ? [] : {}) as T;
  return new Proxy(target, {
    get: (_, key) => Reflect.get(current(), key),
    has: (_, key) => key in current(),
    ownKeys: () => Reflect.ownKeys(current()),
    getOwnPropertyDescriptor: (_, key) => {
      const d = Reflect.getOwnPropertyDescriptor(current(), key);
      return d ? { ...d, configurable: true } : d;
    },
  });
}


// A colour that is hard-coded in the pixel design: Pixel keeps it exactly, other themes use `other`.
export function pixelOr(hex: string, other: string): string {
  return activeTheme().id === 'pixel' ? hex : other;
}

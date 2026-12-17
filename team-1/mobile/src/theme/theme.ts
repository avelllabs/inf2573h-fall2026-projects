import { StyleSheet } from 'react-native';

import { useSettingsStore } from '@/store/settingsStore';

import { activeTheme } from './active';
import { adaptSheet, adaptStyle } from './adapt';
import { THEMES, type Theme, type ThemeId } from './themes';

export { activeTheme, pixelOr, themedConst } from './active';
export { THEMES, THEME_ORDER, type Theme, type ThemeId } from './themes';

// The theme in use, and a re-render whenever it changes. Every screen calls this once at the top so
// the whole screen redraws in the new theme without losing its state.
export function useTheme(): Theme {
  const id = useSettingsStore((s) => s.themeId);
  return THEMES[id] ?? THEMES.paper;
}

export function isPaper(theme: Theme): boolean {
  return theme.id === 'paper' || theme.id === 'paperDark';
}

// Drop-in for StyleSheet.create that rebuilds the sheet for the active theme. The factory runs once
// per theme (colors read inside it come from that theme) and the result is cached.
export function themedStyles<T extends StyleSheet.NamedStyles<T>>(factory: () => T): T {
  const cache = new Map<ThemeId, T>();
  const current = (): T => {
    const theme = activeTheme();
    let sheet = cache.get(theme.id);
    if (!sheet) {
      sheet = StyleSheet.create(adaptSheet(factory() as Record<string, object>, theme) as T);
      cache.set(theme.id, sheet);
    }
    return sheet;
  };
  return new Proxy({} as T, {
    get: (_, key) => current()[key as keyof T],
    has: (_, key) => key in current(),
    ownKeys: () => Reflect.ownKeys(current()),
    getOwnPropertyDescriptor: (_, key) => Reflect.getOwnPropertyDescriptor(current(), key),
  });
}

// For the odd inline style that uses the pixel fonts: adapts it to the active theme.
export function themed<S extends object>(style: S): S {
  return adaptStyle(style, activeTheme());
}

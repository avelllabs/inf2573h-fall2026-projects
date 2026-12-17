// Exact values from the Paper and Paper Dark designs (FridgePal Theme Options artifact, .t-neo).
// The generic adapter in adapt.ts rounds every line to 1 or 2px and scales the pixel fonts, which is
// close but not the design; screens use these for the parts the design draws precisely.
import { StyleSheet } from 'react-native';

import { activeTheme, themedConst } from './active';
import type { ThemeId } from './themes';

export const PRINT = themedConst(() =>
  activeTheme().id === 'paperDark'
    ? { paper: '#141414', ink: '#EDEDED', ink2: '#B4B4B4', ink3: '#7A7A7A', rule: '#EDEDED', hair: 'rgba(237,237,237,0.18)', accent: '#4D8DFF', onAccent: '#FFFFFF' }
    : { paper: '#FFFFFF', ink: '#141414', ink2: '#464646', ink3: '#8A8A8A', rule: '#141414', hair: 'rgba(20,20,20,0.18)', accent: '#D9261C', onAccent: '#FFFFFF' }
);

export const PRINT_FONTS = {
  serif: 'InstrumentSerif_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
};

// CSS letter-spacing in em, as React Native points.
export const em = (value: number, fontSize: number) => Math.round(value * fontSize * 100) / 100;

// Like themedStyles, but the values are used exactly as written (no font or line adaptation).
export function exactStyles<T extends StyleSheet.NamedStyles<T>>(factory: () => T): T {
  const cache = new Map<ThemeId, T>();
  const current = (): T => {
    const id = activeTheme().id;
    let sheet = cache.get(id);
    if (!sheet) {
      sheet = StyleSheet.create(factory());
      cache.set(id, sheet);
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

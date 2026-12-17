import * as Haptics from 'expo-haptics';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Tappable } from '@/components/Tappable';
import { posthog } from '@/lib/posthog';
import { useSettingsStore } from '@/store/settingsStore';
import { colors } from '@/theme/colors';
import { fonts } from '@/theme/fonts';
import { THEME_ORDER, THEMES, themedStyles, type Theme, useTheme } from '@/theme/theme';

// Four cards, each drawn in its own theme, so you can see a look before picking it. Switching is
// instant and only changes how the app looks; the fridge and everything else stay as they are.
export function ThemePicker() {
  const active = useTheme();
  const setThemeId = useSettingsStore((s) => s.setThemeId);

  function pick(theme: Theme) {
    if (theme.id === active.id) return;
    Haptics.selectionAsync();
    setThemeId(theme.id);
    posthog?.capture('theme_changed', { theme: theme.id, from: active.id });
  }

  return (
    <View style={styles.grid} accessibilityRole="radiogroup" accessibilityLabel="App theme">
      {THEME_ORDER.map((id) => {
        const theme = THEMES[id];
        const on = id === active.id;
        const c = theme.colors;
        return (
          <Tappable
            key={id}
            style={[styles.card, on && styles.cardOn]}
            onPress={() => pick(theme)}
            scaleTo={0.97}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={`${theme.name}. ${theme.blurb}`}
          >
            <View style={[preview.face, { backgroundColor: c.background, borderColor: c.ink, borderRadius: theme.lines === 'rule' ? 0 : theme.lines === 'chunky' ? 16 : 4 }]}>
              <Text style={[preview.title, { color: c.ink, fontFamily: theme.fonts.display, fontSize: 13 * theme.fonts.displayScale }]} numberOfLines={1}>
                Fridge
              </Text>
              <View style={preview.swatches}>
                {theme.swatches.map((hex) => (
                  <View key={hex} style={[preview.swatch, { backgroundColor: hex, borderColor: c.ink, borderRadius: theme.lines === 'chunky' ? 8 : 0 }]} />
                ))}
              </View>
            </View>
            <View style={styles.meta}>
              <Text style={styles.name}>{theme.name}</Text>
              <Text style={styles.blurb}>{theme.blurb}</Text>
            </View>
            {on ? (
              <View style={styles.check}>
                <Text style={styles.checkText}>✓</Text>
              </View>
            ) : null}
          </Tappable>
        );
      })}
    </View>
  );
}

// The preview faces show each theme's own colours, so they don't follow the active theme.
const preview = StyleSheet.create({
  face: {
    height: 74,
    padding: 10,
    justifyContent: 'space-between',
    borderWidth: 1.5,
  },
  title: {
    letterSpacing: 0,
  },
  swatches: {
    flexDirection: 'row',
    gap: 4,
  },
  swatch: {
    width: 16,
    height: 16,
    borderWidth: 1,
  },
});

const styles = themedStyles(() => ({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  card: {
    width: '48%',
    flexGrow: 1,
    gap: 8,
    padding: 8,
    backgroundColor: colors.white,
    borderWidth: 2,
    borderColor: colors.shelf,
  },
  cardOn: {
    borderColor: colors.ink,
  },
  meta: {
    gap: 2,
    paddingHorizontal: 2,
  },
  name: {
    fontFamily: fonts.pixel,
    fontSize: 8,
    color: colors.ink,
  },
  blurb: {
    fontFamily: fonts.hand,
    fontSize: 17,
    lineHeight: 17,
    color: colors.inkMuted,
  },
  check: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.ink,
  },
  checkText: {
    color: colors.background,
    fontSize: 13,
    fontWeight: '700',
  },
}));

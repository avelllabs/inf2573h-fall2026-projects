import React from 'react';
import { Text, View } from 'react-native';

import { widgetSkin } from '@/lib/widgetSkin';
import { colors } from '@/theme/colors';
import { fonts } from '@/theme/fonts';
import { themedStyles, useTheme } from '@/theme/theme';

// Standard iPhone widget sizes in points (6.1-inch screens).
export const WIDGET_SIZE = {
  small: { width: 158, height: 158 },
  medium: { width: 338, height: 158 },
  large: { width: 338, height: 354 },
} as const;
export type WidgetSize = keyof typeof WIDGET_SIZE;

export type WidgetTint = 'cream' | 'pink' | 'sky' | 'butter' | 'fridge' | 'shopOn';

// A widget has no buttons: tapping it opens the app. So this is only a frame and a label, drawn in the
// app theme's widget look (lib/widgetSkin.ts), the same look the real home-screen widgets get.
export function WidgetFrame({ size, tint = 'cream', label, right, children }: {
  size: WidgetSize;
  tint?: WidgetTint;
  label: string;
  right?: React.ReactNode;
  children?: React.ReactNode;
}) {
  const skin = widgetSkin(useTheme().id);
  const card = skin.tints[tint];
  // Where the frame colour is the card colour (Paper), a hairline shows the widget's edge in the preview.
  const framed = skin.frame !== card;
  return (
    <View
      style={[styles.outer, WIDGET_SIZE[size], { backgroundColor: skin.frame, padding: framed ? 3 : 0, borderRadius: framed ? Math.max(skin.cardRadius, 4) + 3 : 22, borderWidth: framed ? 0 : 1, borderColor: colors.shelf }]}
      accessibilityLabel={`${label} widget`}
    >
      <View style={[styles.frame, { backgroundColor: card, borderRadius: framed ? Math.max(skin.cardRadius, 4) : 22 }]}>
        <View style={[styles.label, skin.rule > 0 && { borderBottomWidth: skin.rule, borderBottomColor: skin.ink, paddingBottom: 5 }]}>
          <Text style={styles.labelText}>{label}</Text>
          {right}
        </View>
        {children}
      </View>
    </View>
  );
}

const styles = themedStyles(() => ({
  outer: { borderRadius: 24, overflow: 'hidden' },
  frame: { flex: 1, paddingHorizontal: 12, paddingVertical: 11, gap: 4, overflow: 'hidden' },
  label: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 14 },
  labelText: { fontFamily: fonts.pixel, fontSize: 7, letterSpacing: 1.5, color: colors.ink },
}));

import React from 'react';
import { StyleProp, StyleSheet, Text, TextStyle } from 'react-native';

import { fonts } from '@/theme/fonts';
import { themed } from '@/theme/theme';

// The terminal-style font draws "~" like an "N" at small sizes, and the tilde is what tells you a date
// is an estimate. So the tilde alone is drawn in the pixel font.
export function EstimateText({ text, style, numberOfLines }: { text: string; style?: StyleProp<TextStyle>; numberOfLines?: number }) {
  const size = StyleSheet.flatten(style)?.fontSize ?? 19;
  const parts = text.split('~');
  return (
    <Text style={style} numberOfLines={numberOfLines}>
      {parts.map((part, i) => (
        <React.Fragment key={i}>
          {i > 0 ? <Text style={themed({ fontFamily: fonts.pixel, fontSize: Math.round(size * 0.6) })}>~</Text> : null}
          {part}
        </React.Fragment>
      ))}
    </Text>
  );
}

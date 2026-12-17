import React from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useAppTheme } from '../theme';

/** The Fold monogram: one continuous f with a quiet overlapping ribbon. */
export function FoldGlyph({ color }: { color: string }) {
  return <>
    <Path d="M25.7 3.8C19.2.1 14.5 4.8 12.5 11.1L8.9 23c-1.1 3.8-3.1 5.3-6.2 3.8 3.9 5.9 9.2 2.6 11.1-3.7l3.6-12.2c1.2-4 3.7-6.8 8.3-7.1Z" fill={color} stroke="none" />
    <Path d="M8.3 15.1c4.7-2.5 9.5-2.3 14 .1l-2 4.2c-4.3-2.5-8.7-2.5-13.3-.1Z" fill={color} stroke="none" opacity={0.83} />
  </>;
}
export function FormMark({ size = 30, color }: { size?: number; color?: string }) {
  const { colors } = useAppTheme();
  return <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><Svg width={size} height={size} viewBox="0 0 32 32" focusable={false}><FoldGlyph color={color ?? colors.accent} /></Svg></View>;
}

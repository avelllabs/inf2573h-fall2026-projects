import React from 'react';
import { View } from 'react-native';
import { useAppTheme } from '../theme';
import type { CompanionAppearance } from '../lib/coach-appearance';
import { FormMark } from './FormMark';

/** ForMe shares Forme's Fold. Legacy presentation props remain accepted by older callers. */
export function CoachAvatar({ size = 42 }: { size?: number; appearance?: CompanionAppearance; expression?: 'calm' | 'focused' | 'happy' }) {
  const { colors } = useAppTheme();
  return <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: size, height: size, borderRadius: size * 0.32, backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center' }}><FormMark size={size * 0.79} color={colors.accent} /></View>;
}

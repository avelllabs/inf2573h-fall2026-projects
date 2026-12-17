import React from 'react';
import { StyleSheet, View } from 'react-native';
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import { useAppleDesign } from '../lib/apple-design';
import { useThemeStyles, type AppColors } from '../theme';
import type { LiquidGlassSurfaceProps } from './LiquidGlassSurface';

function available() {
  try { return isGlassEffectAPIAvailable() && isLiquidGlassAvailable(); } catch { return false; }
}
const supportsGlass = available();

export function LiquidGlassSurface({ children, style, contentStyle, isInteractive = false, ...props }: LiquidGlassSurfaceProps) {
 const material = useThemeStyles(createMaterialStyles);

  const { reducedTransparency, reducedMotion, highContrast } = useAppleDesign();
  const opaque = reducedTransparency || highContrast;
  // Retain the same native view when accessibility changes so its input children keep focus.
  if (supportsGlass) return <GlassView {...props} style={[style, opaque ? material.opaque : material.native]}
    glassEffectStyle={opaque ? 'none' : 'regular'} isInteractive={isInteractive && !opaque && !reducedMotion}>
    <View style={contentStyle}>{children}</View>
  </GlassView>;
  return <View {...props} style={[style, material.opaque]}><View style={contentStyle}>{children}</View></View>;
}
const createMaterialStyles = (colors: AppColors) => StyleSheet.create({
  native: { backgroundColor: 'transparent', borderWidth: 0 },
  opaque: { backgroundColor: colors.card, borderColor: colors.muted, borderWidth: 1 },
});

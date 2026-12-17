import React from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';
import { useAppleDesign } from '../lib/apple-design';
import { useAppTheme, useThemeStyles, type AppColors } from '../theme';

export type LiquidGlassSurfaceProps = ViewProps & { contentStyle?: StyleProp<ViewStyle>; isInteractive?: boolean };

// Browser approximation for Device Studio; native iOS resolves the .ios implementation.
export function LiquidGlassSurface({ children, style, contentStyle, isInteractive: _interactive, ...props }: LiquidGlassSurfaceProps) {
 const surface = useThemeStyles(createSurfaceStyles);
 const {scheme}=useAppTheme();

  const { isAppleDesign, reducedTransparency, highContrast } = useAppleDesign();
  const glass = isAppleDesign && !reducedTransparency && !highContrast;
  return <View {...props} style={[style, isAppleDesign && surface.base, isAppleDesign && (!glass ? surface.opaque : Platform.OS === 'web' ? [webMaterial,scheme==='dark'&&darkMaterial] : surface.opaque)]}>
    <View style={contentStyle}>{children}</View>
  </View>;
}
const createSurfaceStyles = (colors: AppColors) => StyleSheet.create({
  base: { borderWidth: 1, borderColor: 'rgba(98,112,127,0.18)' },
  opaque: { backgroundColor: colors.card, borderColor: colors.muted },
});
const webMaterial = {
  backgroundColor: 'rgba(255,255,255,0.76)',
  backgroundImage: 'linear-gradient(145deg,rgba(255,255,255,0.72),rgba(255,255,255,0.08) 48%,rgba(227,235,243,0.26))',
  backdropFilter: 'blur(24px) saturate(1.35)',
  WebkitBackdropFilter: 'blur(24px) saturate(1.35)',
  boxShadow: '0 5px 20px rgba(31,48,67,0.10), inset 0 1px 0 rgba(255,255,255,0.95), inset 0 -1px 0 rgba(70,94,120,0.08)',
} as ViewStyle;
const darkMaterial={backgroundColor:'rgba(28,40,51,0.82)',backgroundImage:'linear-gradient(145deg,rgba(95,121,144,0.22),rgba(18,28,38,0.08) 48%,rgba(27,41,55,0.36))',boxShadow:'0 5px 20px rgba(0,0,0,0.28), inset 0 1px 0 rgba(228,239,250,0.12)'} as ViewStyle;

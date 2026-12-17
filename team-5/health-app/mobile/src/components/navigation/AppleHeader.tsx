import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useI18n } from '../../lib/i18n';
import { useAppTheme, useThemeStyles, type AppColors } from '../../theme';
import { LiquidGlassSurface } from '../LiquidGlassSurface';
import { NavigationSymbol } from './NavigationSymbol';

export function AppleHeader() {
 const { colors } = useAppTheme();
 const header = useThemeStyles(createHeaderStyles);

  const { t } = useI18n();
  return <View style={header.row}>
    <View style={header.brand}><Text style={header.wordmark}>Forme</Text><Text style={header.tagline}>{t('shaped around you', '以你的节奏')}</Text></View>
    <LiquidGlassSurface isInteractive style={header.profile} testID="apple-preferences-control">
      <Pressable accessibilityRole="button" accessibilityLabel={t('Preferences', '偏好设置')} onPress={() => router.navigate('/preferences')} style={header.profileButton}>
        <NavigationSymbol name="person" size={20} color={colors.accent} />
      </Pressable>
    </LiquidGlassSurface>
  </View>;
}
const createHeaderStyles = (colors: AppColors) => StyleSheet.create({
  row: { width: '100%', maxWidth: 1040, alignSelf: 'center', minHeight: 60, paddingHorizontal: 20, paddingVertical: 7, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16 },
  brand: { flexDirection: 'row', alignItems: 'center', flexShrink: 1, gap: 10 },
  wordmark: { fontSize: 28, letterSpacing: -1.4, fontWeight: '700', color: colors.ink },
  tagline: { fontSize: 11, color: colors.muted, flexShrink: 1 },
  profile: { borderRadius: 23 },
  profileButton: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});

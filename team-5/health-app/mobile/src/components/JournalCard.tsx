import React from 'react';
import { Text, View } from 'react-native';
import { useI18n } from '../lib/i18n';
import { typography, useAppTheme } from '../theme';
import { MotionPressable } from './MotionPressable';
import { NavigationSymbol } from './navigation/NavigationSymbol';

/** Shared entry surface; the parent retains navigation or inline disclosure. */
export function JournalCard({ onPress, expanded }: { onPress: () => void; expanded?: boolean }) {
  const { colors, styles } = useAppTheme(); const { t } = useI18n();
  return <MotionPressable testID="journal-card" accessibilityRole="button" accessibilityLabel={t('Open Journal', '打开日志')} accessibilityState={expanded === undefined ? undefined : { expanded }} onPress={onPress} style={[styles.card, { minHeight: 112, flexDirection: 'row', alignItems: 'center', gap: 16 }]}>
    <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: 44, height: 52, borderRadius: 14, backgroundColor: colors.surfaceContainer, alignItems: 'center', justifyContent: 'center' }}><NavigationSymbol name="journal" color={colors.accent} size={26}/></View>
    <View style={{ flex: 1, minWidth: 0, gap: 5 }}><Text style={{ fontFamily: typography.display, fontWeight: '700', fontSize: 24, lineHeight: 30, color: colors.ink }}>Journal</Text><Text style={styles.footnote}>{t('Your movements, sets & weights', '你的动作、组数与重量')}</Text></View>
    <NavigationSymbol name={expanded === undefined ? 'chevronRight' : expanded ? 'minus' : 'plus'} color={colors.muted} size={20}/>
  </MotionPressable>;
}

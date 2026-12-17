import React from 'react';
import { Text, View } from 'react-native';
import { useAppTheme } from '../theme';
import { MotionPressable } from './MotionPressable';
import { NavigationSymbol, type NavigationSymbolName } from './navigation/NavigationSymbol';

export const accountCategories = [
  { id: 'you', title: 'You & your goals', detail: 'Profile · training preferences', icon: 'person' },
  { id: 'health', title: 'Health & devices', detail: 'Body records · connections', icon: 'train' },
  { id: 'app', title: 'App preferences', detail: 'Appearance · reminders · ForMe', icon: 'today' },
  { id: 'privacy', title: 'Privacy & account', detail: 'Consent · account controls', icon: 'journal' },
  { id: 'help', title: 'Help & legal', detail: 'How Forme works · terms', icon: 'chat' },
] as const;
export type AccountCategory = typeof accountCategories[number]['id'];
export function AccountCategories({ onOpen }: { onOpen: (category: AccountCategory) => void }) {
  const { colors, styles } = useAppTheme();
  return <View style={{ gap: 12 }}>{accountCategories.map(category => <MotionPressable key={category.id} accessibilityRole="button" onPress={() => onOpen(category.id)} style={[styles.card, { minHeight: 82, flexDirection: 'row', alignItems: 'center', gap: 14, padding: 18 }]}>
    <NavigationSymbol name={category.icon as NavigationSymbolName} color={colors.accent} size={24}/>
    <View style={{ flex: 1, gap: 5 }}><Text style={styles.label}>{category.title}</Text><Text style={styles.footnote}>{category.detail}</Text></View>
    <NavigationSymbol name="chevronRight" color={colors.muted} size={18}/>
  </MotionPressable>)}</View>;
}

import React from 'react';
import { Platform, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { useAppTheme } from '../../theme';
import { useAppleDesign } from '../../lib/apple-design';
import { MotionPressable } from '../MotionPressable';
import { NavigationSymbol, type NavigationSymbolName } from './NavigationSymbol';
import { FormMark } from '../FormMark';

export const formeTabs = [
  { name: 'today', label: 'Today', href: '/today', icon: 'today' },
  { name: 'meals', label: 'Meals', href: '/meals', icon: 'meals' },
  { name: 'index', label: 'ForMe', href: '/', icon: 'chat' },
  { name: 'train', label: 'Train', href: '/train', icon: 'train' },
  { name: 'me', label: 'Me', href: '/me', icon: 'person' },
] as const satisfies readonly { name: string; label: string; href: '/' | '/today' | '/meals' | '/train' | '/me'; icon: NavigationSymbolName }[];

/** Shared Android/web dock and isolated preview. iOS keeps the system NativeTabs material. */
export function FormeDock({ active, onSelect }: { active: string; onSelect: (name: string) => void }) {
  const { colors, scheme } = useAppTheme();
  const { reducedTransparency, highContrast } = useAppleDesign();
  const dark = scheme === 'dark';
  const clear = !reducedTransparency && !highContrast;
  const material = Platform.OS === 'web' && clear ? {
    backgroundColor: colors.card,
    boxShadow: dark ? '0 8px 28px rgba(0,0,0,.26), inset 0 1px 0 rgba(255,255,255,.16)' : '0 8px 28px rgba(45,39,29,.11), inset 0 1px 0 rgba(255,255,255,.96)',
  } as ViewStyle : { backgroundColor: colors.card };
  return <View style={ui.frame}>
    <View accessibilityRole="tablist" style={[ui.dock, { backgroundColor: colors.card, shadowColor: colors.shadow, shadowOpacity: dark ? 0.22 : 0.1 }, material, highContrast && { borderWidth: 1, borderColor: colors.ink }]}>
      {formeTabs.map(tab => {
        const selected = active === tab.name || active === tab.href;
        return <MotionPressable key={tab.name} accessibilityRole="tab" accessibilityLabel={tab.label} accessibilityState={{ selected }} aria-selected={selected}
          onPress={() => onSelect(tab.name)} style={[ui.tab, selected && { backgroundColor: colors.accentContainer }]}>
          {tab.name === 'index' ? <FormMark size={27} color={selected ? colors.onAccentContainer : colors.muted}/> : <NavigationSymbol name={tab.icon} size={24} color={selected ? colors.onAccentContainer : colors.muted} />}
          <Text style={[ui.label, { color: selected ? colors.onAccentContainer : colors.muted, fontWeight:selected?'600':'400' }]}>{tab.label}</Text>
        </MotionPressable>;
      })}
    </View>
  </View>;
}
const ui = StyleSheet.create({
  frame: { paddingHorizontal: 12, paddingBottom: 10, paddingTop: 8 },
  dock: { flexDirection: 'row', alignItems: 'stretch', gap: 3, borderRadius: 28, padding: 7, shadowOffset: { width: 0, height: 7 }, shadowRadius: 20, elevation: 8 },
  tab: { flex: 1, minWidth: 44, minHeight: 60, gap: 4, paddingVertical: 7, justifyContent: 'center', alignItems: 'center', borderRadius: 21 },
  label: { fontSize: 11, lineHeight: 15, fontWeight: '400' },
});

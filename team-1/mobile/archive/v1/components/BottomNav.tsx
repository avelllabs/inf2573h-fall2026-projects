import { Href } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { TabTrigger, TabTriggerSlotProps } from 'expo-router/ui';

import { colors } from '@/theme/colors';
import { fonts } from '@/theme/fonts';

const TABS: { name: string; href: Href; label: string; icon: string }[] = [
  { name: 'fridge', href: '/', label: 'FRIDGE', icon: '▦' },
  { name: 'scan', href: '/scan', label: 'SCAN', icon: '◎' },
  { name: 'quests', href: '/quests', label: 'QUESTS', icon: '⚑' },
  { name: 'buddy', href: '/buddy', label: 'BUDDY', icon: '☺' },
];

export function BottomNav() {
  return (
    <View style={styles.bar}>
      {TABS.map((tab) => (
        <TabTrigger key={tab.name} name={tab.name} href={tab.href} asChild>
          <NavButton label={tab.label} icon={tab.icon} />
        </TabTrigger>
      ))}
    </View>
  );
}

function NavButton({
  label,
  icon,
  isFocused,
  ...props
}: TabTriggerSlotProps & { label: string; icon: string }) {
  return (
    <Pressable {...props} style={[styles.tab, isFocused && styles.tabActive]}>
      <Text style={isFocused ? styles.iconActive : styles.icon}>{icon}</Text>
      <Text style={isFocused ? styles.labelActive : styles.label}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    backgroundColor: colors.paper,
    borderTopWidth: 2.5,
    borderTopColor: colors.ink,
    paddingTop: 8,
    paddingBottom: 22,
    paddingHorizontal: 8,
    gap: 6,
  },
  tab: {
    flex: 1,
    minHeight: 54,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    borderRadius: 4,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  tabActive: {
    backgroundColor: colors.mint,
    borderColor: colors.ink,
    shadowColor: colors.ink,
    shadowOffset: { width: 2, height: 2 },
    shadowOpacity: 1,
    shadowRadius: 0,
    elevation: 2,
  },
  icon: {
    fontSize: 18,
    color: colors.inkMuted,
  },
  iconActive: {
    fontSize: 18,
    color: colors.ink,
  },
  label: {
    fontFamily: fonts.pixel,
    fontSize: 6,
    color: colors.inkMuted,
  },
  labelActive: {
    fontFamily: fonts.pixel,
    fontSize: 6,
    color: colors.ink,
  },
});

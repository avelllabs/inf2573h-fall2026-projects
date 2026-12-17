import React from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { InstallBanner } from '@/components/InstallBanner';
import { WEB_COLUMN } from '@/hooks/useAppSize';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useTheme } from '@/theme/theme';

// Full screen on phones; a centred phone-width column on tablets and laptops.
export function WebFrame({ page, children }: { page: string; children: React.ReactNode }) {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const wide = width > WEB_COLUMN + 40;
  return (
    <View style={[styles.page, { backgroundColor: wide ? (theme.dark ? '#000000' : '#E9E6DF') : page }]}>
      <View style={[styles.column, { backgroundColor: page }]}>
        <SafeAreaProvider>
          <InstallBanner />
          <View style={styles.app}>{children}</View>
        </SafeAreaProvider>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, alignItems: 'center' },
  app: { flex: 1, overflow: 'clip' as 'hidden' },
  // 'clip' (not 'hidden') so focusing something can't scroll the whole column.
  // The transform keeps overlays pinned to the screen inside the column.
  column: { flex: 1, width: '100%', maxWidth: WEB_COLUMN, overflow: 'clip' as 'hidden', transform: [{ translateX: 0 }] },
});

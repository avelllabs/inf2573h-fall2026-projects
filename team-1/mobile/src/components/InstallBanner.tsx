import React, { useEffect } from 'react';
import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Tappable } from '@/components/Tappable';
import { PixelButton } from '@/components/ui';
import { installSteps, startInstallWatch, useInstallStore } from '@/lib/installApp';
import { colors } from '@/theme/colors';
import { fonts } from '@/theme/fonts';
import { themedStyles, useTheme } from '@/theme/theme';

// Sits above the app (never over it), so it can't cover a button.
export function InstallBanner() {
  useTheme();
  const insets = useSafeAreaInsets();
  const { way, hidden, hide, install } = useInstallStore();
  useEffect(() => startInstallWatch(), []);
  if (way === 'none' || hidden) return null;
  return (
    <View style={[styles.banner, { paddingTop: insets.top + 10 }]}>
      <View style={styles.flex}>
        <Text style={styles.title}>Install FridgePal</Text>
        <Text style={styles.body}>{installSteps(way)}</Text>
      </View>
      {way === 'prompt' ? <PixelButton label="Install" small onPress={() => void install()} /> : null}
      <Tappable onPress={hide} accessibilityRole="button" accessibilityLabel="Hide install message" style={styles.close}>
        <Text style={styles.closeText}>✕</Text>
      </Tappable>
    </View>
  );
}

const styles = themedStyles(() => ({
  banner: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 16, paddingRight: 6, paddingBottom: 10, backgroundColor: colors.white, borderBottomWidth: 2, borderColor: colors.ink },
  flex: { flex: 1 },
  title: { fontFamily: fonts.hand, fontSize: 19, color: colors.ink },
  body: { fontFamily: fonts.hand, fontSize: 16, color: colors.inkMuted },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  closeText: { fontSize: 18, color: colors.ink },
}));

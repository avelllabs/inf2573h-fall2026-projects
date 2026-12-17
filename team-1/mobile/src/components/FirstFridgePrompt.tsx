import { usePathname, useRouter } from 'expo-router';
import React from 'react';
import { Modal, Text, View } from 'react-native';

import { Buddy } from '@/components/Buddy';
import { PixelButton } from '@/components/ui';
import { useSettingsStore } from '@/store/settingsStore';
import { colors } from '@/theme/colors';
import { fonts } from '@/theme/fonts';
import { themedStyles, useTheme } from '@/theme/theme';

// Shown once on the home screen after the welcome questions. Yes opens the original setup
// (meet Sprout, stock the fridge, Smart Reminders); either answer stops it from asking again.
export function FirstFridgePrompt() {
  useTheme();
  const router = useRouter();
  const pending = useSettingsStore((s) => s.firstFridgePending);
  const setPending = useSettingsStore((s) => s.setFirstFridgePending);
  // Home stays mounted under the setup screen, so only show this while home is on top.
  const onHome = usePathname() === '/';

  return (
    <Modal visible={pending && onHome} transparent animationType="fade" onRequestClose={() => setPending(false)}>
      <View style={styles.backdrop}>
        <View style={styles.card} accessibilityViewIsModal>
          <View style={styles.buddy}>
            <Buddy scale={1.2} stage="sprout" bob />
          </View>
          <Text style={styles.title} accessibilityRole="header">
            FILL YOUR FIRST FRIDGE?
          </Text>
          <Text style={styles.body}>Add what&rsquo;s in your fridge now so I know what to keep an eye on. Takes about a minute.</Text>
          <PixelButton
            label="Let's fill it"
            onPress={() => {
              // Still pending until first-fridge finishes, so leaving it halfway asks again next time.
              router.push('/first-fridge');
            }}
          />
          <PixelButton label="Maybe later" tone="plain" onPress={() => setPending(false)} />
        </View>
      </View>
    </Modal>
  );
}

const styles = themedStyles(() => ({
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: 24,
    backgroundColor: 'rgba(43, 43, 58, 0.55)',
  },
  card: {
    gap: 12,
    padding: 20,
    borderWidth: 3,
    borderColor: colors.ink,
    backgroundColor: colors.background,
    shadowColor: colors.ink,
    shadowOffset: { width: 4, height: 5 },
    shadowOpacity: 1,
    shadowRadius: 0,
  },
  buddy: {
    height: 110,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontFamily: fonts.pixel,
    fontSize: 13,
    lineHeight: 20,
    color: colors.ink,
    textAlign: 'center',
  },
  body: {
    fontFamily: fonts.hand,
    fontSize: 21,
    lineHeight: 22,
    color: colors.ink,
    textAlign: 'center',
    marginBottom: 4,
  },
}));

import React from 'react';
import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BadgeWatcher } from '@/components/BadgeUnlock';
import { RewardOverlay } from '@/components/RewardOverlay';
import { Tappable } from '@/components/Tappable';
import { useFeedbackStore } from '@/store/feedbackStore';
import { colors } from '@/theme/colors';
import { fonts } from '@/theme/fonts';
import { themedStyles } from '@/theme/theme';

export function ItemFeedback() {
  const { reward, notice, setReward, setNotice } = useFeedbackStore();
  const insets = useSafeAreaInsets();
  return (
    <>
      <RewardOverlay reward={reward} onClose={() => setReward(null)} />
      <BadgeWatcher />
      {notice ? (
        <View style={[styles.toast, { bottom: insets.bottom + 82 }]}>
          <Text style={styles.text} accessibilityLiveRegion="polite">
            {notice}
          </Text>
          <Tappable
            onPress={() => setNotice(null)}
            style={styles.dismiss}
            accessibilityRole="button"
            accessibilityLabel="Dismiss confirmation"
          >
            <Text style={styles.text}>×</Text>
          </Tappable>
        </View>
      ) : null}
    </>
  );
}

const styles = themedStyles(() => ({
  toast: {
    position: 'absolute',
    left: 20,
    right: 20,
    borderWidth: 2,
    borderColor: colors.ink,
    backgroundColor: colors.mint,
    paddingLeft: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    shadowColor: colors.ink,
    shadowOffset: { width: 3, height: 3 },
    shadowOpacity: 1,
    shadowRadius: 0,
  },
  text: { flex: 1, fontFamily: fonts.hand, fontSize: 23, color: colors.ink },
  dismiss: {
    minHeight: 48,
    width: 48,
    justifyContent: 'center',
    alignItems: 'center',
  },
}));

import React from 'react';
import { Text, View } from 'react-native';

import { PixelFlame } from '@/components/PixelFlame';
import { BottomSheet } from '@/components/BottomSheet';
import { PixelButton } from '@/components/ui';
import { StreakStatus } from '@/lib/gamification';
import { colors } from '@/theme/colors';
import { fonts } from '@/theme/fonts';
import { themedStyles } from '@/theme/theme';

function message(status: StreakStatus): string {
  switch (status.state) {
    case 'safe':
      return '';
    case 'at_risk':
      return '1 item today to keep your streak.';
    case 'saver':
      return 'You missed yesterday, but a freeze covered it. Use 1 item today to keep going.';
    case 'broken':
      return 'Streak lost. Use 1 item to start a new one.';
    default:
      return '1 item to start a streak.';
  }
}

// Explains the streak badge: how many days, whether today is done, and how many savers are left.
export function StreakSheet({ visible, status, onClose }: { visible: boolean; status: StreakStatus; onClose: () => void }) {
  const title = status.days > 0 ? `${status.days}-day streak` : 'No streak yet';
  return (
    <BottomSheet visible={visible} onClose={onClose}>
      <View style={styles.sheet}>
        <View style={styles.header}>
          <View style={[styles.flameBox, status.state === 'safe' ? styles.flameBoxSafe : null]}>
            <PixelFlame size={36} />
          </View>
          <View style={styles.flex}>
            <Text style={styles.title} accessibilityRole="header">
              {title}
            </Text>
            <Text style={styles.status}>{status.state === 'safe' ? 'Today is done' : status.days > 0 ? 'Today still to do' : 'Start today'}</Text>
          </View>
        </View>
        {message(status) ? <Text style={styles.body}>{message(status)}</Text> : null}
        <View style={styles.savers}>
          <Text style={styles.saversTitle}>
            {status.savers} freeze{status.savers === 1 ? '' : 's'} left
          </Text>
          <Text style={styles.saversBody}>A freeze covers one missed day.</Text>
        </View>
        <PixelButton label="Got it" onPress={onClose} />
      </View>
    </BottomSheet>
  );
}

const styles = themedStyles(() => ({
  sheet: {
    paddingHorizontal: 17,
    paddingTop: 8,
    paddingBottom: 12,
    gap: 12,
  },
  flex: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  flameBox: {
    width: 62,
    height: 62,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.paper,
    borderWidth: 3,
    borderColor: colors.ink,
  },
  flameBoxSafe: {
    backgroundColor: colors.yellow,
  },
  title: {
    fontFamily: fonts.pixel,
    fontSize: 12,
    color: colors.ink,
    textTransform: 'uppercase',
  },
  status: {
    fontFamily: fonts.hand,
    fontSize: 18,
    color: colors.inkMuted,
    marginTop: 4,
  },
  body: {
    fontFamily: fonts.hand,
    fontSize: 20,
    lineHeight: 22,
    color: colors.ink,
  },
  savers: {
    gap: 4,
    padding: 11,
    backgroundColor: colors.white,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  saversTitle: {
    fontFamily: fonts.pixel,
    fontSize: 8,
    color: colors.ink,
    textTransform: 'uppercase',
  },
  saversBody: {
    fontFamily: fonts.hand,
    fontSize: 17,
    lineHeight: 19,
    color: colors.inkMuted,
  },
}));

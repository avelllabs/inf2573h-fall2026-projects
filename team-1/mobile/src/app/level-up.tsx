import { useRouter } from 'expo-router';
import React, { useEffect } from 'react';
import { ScrollView, Text, View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';

import { Buddy } from '@/components/Buddy';
import { Confetti } from '@/components/Confetti';
import { Card, PixelButton } from '@/components/ui';
import { buddyStage, STAGES } from '@/lib/gamification';
import { useFridgeStore } from '@/store/fridgeStore';
import { colors } from '@/theme/colors';
import { fonts } from '@/theme/fonts';
import { themedStyles, useTheme } from '@/theme/theme';

export default function LevelUpScreen() {
  useTheme();
  const router = useRouter();
  const level = useFridgeStore((s) => s.progress?.level ?? 1);
  const freezes = useFridgeStore((s) => s.progress?.streakFreezes ?? 0);

  const before = buddyStage(level - 1);
  const after = buddyStage(level);
  const evolved = before !== after;
  const afterLabel = STAGES.find((s) => s.id === after)?.label ?? '';

  useEffect(() => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  }, []);

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <Confetti />
      <ScrollView contentContainerStyle={styles.scroll}>
        <Animated.View entering={ZoomIn} style={styles.levelChip}>
          <Text style={styles.levelChipText}>
            LV {level - 1} → LV {level}
          </Text>
        </Animated.View>
        <Animated.Text entering={ZoomIn.delay(100)} style={styles.title} accessibilityRole="header">
          LEVEL UP!
        </Animated.Text>

        <View style={styles.buddies}>
          {evolved ? (
            <>
              <View style={styles.faded}>
                <Buddy stage={before} />
              </View>
              <Text style={styles.arrow}>→</Text>
            </>
          ) : null}
          <Buddy scale={1.6} stage={after} bob />
        </View>

        {evolved ? <Text style={styles.body}>{afterLabel}</Text> : null}

        <View style={styles.unlocks}>
          <Text style={styles.label}>UNLOCKED</Text>
          <Card style={styles.unlock}>
            <View style={styles.snow}>
              <Text style={styles.snowText}>❄</Text>
            </View>
            <View style={styles.flex}>
              <Text style={styles.unlockTitle}>+1 STREAK FREEZE</Text>
              <Text style={styles.unlockBody}>Covers one missed day. You have {freezes}.</Text>
            </View>
          </Card>
        </View>

        <PixelButton label="Back to my fridge" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = themedStyles(() => ({
  container: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  scroll: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 24,
    gap: 18,
    alignItems: 'stretch',
  },
  flex: {
    flex: 1,
  },
  levelChip: {
    alignSelf: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: colors.ink,
  },
  levelChipText: {
    fontFamily: fonts.pixel,
    fontSize: 9,
    color: colors.yellow,
  },
  title: {
    fontFamily: fonts.pixel,
    fontSize: 24,
    lineHeight: 34,
    textAlign: 'center',
    color: colors.ink,
  },
  buddies: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 22,
    minHeight: 130,
  },
  faded: {
    opacity: 0.5,
  },
  arrow: {
    fontFamily: fonts.pixel,
    fontSize: 18,
    color: colors.ink,
  },
  body: {
    fontFamily: fonts.hand,
    fontSize: 24,
    textAlign: 'center',
    color: colors.ink,
  },
  unlocks: {
    gap: 10,
  },
  label: {
    fontFamily: fonts.pixel,
    fontSize: 8,
    color: colors.inkMuted,
  },
  unlock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  snow: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.sky,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  snowText: {
    fontSize: 20,
    color: colors.ink,
  },
  unlockTitle: {
    fontFamily: fonts.pixel,
    fontSize: 8,
    color: colors.ink,
  },
  unlockBody: {
    fontFamily: fonts.hand,
    fontSize: 17,
    color: colors.ink,
  },
}));

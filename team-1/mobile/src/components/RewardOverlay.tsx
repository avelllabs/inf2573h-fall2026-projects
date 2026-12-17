import React from 'react';
import { Modal, Text, View } from 'react-native';
import Animated, { FadeIn, ZoomIn, useReducedMotion } from 'react-native-reanimated';

import { Confetti } from '@/components/Confetti';
import { PixelFoodArt } from '@/components/PixelFoodArt';
import { PixelButton } from '@/components/ui';
import { tierFor, UseTier } from '@/lib/gamification';
import { colors } from '@/theme/colors';
import { fonts } from '@/theme/fonts';
import { daysUntil, FridgeItem } from '@/types/fridge';
import { themedStyles } from '@/theme/theme';

export interface Reward {
  item: FridgeItem;
  xp: number;
  savedThisWeek: number;
  streakDays: number;
}

const TIER_COPY: Record<UseTier, { title: string; line: (name: string) => string }> = {
  rescued: { title: 'RESCUED!', line: (name) => `${name}, eaten just in time.` },
  saved: { title: 'SAVED!', line: (name) => `${name}, eaten before its date.` },
  late: { title: 'USED IT', line: (name) => `${name} was past its date, so a smaller bonus this time.` },
};

export function RewardOverlay({ reward, onClose }: { reward: Reward | null; onClose: () => void }) {
  const reducedMotion = useReducedMotion();
  if (!reward) return null;
  const tier = tierFor(daysUntil(reward.item.expiryDate));
  const copy = TIER_COPY[tier];
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.screen}>
        {tier === 'late' ? null : <Confetti />}
        <View style={styles.burst}>
          <Animated.View entering={reducedMotion ? undefined : ZoomIn.springify().damping(12)} style={styles.ring}>
            <PixelFoodArt category={reward.item.category} name={reward.item.name} size={76} />
          </Animated.View>
          <Animated.View entering={reducedMotion ? undefined : FadeIn.delay(250)} style={styles.xpChip}>
            <Text style={styles.xpText}>+{reward.xp} XP</Text>
          </Animated.View>
        </View>
        <Animated.Text entering={reducedMotion ? undefined : ZoomIn.delay(120)} style={styles.title} accessibilityRole="header">
          {copy.title}
        </Animated.Text>
        <Text style={styles.body}>{copy.line(reward.item.name)}</Text>

        <View style={styles.card}>
          <Row label="SAVED THIS WEEK" value={String(reward.savedThisWeek)} />
          <Row label="STREAK" value={`${reward.streakDays} DAY${reward.streakDays === 1 ? '' : 'S'}`} />
        </View>

        <PixelButton label="Keep going" onPress={onClose} style={styles.button} />
      </View>
    </Modal>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowText}>{label}</Text>
      <Text style={styles.rowText}>{value}</Text>
    </View>
  );
}

const styles = themedStyles(() => ({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 18,
  },
  burst: {
    alignItems: 'center',
  },
  ring: {
    width: 132,
    height: 132,
    borderRadius: 66,
    backgroundColor: colors.mint,
    borderWidth: 3,
    borderColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  xpChip: {
    position: 'absolute',
    right: -38,
    top: -8,
    paddingHorizontal: 6,
    paddingVertical: 4,
    backgroundColor: colors.yellow,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  xpText: {
    fontFamily: fonts.pixel,
    fontSize: 12,
    color: colors.ink,
  },
  title: {
    fontFamily: fonts.pixel,
    fontSize: 22,
    color: colors.ink,
  },
  body: {
    fontFamily: fonts.hand,
    fontSize: 22,
    color: colors.ink,
    textAlign: 'center',
  },
  card: {
    alignSelf: 'stretch',
    gap: 10,
    padding: 14,
    backgroundColor: colors.white,
    borderWidth: 2,
    borderColor: colors.ink,
    shadowColor: colors.ink,
    shadowOffset: { width: 3, height: 3 },
    shadowOpacity: 1,
    shadowRadius: 0,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  rowText: {
    fontFamily: fonts.pixel,
    fontSize: 8,
    color: colors.ink,
  },
  button: {
    alignSelf: 'stretch',
  },
}));

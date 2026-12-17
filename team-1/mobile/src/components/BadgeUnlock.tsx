import * as Haptics from 'expo-haptics';
import React, { useEffect, useRef } from 'react';
import { Modal, Text, View } from 'react-native';
import Animated, { FadeIn, ZoomIn, useReducedMotion } from 'react-native-reanimated';

import { Confetti } from '@/components/Confetti';
import { ShareCard, shareBadge } from '@/components/ShareCard';
import { Tappable } from '@/components/Tappable';
import { PixelButton } from '@/components/ui';
import { useAchievements, useHouseholdPlay } from '@/hooks/useAchievements';
import { Achievement, tierKeys } from '@/lib/badges';
import { posthog } from '@/lib/posthog';
import { useAuthStore } from '@/store/authStore';
import { useCommunityStore } from '@/store/communityStore';
import { useFeedbackStore } from '@/store/feedbackStore';
import { useFridgeStore } from '@/store/fridgeStore';
import { useSettingsStore } from '@/store/settingsStore';
import { colors } from '@/theme/colors';
import { fonts } from '@/theme/fonts';
import { themedStyles } from '@/theme/theme';

// Watches progress and celebrates each new badge tier once, after any item reward has been dismissed.
// Badges already earned before this existed are marked as seen quietly on the first check.
export function BadgeWatcher() {
  const achievements = useAchievements();
  const { goal } = useHouseholdPlay();
  const loadStatus = useFridgeStore((s) => s.loadStatus);
  const userId = useAuthStore((s) => s.session?.user.id ?? null);
  const communityStatus = useCommunityStore((s) => s.status);
  const loadCommunity = useCommunityStore((s) => s.load);
  const resetCommunity = useCommunityStore((s) => s.reset);
  const busy = useFeedbackStore((s) => s.reward !== null || s.acting);
  const seenBadges = useSettingsStore((s) => s.seenBadges);
  const showing = useFeedbackStore((s) => s.badge);
  const setShowing = useFeedbackStore((s) => s.setBadge);

  useEffect(() => {
    if (userId) void loadCommunity();
    else resetCommunity();
  }, [userId, loadCommunity, resetCommunity]);

  useEffect(() => {
    const { addTeamWeek } = useSettingsStore.getState();
    if (goal.reached) addTeamWeek(goal.weekKey);
    if (goal.lastWeekReached) addTeamWeek(goal.lastWeekKey);
  }, [goal.reached, goal.lastWeekReached, goal.weekKey, goal.lastWeekKey]);

  useEffect(() => {
    if (loadStatus !== 'ready' || communityStatus === 'idle' || communityStatus === 'loading' || busy || showing) return;
    const { setSeenBadges } = useSettingsStore.getState();
    const keys = tierKeys(achievements);
    // Don't `return setSeenBadges(...)`: the persisted store's setter returns a Promise, and React
    // would call it as this effect's cleanup and crash (blank screen for every brand-new account).
    if (seenBadges === null) {
      setSeenBadges(keys);
      return;
    }
    const fresh = keys.filter((k) => !seenBadges.includes(k));
    if (!fresh.length) return;
    const ids = new Set(fresh.map((k) => k.split(':')[0]));
    const badge = achievements.filter((a) => ids.has(a.id)).sort((a, b) => b.tier - a.tier)[0];
    setSeenBadges([...seenBadges, ...fresh]);
    if (!badge) return;
    posthog?.capture('badge_unlocked', { badge: badge.id, tier: badge.tier });
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setShowing(badge);
  }, [achievements, seenBadges, loadStatus, communityStatus, busy, showing, setShowing]);

  return <BadgeUnlockOverlay badge={showing} onClose={() => setShowing(null)} />;
}

export function BadgeUnlockOverlay({ badge, onClose }: { badge: Achievement | null; onClose: () => void }) {
  const reducedMotion = useReducedMotion();
  const card = useRef<View>(null);
  const name = useFridgeStore((s) => s.profile?.displayName) ?? useAuthStore.getState().session?.user.email?.split('@')[0] ?? 'Me';
  if (!badge) return null;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.screen}>
        <Confetti />
        <Animated.Text entering={reducedMotion ? undefined : ZoomIn} style={styles.title} accessibilityRole="header">
          BADGE UNLOCKED!
        </Animated.Text>
        <Animated.View entering={reducedMotion ? undefined : ZoomIn.delay(120).springify().damping(12)}>
          <ShareCard ref={card} badge={badge} name={name} />
        </Animated.View>
        <Animated.Text entering={reducedMotion ? undefined : FadeIn.delay(300)} style={styles.next}>
          {badge.next ? `Next: ${badge.goal}` : 'Top tier. Nicely done.'}
        </Animated.Text>
        <View style={styles.buttons}>
          <PixelButton label="Share it" onPress={() => void shareBadge(card.current, badge)} />
          <Tappable style={styles.later} onPress={onClose} accessibilityRole="button">
            <Text style={styles.laterText}>Keep going</Text>
          </Tappable>
        </View>
      </View>
    </Modal>
  );
}

const styles = themedStyles(() => ({
  screen: {
    flex: 1,
    backgroundColor: 'rgba(43,43,58,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 18,
    padding: 24,
  },
  title: {
    fontFamily: fonts.pixel,
    fontSize: 18,
    color: colors.yellow,
    textAlign: 'center',
  },
  next: {
    fontFamily: fonts.hand,
    fontSize: 22,
    color: colors.white,
    textAlign: 'center',
  },
  buttons: {
    alignSelf: 'stretch',
    gap: 4,
  },
  later: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  laterText: {
    fontFamily: fonts.hand,
    fontSize: 21,
    color: colors.white,
  },
}));

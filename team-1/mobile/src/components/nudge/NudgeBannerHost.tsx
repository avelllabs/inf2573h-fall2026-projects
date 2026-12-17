import { useRouter, type Href } from 'expo-router';
import * as Notifications from 'expo-notifications';
import React, { useEffect } from 'react';
import { Platform, View } from 'react-native';
import Animated, { SlideInUp, SlideOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { NudgeBanner } from '@/components/nudge/NudgeBanner';
import { decodeSpec, type NudgeActionId } from '@/lib/nudgeCopy';
import { resolveNudgeAction } from '@/lib/nudgeActions';
import { isTestNudge } from '@/lib/smartReminders';
import { useBannerStore } from '@/store/bannerStore';
import { useSettingsStore } from '@/store/settingsStore';
import { themedStyles } from '@/theme/theme';

const VISIBLE_MS = 8000;

// Shows a nudge as an in-app banner when it arrives while FridgePal is open. The phone's own banner
// is switched off for these in smartReminders.ts, so you see one banner, not two. Test nudges are left
// to the phone's banner.
export function NudgeBannerHost() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const spec = useBannerStore((s) => s.spec);
  const shownAt = useBannerStore((s) => s.shownAt);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = Notifications.addNotificationReceivedListener((notification) => {
      if (isTestNudge(notification.request.content.data)) return;
      const decoded = decodeSpec(notification.request.content.data?.spec);
      if (decoded) useBannerStore.getState().show(decoded);
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!spec) return;
    const timer = setTimeout(() => useBannerStore.getState().dismiss(), VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [spec, shownAt]);

  if (!spec) return null;

  function onAction(id: NudgeActionId) {
    const result = resolveNudgeAction(id, spec!);
    useBannerStore.getState().dismiss();
    if (result.type === 'route') router.push(result.href as Href);
    else if (result.type === 'shopping_mode') useSettingsStore.getState().setShoppingMode(true);
  }

  return (
    <View pointerEvents="box-none" style={[styles.wrap, { top: insets.top + 8 }]}>
      <Animated.View entering={SlideInUp.duration(220)} exiting={SlideOutUp.duration(180)} style={styles.card}>
        <NudgeBanner spec={spec} onAction={onAction} onPress={() => onAction('show')} />
      </Animated.View>
    </View>
  );
}

const styles = themedStyles(() => ({
  wrap: { position: 'absolute', left: 12, right: 12, zIndex: 50, alignItems: 'center' },
  card: { width: '100%', maxWidth: 420 },
}));

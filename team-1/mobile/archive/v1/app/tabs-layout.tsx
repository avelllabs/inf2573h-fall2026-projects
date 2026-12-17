import { Redirect, useRouter } from 'expo-router';
import React, { useEffect } from 'react';
import { Tabs, TabList, TabTrigger, TabSlot } from 'expo-router/ui';

import { BottomNav } from '@/components/BottomNav';
import { scheduleDigest } from '@/lib/nudges';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/authStore';
import { useFridgeStore } from '@/store/fridgeStore';
import { useSettingsStore } from '@/store/settingsStore';

export default function TabsLayout() {
  const router = useRouter();
  const signedOut = useAuthStore((s) => s.session === null);
  const onboarded = useSettingsStore((s) => s.onboarded);
  const level = useFridgeStore((s) => s.progress?.level ?? null);
  const items = useFridgeStore((s) => s.items);
  const streakDays = useFridgeStore((s) => s.progress?.streakDays ?? 0);
  const nudges = useSettingsStore((s) => s.nudges);

  // Show the level-up moment once per new level (not on first load of an existing account).
  useEffect(() => {
    if (level === null) return;
    const { lastSeenLevel, setLastSeenLevel } = useSettingsStore.getState();
    if (lastSeenLevel !== null && level > lastSeenLevel) router.push('/level-up');
    if (lastSeenLevel === null || level > lastSeenLevel) setLastSeenLevel(level);
  }, [level, router]);

  useEffect(() => {
    scheduleDigest(items, nudges, streakDays).catch((e) => console.warn('[nudges] schedule failed', e));
  }, [items, nudges, streakDays]);

  // Sign-in is only required once Supabase is configured; otherwise the app stays local-only.
  if (supabase && signedOut) return <Redirect href={onboarded ? '/sign-in' : '/onboarding'} />;

  return (
    <Tabs>
      <TabSlot />
      <TabList style={{ display: 'none' }}>
        <TabTrigger name="fridge" href="/" />
        <TabTrigger name="scan" href="/scan" />
        <TabTrigger name="quests" href="/quests" />
        <TabTrigger name="buddy" href="/buddy" />
      </TabList>
      <BottomNav />
    </Tabs>
  );
}

import * as Notifications from 'expo-notifications';
import { useCallback, useEffect, useState } from 'react';
import { AppState, Linking, Platform } from 'react-native';

import { NOTIFICATION_TOPICS, permissionState, type PermissionState } from '@/lib/notificationPrefs';

// The one place the app reads or asks for notification permission.

// Android 13+ only shows the permission prompt once a channel exists, and each channel becomes its own
// switch in system settings, so create them before asking.
export async function ensureNotificationChannels() {
  if (Platform.OS !== 'android') return;
  await Promise.all([
    ...NOTIFICATION_TOPICS.map((t) => Notifications.setNotificationChannelAsync(t.channelId, {
      name: t.channelName,
      importance: t.interruptionLevel === 'passive' ? Notifications.AndroidImportance.LOW : Notifications.AndroidImportance.DEFAULT,
    })),
    // Server pushes for food reminders still use this channel.
    Notifications.setNotificationChannelAsync('smart-reminders', { name: 'Food expiry (synced)', importance: Notifications.AndroidImportance.DEFAULT }),
  ]);
}

export async function getNotificationPermission(): Promise<PermissionState> {
  if (Platform.OS === 'web') return 'denied';
  return permissionState(await Notifications.getPermissionsAsync());
}

// Shows the system prompt only if it has never been answered. iOS shows it once per install, so this is
// only called right after the person taps a button that says what notifications are for.
export async function requestNotificationPermission(): Promise<PermissionState> {
  if (Platform.OS === 'web') return 'denied';
  await ensureNotificationChannels();
  const current = await getNotificationPermission();
  if (current !== 'undetermined') return current;
  // FridgePal shows messages with sound. It never uses the app icon badge, so it doesn't ask for it.
  return permissionState(await Notifications.requestPermissionsAsync({
    ios: { allowAlert: true, allowSound: true, allowBadge: false },
  }));
}

// Once someone has said no, only they can change it, in the system Settings app.
export function openSystemNotificationSettings() {
  void Linking.openSettings();
}

// Current permission, re-read whenever the app comes back (people change it in Settings and return).
export function useNotificationPermission() {
  const [permission, setPermission] = useState<PermissionState | null>(null);
  const refresh = useCallback(async () => {
    const next = await getNotificationPermission().catch(() => 'denied' as const);
    setPermission(next);
    return next;
  }, []);
  useEffect(() => {
    let live = true;
    getNotificationPermission().catch(() => 'denied' as const).then((next) => { if (live) setPermission(next); });
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') void refresh(); });
    return () => { live = false; sub.remove(); };
  }, [refresh]);
  return { permission, refresh, setPermission };
}

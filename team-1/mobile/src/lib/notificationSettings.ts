import { getNotificationPermission, requestNotificationPermission } from '@/lib/notificationPermission';
import type { NotificationTopic, PermissionState } from '@/lib/notificationPrefs';
import { loadSmartReminderPreferences, setSmartReminderPreferences } from '@/lib/smartReminders';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/authStore';
import { useSettingsStore } from '@/store/settingsStore';

// Changes to notification settings, from onboarding and from Settings > Notifications. The phone is the
// source of truth; a signed-in account gets a copy so server-sent food reminders follow the same switches.

// Asks for permission (only when it was never answered) and turns notifications on if it was granted.
export async function turnOnNotifications(): Promise<PermissionState> {
  const permission = await requestNotificationPermission();
  const settings = useSettingsStore.getState();
  settings.setNotifications({ askedAt: settings.notifications.askedAt ?? new Date().toISOString(), ...(permission === 'granted' ? { enabled: true } : {}) });
  void mirrorToAccount();
  return permission;
}

export function turnOffNotifications() {
  useSettingsStore.getState().setNotifications({ enabled: false });
  void mirrorToAccount();
}

export function setNotificationTopic(topic: NotificationTopic, value: boolean) {
  useSettingsStore.getState().setNotificationTopic(topic, value);
  if (topic === 'food') void mirrorToAccount();
}

export function setReminderTime(hour: number, minute = 0) {
  useSettingsStore.getState().setNotifications({ hour, minute });
  void mirrorToAccount();
}

let mirroring = Promise.resolve();
// The server only sends food expiry reminders, so it's told "on" only when the master switch, the food
// switch and the system permission all allow them.
export function mirrorToAccount(): Promise<void> {
  mirroring = mirroring.then(async () => {
    if (!supabase || !useAuthStore.getState().session) return;
    const { enabled, topics, hour, minute } = useSettingsStore.getState().notifications;
    const permission = await getNotificationPermission();
    await setSmartReminderPreferences({ enabled: enabled && topics.food && permission === 'granted', hour, minute });
  }).catch(() => console.warn('[notifications] account copy needs retry'));
  return mirroring;
}

// People who turned on Smart Reminders in an older build keep them: if this phone has never been asked
// and the account says reminders are on and iOS already allows them, carry that over once.
export async function adoptAccountReminders() {
  const { notifications, setNotifications } = useSettingsStore.getState();
  if (notifications.askedAt || notifications.enabled || !supabase || !useAuthStore.getState().session) return;
  const [account, permission] = await Promise.all([loadSmartReminderPreferences(), getNotificationPermission()]);
  if (!account.enabled || permission !== 'granted') return;
  setNotifications({ enabled: true, hour: account.hour, minute: account.minute, askedAt: new Date().toISOString() });
}

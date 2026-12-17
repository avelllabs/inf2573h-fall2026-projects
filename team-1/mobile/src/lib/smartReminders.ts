import Constants from 'expo-constants';
import { getCalendars } from 'expo-localization';
import * as Notifications from 'expo-notifications';
import { AppState, Platform } from 'react-native';

import { decodeSpec } from '@/lib/nudgeCopy';
import { supabase } from '@/lib/supabase';

Notifications.setNotificationHandler({
  handleNotification: async (notification) => ({
    // Nudges with their own picture are drawn by the in-app banner (NudgeBannerHost) instead.
    // A test nudge always uses the phone's own banner, so people see exactly what will arrive.
    shouldShowBanner: isTestNudge(notification.request.content.data) || !decodeSpec(notification.request.content.data?.spec),
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

export const isTestNudge = (data: unknown) => (data as { nudge?: unknown } | null)?.nudge === 'test';

function pushProjectId() {
  return Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId ?? process.env.EXPO_PUBLIC_EAS_PROJECT_ID;
}

// Builds without a push project schedule reminders on the phone instead (see lib/localNudges.ts),
// using the same preferences and the same rules. Only the web can't do either.
export function localRemindersOnly(): boolean {
  return Platform.OS !== 'web' && !pushProjectId();
}

export function smartReminderUnavailableReason(): string | null {
  if (Platform.OS === 'web') return 'Phone notifications need the FridgePal mobile app. You can still get reminders by email.';
  return null;
}

async function ensurePermission(askPermission: boolean) {
  let permission = await Notifications.getPermissionsAsync();
  if (!permission.granted && askPermission) permission = await Notifications.requestPermissionsAsync();
  if (!permission.granted) throw new Error('Allow notifications in system settings to receive Smart Reminders.');
}

// Retire repeating digests from older builds without cancelling other notifications.
export async function cancelLegacyDailyNudges() {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  const daily = scheduled.filter(({ trigger }) => {
    if (!trigger || !('type' in trigger)) return false;
    if (trigger.type === Notifications.SchedulableTriggerInputTypes.DAILY) return true;
    // iOS reports scheduled DAILY triggers as repeating calendar components.
    if (trigger.type !== 'calendar' || !('dateComponents' in trigger) || !trigger.repeats) return false;
    const components = trigger.dateComponents;
    if (components === null || typeof components !== 'object' || !('hour' in components) || !('minute' in components)) return false;
    const dailyFields = ['hour', 'minute', 'second', 'timeZone', 'calendar', 'isLeapMonth', 'isRepeatedDay'];
    return components.hour != null && components.minute != null
      && Object.entries(components).every(([key, value]) => value == null || dailyFields.includes(key));
  });
  await Promise.all(daily.map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)));
}

export interface SmartReminderPreferences {
  enabled: boolean;
  hour: number;
  minute: number;
  time_zone: string;
}

function timeZone() {
  const zone = getCalendars()[0]?.timeZone;
  if (!zone) throw new Error('Your device time zone could not be read.');
  return zone;
}

export async function loadSmartReminderPreferences(): Promise<SmartReminderPreferences> {
  const defaults = { enabled: false, hour: 17, minute: 0, time_zone: timeZone() };
  if (!supabase) return defaults;
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return defaults;
  const { data, error } = await supabase.from('smart_reminder_preferences')
    .select('enabled, hour, minute, time_zone').eq('user_id', session.user.id).maybeSingle();
  if (error) throw error;
  return data ?? defaults;
}

async function registerDevice(userId: string, askPermission: boolean) {
  if (!supabase || Platform.OS === 'web') throw new Error('Smart Reminders need the mobile app.');
  const unavailable = smartReminderUnavailableReason();
  if (unavailable) throw new Error(unavailable);
  const projectId = pushProjectId()!;
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('smart-reminders', {
      name: 'Smart Reminders', importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
  let permission = await Notifications.getPermissionsAsync();
  if (!permission.granted && askPermission) permission = await Notifications.requestPermissionsAsync();
  if (!permission.granted) {
    await unregisterSmartReminderDevice();
    throw new Error('Allow notifications in system settings to receive Smart Reminders.');
  }
  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
  const { data: { session } } = await supabase.auth.getSession();
  if (session?.user.id !== userId) throw new Error('The signed-in account changed. Please try again.');
  const { error } = await supabase.rpc('register_smart_reminder_device', { expo_push_token: token });
  if (error) throw error;
}

export async function unregisterSmartReminderDevice() {
  if (!supabase) return;
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return;
  const { error } = await supabase.rpc('unregister_smart_reminder_device');
  if (error) throw error;
}

export async function signOutWithSmartReminders() {
  // Server-side auth-session deletion is the fallback if offline cleanup fails.
  await unregisterSmartReminderDevice().catch(() => console.warn('[smart-reminders] device cleanup deferred'));
  const result = await supabase?.auth.signOut();
  if (result?.error) throw result.error;
}

// Legacy daily-nudge preferences are deliberately never used as consent here.
export async function setSmartReminderPreferences(prefs: Pick<SmartReminderPreferences, 'enabled' | 'hour' | 'minute'>, expectedUserId?: string) {
  if (!supabase) throw new Error('Sign in to use Smart Reminders.');
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Sign in to use Smart Reminders.');
  if (expectedUserId && session.user.id !== expectedUserId) throw new Error('The signed-in account changed. Please try again.');
  // Without push, the phone schedules reminders itself: it still needs permission, but no device token.
  if (prefs.enabled) {
    if (localRemindersOnly()) await ensurePermission(true);
    else await registerDevice(session.user.id, true);
  }
  const { data: { session: current } } = await supabase.auth.getSession();
  if (current?.user.id !== session.user.id) throw new Error('The signed-in account changed. Please try again.');
  const { error } = await supabase.from('smart_reminder_preferences').upsert({
    user_id: session.user.id, ...prefs, time_zone: timeZone(),
  });
  if (error) throw error;
  if (!prefs.enabled) await unregisterSmartReminderDevice().catch(() => console.warn('[smart-reminders] device cleanup deferred'));
}

export function startSmartReminderRegistration(): () => void {
  if (!supabase || Platform.OS === 'web') return () => {};
  void cancelLegacyDailyNudges().catch(() => console.warn('[smart-reminders] legacy cleanup needs retry'));
  let stopped = false;
  let pending = Promise.resolve();
  const queue = () => {
    pending = pending.then(async () => {
      if (stopped || !supabase) return;
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;
      const prefs = await loadSmartReminderPreferences();
      if (!prefs.enabled || stopped) return;
      if (!localRemindersOnly()) await registerDevice(session.user.id, false);
      const zone = timeZone();
      if (zone !== prefs.time_zone) {
        const { error } = await supabase.from('smart_reminder_preferences')
          .update({ time_zone: zone }).eq('user_id', session.user.id);
        if (error) throw error;
      }
    }).catch(() => console.warn('[smart-reminders] registration needs retry'));
  };
  // Keep Supabase calls outside the auth callback to avoid blocking token refresh.
  const auth = supabase.auth.onAuthStateChange(() => { setTimeout(queue, 0); });
  const foreground = AppState.addEventListener('change', (state) => { if (state === 'active') queue(); });
  const token = Notifications.addPushTokenListener(queue);
  queue();
  return () => { stopped = true; auth.data.subscription.unsubscribe(); foreground.remove(); token.remove(); };
}

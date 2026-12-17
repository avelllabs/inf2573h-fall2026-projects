import React, { useState } from 'react';
import { Alert, Platform, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Tappable } from '@/components/Tappable';
import { PixelButton, ScreenHeader, SectionLabel, Toggle } from '@/components/ui';
import { sendTestNudge } from '@/lib/localNudges';
import { openSystemNotificationSettings, useNotificationPermission } from '@/lib/notificationPermission';
import { formatReminderTime, NOTIFICATION_TOPICS } from '@/lib/notificationPrefs';
import { setNotificationTopic, setReminderTime, turnOffNotifications, turnOnNotifications } from '@/lib/notificationSettings';
import { PREVIEW_MINUTES, previewTonightRescue, tonightRescueBlocker } from '@/lib/tonightRescue';
import { smartReminderUnavailableReason } from '@/lib/smartReminders';
import { sendTestStoreArrival } from '@/lib/storeGeofence';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/authStore';
import { useFridgeStore } from '@/store/fridgeStore';
import { useSettingsStore } from '@/store/settingsStore';
import { colors } from '@/theme/colors';
import { fonts } from '@/theme/fonts';
import { themedStyles, useTheme } from '@/theme/theme';

const TIMES = [8, 12, 17, 20];

// Settings > Notifications. The in-app switches decide what FridgePal sends; iOS decides whether any
// notification may be shown at all, so when iOS says no this screen says so and links to the Settings app.
export default function NotificationsScreen() {
  useTheme();
  // Test profiles have no email address, so email settings don't apply.
  const isTest = useAuthStore((st) => st.session?.user.is_anonymous === true);
  const unavailable = smartReminderUnavailableReason();
  const profile = useFridgeStore((s) => s.profile);
  const setEmailPrefs = useFridgeStore((s) => s.setEmailPrefs);
  const [emailNotice, setEmailNotice] = useState<string | null>(null);
  const [sendingRecap, setSendingRecap] = useState(false);
  const prefs = useSettingsStore((s) => s.notifications);
  const { permission, setPermission } = useNotificationPermission();
  const [busy, setBusy] = useState(false);
  const [testNotice, setTestNotice] = useState<string | null>(null);

  const blockedBySystem = permission === 'denied';
  const on = prefs.enabled && permission === 'granted';

  async function toggleMaster(next: boolean) {
    if (!next) {
      turnOffNotifications();
      return;
    }
    // Once someone has said no to the system prompt, iOS won't show it again: send them to Settings.
    if (blockedBySystem) {
      Alert.alert(
        'Notifications are off for FridgePal',
        'To get notifications, allow them for FridgePal in the Settings app.',
        [{ text: 'Not now', style: 'cancel' }, { text: 'Open Settings', onPress: openSystemNotificationSettings }]
      );
      return;
    }
    setBusy(true);
    try {
      setPermission(await turnOnNotifications());
    } finally {
      setBusy(false);
    }
  }

  async function sendTest() {
    const sent = await sendTestNudge();
    setTestNotice(sent ? 'On its way in 5 seconds. Lock your phone to see it on the Lock Screen.' : 'Allow notifications in the Settings app first.');
  }

  async function sendStoreTest() {
    const sent = await sendTestStoreArrival();
    setTestNotice(sent ? 'On its way in 5 seconds. Lock your phone to see it.' : 'Allow notifications in the Settings app first.');
  }

  async function previewRescue() {
    const blocker = tonightRescueBlocker();
    if (blocker) {
      setTestNotice(blocker === 'build'
        ? 'This version of FridgePal can’t show Live Activities. Update the app to try it.'
        : 'Live Activities are off for FridgePal. Turn them on in Settings › FridgePal › Live Activities.');
      return;
    }
    const started = await previewTonightRescue();
    setTestNotice(started === 'fridge'
      ? `Lock your phone or go home to see it. It shows your soonest-dated food on a ${PREVIEW_MINUTES}-minute demo timer, and “Used it” counts.`
      : started === 'sample'
        ? `Lock your phone or go home to see it. Your fridge is empty, so it shows sample food on a ${PREVIEW_MINUTES}-minute demo timer.`
        : 'Turn on Live Activities for FridgePal in system settings first.');
  }

  async function emailRecapNow() {
    if (!supabase) return;
    setSendingRecap(true);
    const { error } = await supabase.functions.invoke('weekly-recap', { method: 'POST' });
    setSendingRecap(false);
    setEmailNotice(error ? "Couldn't send it right now. Try again in a minute." : 'Sent! Check your inbox for your FridgePal recap.');
  }

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <ScreenHeader back eyebrow="Settings" title="Notifications" />

        <View style={styles.group}>
          <Toggle
            value={on}
            onValueChange={(next) => void toggleMaster(next)}
            disabled={!!unavailable || busy || permission === null}
            label="Allow notifications"
            sub={on ? 'FridgePal can send you the kinds you pick below' : 'FridgePal won’t send you anything'}
          />
        </View>
        {unavailable ? <Text style={styles.notice}>{unavailable}</Text> : null}
        {blockedBySystem && !unavailable ? (
          <View style={styles.warning} accessibilityRole="alert">
            <Text style={styles.notice}>Notifications for FridgePal are turned off in the Settings app, so none can be shown.</Text>
            <PixelButton label="Open Settings" tone="plain" small onPress={openSystemNotificationSettings} />
          </View>
        ) : null}

        <SectionLabel>What should I notify you about?</SectionLabel>
        <View style={styles.group}>
          {NOTIFICATION_TOPICS.map((t, i) => (
            <React.Fragment key={t.id}>
              {i > 0 ? <View style={styles.divider} /> : null}
              <Toggle
                value={prefs.topics[t.id]}
                onValueChange={(v) => setNotificationTopic(t.id, v)}
                disabled={!on}
                label={t.label}
                sub={t.sub}
              />
            </React.Fragment>
          ))}
        </View>
        <Text style={styles.notice}>At most 3 a day, and only when there’s something worth knowing. New updates arrive quietly, without a sound.</Text>

        <SectionLabel>When do food reminders arrive?</SectionLabel>
        <View style={styles.times}>
          {TIMES.map((hour) => {
            const disabled = !on || !prefs.topics.food;
            const selected = prefs.hour === hour && prefs.minute === 0;
            return (
              <Tappable
                key={hour}
                style={[styles.time, selected && styles.timeOn, disabled && styles.timeDisabled]}
                onPress={() => setReminderTime(hour)}
                disabled={disabled}
                accessibilityRole="button"
                accessibilityState={{ selected, disabled }}
              >
                <Text style={styles.timeText}>{formatReminderTime(hour, 0)}</Text>
              </Tappable>
            );
          })}
        </View>
        <Text style={styles.notice}>Around {formatReminderTime(prefs.hour, prefs.minute)} in your time zone, only when food is close to its date.</Text>

        {on ? <PixelButton label="Send me a test notification" tone="plain" small onPress={() => void sendTest()} /> : null}
        {on ? <PixelButton label="Send me a test notif for nearby grocery store" tone="plain" small onPress={() => void sendStoreTest()} /> : null}
        {Platform.OS === 'ios' ? <PixelButton label="Preview Tonight's rescue" tone="plain" small onPress={() => void previewRescue()} /> : null}
        {testNotice ? <Text style={styles.notice} accessibilityLiveRegion="polite">{testNotice}</Text> : null}
        {Platform.OS === 'web' ? null : <PixelButton label="System notification settings" tone="plain" small onPress={openSystemNotificationSettings} />}

        {supabase && profile && !isTest ? (
          <>
            <SectionLabel>Email</SectionLabel>
            <View style={styles.group}>
              <Toggle
                value={profile.emailRecap}
                onValueChange={(v) => setEmailPrefs({ emailRecap: v })}
                label="Weekly recap"
              />
              <View style={styles.divider} />
              <Toggle
                value={profile.emailReminders}
                onValueChange={(v) => setEmailPrefs({ emailReminders: v })}
                label="Reminder emails"
              />
              <View style={styles.divider} />
              <Toggle
                value={profile.emailTips}
                onValueChange={(v) => setEmailPrefs({ emailTips: v })}
                label="Tips & news"
              />
            </View>
            <PixelButton label="Email me my recap now" tone="plain" small loading={sendingRecap} onPress={emailRecapNow} />
            {emailNotice ? <Text style={styles.notice}>{emailNotice}</Text> : null}
          </>
        ) : null}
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
    padding: 17,
    gap: 12,
  },
  group: {
    backgroundColor: colors.white,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  divider: {
    height: 2,
    backgroundColor: colors.shelf,
  },
  times: {
    flexDirection: 'row',
    gap: 6,
  },
  time: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  timeDisabled: {
    opacity: 0.5,
  },
  timeOn: {
    backgroundColor: colors.yellow,
    borderWidth: 3,
  },
  timeText: {
    fontFamily: fonts.pixel,
    fontSize: 7,
    color: colors.ink,
  },
  notice: {
    fontFamily: fonts.hand,
    fontSize: 18,
    color: colors.ink,
  },
  warning: {
    gap: 8,
    padding: 12,
    backgroundColor: colors.expiredBg,
    borderWidth: 2,
    borderColor: colors.ink,
  },
}));

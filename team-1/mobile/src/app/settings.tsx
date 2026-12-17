import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Platform, ScrollView, Share, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Buddy } from '@/components/Buddy';
import { Tappable } from '@/components/Tappable';
import { ThemePicker } from '@/components/ThemePicker';
import { Card, PixelButton, ScreenHeader, SectionLabel } from '@/components/ui';
import { buddyStage } from '@/lib/gamification';
import { sendTestNudge } from '@/lib/localNudges';
import { requestNotificationPermission, useNotificationPermission } from '@/lib/notificationPermission';
import { storesSummary } from '@/lib/groceryStores';
import { formatReminderTime } from '@/lib/notificationPrefs';
import { downloadFile } from '@/lib/webShare';
import { installSteps, useInstallStore } from '@/lib/installApp';
import { confirmAction, notify } from '@/lib/confirm';
import { posthog } from '@/lib/posthog';
import { signOutWithSmartReminders } from '@/lib/smartReminders';
import { supabase } from '@/lib/supabase';
import { eraseTestProfile, startTestProfile, TestProfileResult } from '@/lib/testProfile';
import { useAuthStore } from '@/store/authStore';
import { useFridgeStore } from '@/store/fridgeStore';
import { useSettingsStore } from '@/store/settingsStore';
import { colors } from '@/theme/colors';
import { fonts } from '@/theme/fonts';
import { pixelOr, themedStyles, useTheme } from '@/theme/theme';

type CheckIn = 'lot' | 'bit' | 'no';

export default function SettingsScreen() {
  const installWay = useInstallStore((st) => st.way);
  const installNow = useInstallStore((st) => st.install);
  useTheme();
  const router = useRouter();
  const session = useAuthStore((s) => s.session);
  const profile = useFridgeStore((s) => s.profile);
  const progress = useFridgeStore((s) => s.progress);
  const notifications = useSettingsStore((s) => s.notifications);
  const groceryStores = useSettingsStore((s) => s.groceryStores);
  const { permission } = useNotificationPermission();
  const [checkIn, setCheckIn] = useState<CheckIn | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteReason, setDeleteReason] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [testBusy, setTestBusy] = useState(false);
  const isTest = session?.user.is_anonymous === true;

  const provider = session?.user.app_metadata?.provider === 'google' ? 'Google' : 'email';
  const level = progress?.level ?? 1;

  function exportData() {
    const s = useFridgeStore.getState();
    const data = {
      exported_at: new Date().toISOString(),
      account: { email: session?.user.email, display_name: s.profile?.displayName },
      progress: s.progress,
      fridge: s.items.map(({ name, category, quantity, expiryDate, addedDate, source }) => ({ name, category, quantity, expiryDate, addedDate, source })),
      history: s.log.map(({ name, category, outcome, decidedDate, xp }) => ({ name, category, outcome, decidedDate, xp })),
      quests: s.questCompletions,
      shopping_list: s.shopping.map(({ name, checked }) => ({ name, checked })),
    };
    if (Platform.OS === 'web') {
      downloadFile('fridgepal-data.json', new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      return;
    }
    Share.share({ title: 'My FridgePal data', message: JSON.stringify(data, null, 2) });
  }

  async function deleteAccount() {
    if (!supabase) return;
    setDeleting(true);
    const { error } = await supabase.functions.invoke('delete-account', { method: 'POST' });
    setDeleting(false);
    if (error) {
      notify("Couldn't delete your account", 'Check your connection and try again.');
      return;
    }
    posthog?.capture('account_deleted', { reason: deleteReason });
    await signOutWithSmartReminders();
    router.replace('/sign-in');
  }

  async function runTestAction(action: () => Promise<TestProfileResult>, afterExit = false) {
    setTestBusy(true);
    const result = await action();
    setTestBusy(false);
    if (!result.ok) {
      notify('Test profile', result.message);
      return;
    }
    router.replace(afterExit ? '/sign-in' : '/');
  }

  function confirmStartTest() {
    confirmAction({
      title: 'Start a test profile?',
      message: 'You’ll be signed out of this account. Sign back in with Google when testing is done.',
      confirmLabel: 'Start test',
      onConfirm: () => runTestAction(startTestProfile),
    });
  }

  function confirmEraseTest(next: 'restart' | 'exit') {
    confirmAction({
      title: next === 'restart' ? 'Erase and start a new test?' : 'Erase and exit test mode?',
      message: 'Everything in this test profile is deleted for good.',
      confirmLabel: 'Erase',
      destructive: true,
      onConfirm: () => runTestAction(() => eraseTestProfile(next), next === 'exit'),
    });
  }

  function answer(value: CheckIn) {
    setCheckIn(value);
    posthog?.capture('weekly_checkin', { helped: value });
  }

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <ScreenHeader back title="Settings" />

        <Card tone={colors.mint} style={styles.profile}>
          <Buddy scale={0.7} stage={buddyStage(level)} />
          <View style={styles.flex}>
            <Text style={styles.name}>{isTest ? 'Test profile' : (profile?.displayName ?? session?.user.email ?? 'You')}</Text>
            <Text style={styles.sub}>{isTest ? 'Erased when the test ends' : `Signed in with ${provider} · synced`}</Text>
          </View>
          <Text style={styles.level}>LV {level}</Text>
        </Card>

        <SectionLabel>Theme</SectionLabel>
        <ThemePicker />

        <SectionLabel>App</SectionLabel>
        <View style={styles.group}>
          <Row label="Notifications" value={permission === null ? '…' : notifications.enabled && permission === 'granted' ? `On · ${formatReminderTime(notifications.hour, notifications.minute)} ›` : 'Off ›'} onPress={() => router.push('/nudges')} />
          {Platform.OS === 'web' && installWay !== 'none' ? (
            <Row label="Install app" value="›" onPress={() => (installWay === 'prompt' ? void installNow() : notify('Install FridgePal', installSteps(installWay)))} />
          ) : null}
          <Row label="Grocery stores" value={`${storesSummary(groceryStores)} ›`} onPress={() => router.push('/stores')} last={!__DEV__} />
          {/* Replays the welcome questions without wiping anything; finishing them again just re-saves the answers. */}
          {__DEV__ ? <Row label="Replay onboarding" value="Welcome steps ›" onPress={() => router.push('/onboarding')} /> : null}
          {__DEV__ ? <Row label="Nudge gallery" value="Design review ›" onPress={() => router.push('/nudge-gallery')} /> : null}
          {__DEV__ ? <Row label="Test nudge" value="In 5 seconds ›" onPress={() => void requestNotificationPermission().then(() => sendTestNudge())} last /> : null}
        </View>

        <SectionLabel>Privacy & data</SectionLabel>
        <View style={styles.group}>
          <Row label="Export my data" value="›" onPress={exportData} />
          {confirmDelete ? (
            <View style={styles.confirm}>
              <Text style={styles.confirmText}>
                This deletes your fridge, history and Sprout. It can&rsquo;t be undone.
              </Text>
              <Text style={styles.confirmText}>Before you go, what&rsquo;s the main reason? (optional)</Text>
              <View style={styles.reasons}>
                {[
                  { id: 'too_much_effort', label: 'Too much effort' },
                  { id: 'forgot', label: 'Kept forgetting' },
                  { id: 'not_useful', label: 'Not useful for me' },
                  { id: 'scan_issues', label: 'Scanning issues' },
                  { id: 'privacy', label: 'Privacy' },
                  { id: 'other', label: 'Other' },
                ].map((r) => (
                  <Tappable
                    key={r.id}
                    style={[styles.reason, deleteReason === r.id && styles.reasonOn]}
                    onPress={() => setDeleteReason(r.id)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: deleteReason === r.id }}
                  >
                    <Text style={styles.reasonText}>{r.label}</Text>
                  </Tappable>
                ))}
              </View>
              <View style={styles.confirmActions}>
                <PixelButton label="Keep my account" tone="plain" small style={styles.flex} onPress={() => setConfirmDelete(false)} />
                <PixelButton label="Delete account" tone="danger" small style={styles.flex} loading={deleting} onPress={deleteAccount} />
              </View>
            </View>
          ) : (
            <Tappable style={styles.row} onPress={() => setConfirmDelete(true)} accessibilityRole="button">
              <Text style={[styles.rowLabel, styles.danger]}>Delete account</Text>
            </Tappable>
          )}
        </View>

        <SectionLabel>CHECK-IN</SectionLabel>
        <Card shadow="none" style={styles.checkIn}>
          <Text style={styles.rowLabel}>Did FridgePal help you waste less this week?</Text>
          <View style={styles.answers}>
            {(
              [
                { id: 'lot', label: 'A lot' },
                { id: 'bit', label: 'A bit' },
                { id: 'no', label: 'Not really' },
              ] as { id: CheckIn; label: string }[]
            ).map((a) => (
              <Tappable
                key={a.id}
                style={[styles.answer, checkIn === a.id && styles.answerOn]}
                onPress={() => answer(a.id)}
                accessibilityRole="button"
                accessibilityState={{ selected: checkIn === a.id }}
              >
                <Text style={styles.answerText}>{a.label}</Text>
              </Tappable>
            ))}
          </View>
        </Card>

        <SectionLabel>Usability testing</SectionLabel>
        {isTest ? (
          <Card tone={colors.yellow} shadow="none" style={styles.testCard}>
            <Text style={styles.rowLabel}>You&rsquo;re in a test profile. It isn&rsquo;t linked to any real account.</Text>
            <PixelButton label="Erase and start a new test" small loading={testBusy} onPress={() => confirmEraseTest('restart')} />
            <PixelButton label="Erase and exit test mode" tone="plain" small disabled={testBusy} onPress={() => confirmEraseTest('exit')} />
          </Card>
        ) : (
          <Card shadow="none" style={styles.testCard}>
            <Text style={styles.rowLabel}>Run a usability test</Text>
            <PixelButton label="Start test profile" tone="plain" small loading={testBusy} onPress={confirmStartTest} />
          </Card>
        )}

        {isTest ? null : (
          <PixelButton
            label="Sign out"
            tone="plain"
            small
            onPress={async () => {
              await signOutWithSmartReminders();
              router.replace('/sign-in');
            }}
          />
        )}

      </ScrollView>
    </SafeAreaView>
  );
}

function Row({ label, value, onPress, last }: { label: string; value: string; onPress: () => void; last?: boolean }) {
  return (
    <Tappable style={[styles.row, !last && styles.rowBorder]} onPress={onPress} scaleTo={0.99} accessibilityRole="button">
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{value}</Text>
    </Tappable>
  );
}

const styles = themedStyles(() => ({
  container: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  flex: {
    flex: 1,
  },
  scroll: {
    padding: 17,
    paddingBottom: 40,
    gap: 10,
  },
  profile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 3,
  },
  name: {
    fontFamily: fonts.hand,
    fontSize: 22,
    lineHeight: 22,
    color: colors.ink,
  },
  sub: {
    fontFamily: fonts.hand,
    fontSize: 16,
    lineHeight: 16,
    color: colors.ink,
  },
  level: {
    fontFamily: fonts.pixel,
    fontSize: 8,
    color: colors.ink,
  },
  group: {
    backgroundColor: colors.white,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  row: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
  },
  rowBorder: {
    borderBottomWidth: 2,
    borderBottomColor: colors.shelf,
  },
  rowLabel: {
    fontFamily: fonts.hand,
    fontSize: 20,
    color: colors.ink,
  },
  rowValue: {
    fontFamily: fonts.hand,
    fontSize: 18,
    color: colors.inkMuted,
  },
  divider: {
    height: 2,
    backgroundColor: colors.shelf,
  },
  danger: {
    color: pixelOr('#B3261E', colors.expired),
  },
  confirm: {
    gap: 8,
    padding: 12,
    backgroundColor: colors.expiredBg,
    borderTopWidth: 2,
    borderTopColor: colors.shelf,
  },
  confirmText: {
    fontFamily: fonts.hand,
    fontSize: 18,
    lineHeight: 18,
    color: colors.ink,
  },
  reasons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  reason: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: 10,
    backgroundColor: colors.white,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  reasonOn: {
    backgroundColor: colors.yellow,
  },
  reasonText: {
    fontFamily: fonts.hand,
    fontSize: 17,
    color: colors.ink,
  },
  confirmActions: {
    flexDirection: 'row',
    gap: 8,
  },
  testCard: {
    gap: 8,
  },
  checkIn: {
    gap: 8,
  },
  answers: {
    flexDirection: 'row',
    gap: 6,
  },
  answer: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.paper,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  answerOn: {
    backgroundColor: colors.yellow,
    borderWidth: 3,
  },
  answerText: {
    fontFamily: fonts.hand,
    fontSize: 19,
    color: colors.ink,
  },
  footer: {
    fontFamily: fonts.hand,
    fontSize: 15,
    color: colors.inkMuted,
    textAlign: 'center',
    marginTop: 6,
  },
}));

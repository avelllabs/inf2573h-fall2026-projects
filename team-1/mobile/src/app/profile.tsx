import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BadgeTile } from '@/components/BadgeTile';
import { Buddy } from '@/components/Buddy';
import { Tappable } from '@/components/Tappable';
import { Card, PixelButton, ProgressBar, ScreenHeader, SectionLabel } from '@/components/ui';
import {
  buddyStage,
  dayKey,
  levelProgress,
  levelStartXp,
  nextStage,
  STAGES,
  startOfWeek,
} from '@/lib/gamification';
import { useNotificationPermission } from '@/lib/notificationPermission';
import { formatReminderTime } from '@/lib/notificationPrefs';
import { posthog } from '@/lib/posthog';
import { signOutWithSmartReminders } from '@/lib/smartReminders';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/authStore';
import { useFridgeStore } from '@/store/fridgeStore';
import { useAchievements } from '@/hooks/useAchievements';
import { useSettingsStore } from '@/store/settingsStore';
import { shareText } from '@/lib/webShare';
import { colors } from '@/theme/colors';
import { fonts } from '@/theme/fonts';
import { themedStyles, useTheme } from '@/theme/theme';

const DAY_LABELS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

export default function ProfileScreen() {
  const theme = useTheme();
  const router = useRouter();
  const session = useAuthStore((s) => s.session);
  const progress = useFridgeStore((s) => s.progress);
  const profile = useFridgeStore((s) => s.profile);
  const log = useFridgeStore((s) => s.log);
  const notifications = useSettingsStore((s) => s.notifications);
  const { permission } = useNotificationPermission();

  const level = progress?.level ?? 1;
  const xp = progress?.xp ?? 0;
  const stage = buddyStage(level);
  const stageLabel = STAGES.find((s) => s.id === stage)?.label ?? '';
  const upcoming = nextStage(level);
  const lp = levelProgress(xp, level);
  const streakDays = progress?.streakDays ?? 0;
  const freezes = progress?.streakFreezes ?? 0;

  const weekStart = startOfWeek();
  const usedThisWeek = log.filter((l) => l.outcome === 'used' && new Date(l.decidedDate) >= weekStart);
  const rescueDays = new Set(usedThisWeek.map((l) => dayKey(new Date(l.decidedDate))));
  const todayKey = dayKey(new Date());
  const week = DAY_LABELS.map((label, i) => {
    const d = new Date(weekStart);
    d.setDate(d.getDate() + i);
    const key = dayKey(d);
    return { label, lit: rescueDays.has(key), future: key > todayKey, today: key === todayKey };
  });

  const achievements = useAchievements();
  const earned = achievements.filter((a) => a.tier > 0).length;
  // Best four to show off: highest tier first, then closest to the next one.
  const preview = [...achievements]
    .sort((a, b) => b.tier - a.tier || (b.next ? b.value / b.next : 1) - (a.next ? a.value / a.next : 1))
    .slice(0, 4);
  const name = profile?.displayName ?? session?.user.email?.split('@')[0] ?? 'You';

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <ScreenHeader back title="Profile" />

        <Card tone={colors.mint} style={styles.hero}>
          <View style={styles.buddyRing}>
            <Buddy scale={1.1} stage={stage} bob />
          </View>
          <Text style={styles.name}>{name} &amp; Sprout</Text>
          <Text style={styles.level}>
            LEVEL {level} · {stageLabel.toUpperCase()}
          </Text>
          <View style={styles.xp}>
            <ProgressBar value={lp.span ? lp.into / lp.span : 0} />
            <Text style={styles.xpText}>
              {upcoming
                ? `${xp} XP · ${Math.max(0, levelStartXp(upcoming.fromLevel) - xp)} more until ${upcoming.label.toLowerCase()}`
                : `${xp} XP · Sprout is in full bloom`}
            </Text>
          </View>
        </Card>

        <View style={styles.stats}>
          <Stat value={String(streakDays)} label={`day streak · ${freezes} freeze${freezes === 1 ? '' : 's'}`} tone={colors.yellow} />
          <Stat value={String(usedThisWeek.length)} label="saved this week" tone={colors.white} />
        </View>

        <Card shadow="none" style={styles.weekCard}>
          <SectionLabel>This week</SectionLabel>
          <View style={styles.week}>
            {week.map((d, i) => (
              <View key={i} style={styles.day}>
                <View
                  style={[styles.dayBox, d.lit && styles.dayLit, d.future && styles.dayFuture, d.today && !d.lit && styles.dayToday]}
                  accessibilityLabel={`${d.label}: ${d.lit ? 'rescued food' : d.future ? 'coming up' : 'no rescue'}`}
                >
                  <Text style={styles.dayMark}>{d.lit ? '✦' : ''}</Text>
                </View>
                <Text style={styles.dayLabel}>{d.label}</Text>
              </View>
            ))}
          </View>
        </Card>

        <SectionLabel>{`BADGES · ${earned} OF ${achievements.length}`}</SectionLabel>
        <Tappable style={styles.badgeCard} onPress={() => router.push('/achievements')} accessibilityRole="button" accessibilityLabel={`See all achievements. ${earned} of ${achievements.length} badges earned.`}>
          <View style={styles.badges}>
            {preview.map((b) => (
              <View key={b.id} style={styles.badgeCell}>
                <BadgeTile badge={b} />
              </View>
            ))}
          </View>
          <Text style={styles.seeAll}>See all achievements ›</Text>
        </Tappable>

        <Card tone={colors.yellow} style={styles.invite}>
          <Text style={styles.inviteTitle}>INVITE A FRIEND</Text>
          <PixelButton
            label="Share my progress"
            tone="ink"
            small
            onPress={async () => {
              const saved = usedThisWeek.length;
              const shared = await shareText(
                saved > 0
                    ? `I rescued ${saved} item${saved === 1 ? '' : 's'} from my fridge this week with FridgePal 🌱 It's a pixel fridge that reminds you to use food before it goes off.`
                    : `I'm using FridgePal 🌱 a pixel fridge that reminds you to use food before it goes off. Ask me for an invite!`
              ).catch(() => false);
              posthog?.capture('referral_shared', { shared: shared });
            }}
          />
        </Card>

        <View style={styles.group}>
          <Row label="Shared fridges" value="›" onPress={() => router.push({ pathname: '/', params: { household: '1' } })} />
          <Row label="Notifications" value={permission === null ? '…' : notifications.enabled && permission === 'granted' ? `On · ${formatReminderTime(notifications.hour, notifications.minute)} ›` : 'Off ›'} onPress={() => router.push('/nudges')} />
          <Row label="Theme" value={`${theme.name} ›`} onPress={() => router.push('/settings')} />
          <Row label="Account & data" value="›" onPress={() => router.push('/settings')} last />
        </View>

        {supabase && session && !session.user.is_anonymous ? (
          <PixelButton
            label="Sign out"
            tone="plain"
            small
            onPress={async () => {
              await signOutWithSmartReminders();
              router.replace('/sign-in');
            }}
          />
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function Stat({ value, label, tone }: { value: string; label: string; tone: string }) {
  return (
    <View style={[styles.stat, { backgroundColor: tone }]}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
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
  scroll: {
    padding: 17,
    paddingBottom: 40,
    gap: 12,
  },
  hero: {
    alignItems: 'center',
    gap: 8,
    borderWidth: 3,
    paddingVertical: 18,
  },
  buddyRing: {
    width: 104,
    height: 104,
    borderRadius: 52,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
    borderWidth: 3,
    borderColor: colors.ink,
  },
  name: {
    fontFamily: fonts.hand,
    fontSize: 26,
    lineHeight: 26,
    color: colors.ink,
  },
  level: {
    fontFamily: fonts.pixel,
    fontSize: 8,
    color: colors.ink,
  },
  xp: {
    alignSelf: 'stretch',
    gap: 4,
  },
  xpText: {
    fontFamily: fonts.hand,
    fontSize: 17,
    color: colors.ink,
    textAlign: 'right',
  },
  stats: {
    flexDirection: 'row',
    gap: 8,
  },
  stat: {
    flex: 1,
    gap: 4,
    padding: 10,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  statValue: {
    fontFamily: fonts.pixel,
    fontSize: 14,
    color: colors.ink,
  },
  statLabel: {
    fontFamily: fonts.hand,
    fontSize: 16,
    lineHeight: 16,
    color: colors.ink,
  },
  weekCard: {
    gap: 10,
  },
  week: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  day: {
    alignItems: 'center',
    gap: 3,
  },
  dayBox: {
    width: 34,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.paper,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  dayLit: {
    backgroundColor: colors.orange,
  },
  dayFuture: {
    borderStyle: 'dashed',
  },
  dayToday: {
    backgroundColor: colors.expiringBadgeBg,
  },
  dayMark: {
    fontFamily: fonts.pixel,
    fontSize: 8,
    color: colors.ink,
  },
  dayLabel: {
    fontFamily: fonts.pixel,
    fontSize: 6,
    color: colors.inkMuted,
  },
  badgeCard: {
    gap: 10,
    padding: 12,
    backgroundColor: colors.white,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  badges: {
    flexDirection: 'row',
    gap: 8,
  },
  badgeCell: {
    flex: 1,
  },
  seeAll: {
    fontFamily: fonts.hand,
    fontSize: 20,
    color: colors.ink,
    textAlign: 'center',
  },
  invite: {
    gap: 8,
  },
  inviteTitle: {
    fontFamily: fonts.pixel,
    fontSize: 9,
    color: colors.ink,
  },
  inviteBody: {
    fontFamily: fonts.hand,
    fontSize: 18,
    lineHeight: 19,
    color: colors.ink,
  },
  group: {
    backgroundColor: colors.white,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  row: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
  },
  rowBorder: {
    borderBottomWidth: 2,
    borderBottomColor: colors.shelf,
  },
  rowLabel: {
    fontFamily: fonts.hand,
    fontSize: 21,
    color: colors.ink,
  },
  rowValue: {
    fontFamily: fonts.hand,
    fontSize: 18,
    color: colors.inkMuted,
  },
}));

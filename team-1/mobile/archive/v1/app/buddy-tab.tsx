import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Buddy } from '@/components/Buddy';
import { PixelFoodArt } from '@/components/PixelFoodArt';
import { Tappable } from '@/components/Tappable';
import { Card, PixelButton, ProgressBar, ScreenHeader, SectionLabel } from '@/components/ui';
import {
  buddyStage,
  computeBadges,
  dayKey,
  DOLLARS_PER_ITEM,
  levelProgress,
  levelStartXp,
  nextStage,
  STAGES,
  startOfWeek,
} from '@/lib/gamification';
import { useFridgeStore } from '@/store/fridgeStore';
import { colors } from '@/theme/colors';
import { fonts } from '@/theme/fonts';

const DAY_LABELS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

export default function BuddyScreen() {
  const router = useRouter();
  const progress = useFridgeStore((s) => s.progress);
  const log = useFridgeStore((s) => s.log);
  const questCompletions = useFridgeStore((s) => s.questCompletions);
  const claimedCount = useFridgeStore((s) => s.claimedCount);
  const photoAdds = useFridgeStore((s) => s.photoAdds);
  const [picked, setPicked] = useState('first');

  const level = progress?.level ?? 1;
  const xp = progress?.xp ?? 0;
  const stage = buddyStage(level);
  const upcoming = nextStage(level);
  const lp = levelProgress(xp, level);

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
  const mealsThisWeek = questCompletions.filter((q) => q.questId !== 'daily' && new Date(q.createdAt) >= weekStart).length;

  const badges = useMemo(
    () =>
      computeBadges({
        used: log.filter((l) => l.outcome === 'used').map((l) => ({ category: l.category, xp: l.xp ?? 0, at: new Date(l.decidedDate) })),
        tossed: log.filter((l) => l.outcome === 'tossed').map((l) => ({ at: new Date(l.decidedDate) })),
        questCount: questCompletions.filter((q) => q.questId !== 'daily').length,
        streakDays: progress?.streakDays ?? 0,
        claimedCount,
        photoAdds,
      }),
    [log, questCompletions, progress?.streakDays, claimedCount, photoAdds]
  );
  const earned = badges.filter((b) => b.earned).length;
  const selected = badges.find((b) => b.id === picked) ?? badges[0];

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <ScreenHeader
          eyebrow="FRIDGE BUDDY"
          title="SPROUT"
          right={
            <Tappable style={styles.gear} onPress={() => router.push('/settings')} accessibilityRole="button" accessibilityLabel="Settings">
              <Text style={styles.gearText}>⚙</Text>
            </Tappable>
          }
        />

        <Card tone={colors.paper} style={styles.hero}>
          <View style={styles.buddySlot}>
            <Buddy scale={1.25} stage={stage} bob />
          </View>
          <View style={styles.heroText}>
            <Text style={styles.heroLevel}>
              LV {level} · {xp}/{lp.nextAt} XP
            </Text>
            <ProgressBar value={lp.span ? lp.into / lp.span : 0} />
            <Text style={styles.heroBody}>
              {upcoming ? `${Math.max(0, levelStartXp(upcoming.fromLevel) - xp)} XP until Sprout becomes ${upcoming.label.toLowerCase()}` : 'Sprout is in full bloom!'}
            </Text>
            <View style={styles.stages}>
              {STAGES.map((s) => {
                const reached = level >= s.fromLevel;
                const current = s.id === stage;
                return (
                  <View
                    key={s.id}
                    style={[
                      styles.stage,
                      { backgroundColor: current ? colors.yellow : reached ? colors.mint : colors.white, borderStyle: reached ? 'solid' : 'dashed' },
                    ]}
                  >
                    <Text style={styles.stageText}>{s.label}</Text>
                  </View>
                );
              })}
            </View>
          </View>
        </Card>

        <Card shadow="none" style={styles.streakCard}>
          <View style={styles.streakRow}>
            <Text style={styles.streakTitle}>{progress?.streakDays ?? 0} DAY STREAK</Text>
            <View style={styles.freezes}>
              <Text style={styles.freezesText}>
                {progress?.streakFreezes ?? 0} FREEZE{(progress?.streakFreezes ?? 0) === 1 ? '' : 'S'} LEFT
              </Text>
            </View>
          </View>
          <View style={styles.week}>
            {week.map((d, i) => (
              <View key={i} style={styles.day}>
                <View
                  style={[
                    styles.dayBox,
                    d.lit && { backgroundColor: colors.orange },
                    d.future && styles.dayFuture,
                    d.today && !d.lit && styles.dayToday,
                  ]}
                  accessibilityLabel={`${d.label}: ${d.lit ? 'rescued food' : d.future ? 'coming up' : 'no rescue'}`}
                >
                  <Text style={styles.dayMark}>{d.lit ? '✦' : ''}</Text>
                </View>
                <Text style={styles.dayLabel}>{d.label}</Text>
              </View>
            ))}
          </View>
        </Card>

        <View style={styles.section}>
          <SectionLabel>{`BADGES · ${earned} OF ${badges.length}`}</SectionLabel>
          <View style={styles.badges}>
            {badges.map((b) => (
              <Tappable
                key={b.id}
                style={[
                  styles.badge,
                  { backgroundColor: b.earned ? b.tone : colors.paper, borderStyle: b.earned ? 'solid' : 'dashed' },
                  b.id === picked && styles.badgePicked,
                ]}
                onPress={() => setPicked(b.id)}
                accessibilityRole="button"
                accessibilityLabel={`${b.name}${b.earned ? '' : ', locked'}`}
                accessibilityState={{ selected: b.id === picked }}
              >
                <View style={!b.earned && styles.locked}>
                  <PixelFoodArt category={b.iconCategory} name={b.iconName} size={34} />
                </View>
              </Tappable>
            ))}
          </View>
          <Card tone={colors.paper} shadow="none" style={styles.badgeDetail}>
            <Text style={styles.badgeName}>
              {selected.name}
              {selected.earned ? '' : ' · LOCKED'}
            </Text>
            <Text style={styles.badgeDesc}>{selected.desc}</Text>
          </Card>
        </View>

        <View style={styles.stats}>
          <Stat value={String(usedThisWeek.length)} label="SAVED THIS WEEK" tone={colors.mint} />
          <Stat value={`$${usedThisWeek.length * DOLLARS_PER_ITEM}`} label="KEPT (EST.)" tone={colors.yellow} />
          <Stat value={String(mealsThisWeek)} label="QUEST MEALS" tone={colors.accentPink} />
        </View>

        <View style={styles.links}>
          <PixelButton label="HOUSEHOLD" tone="plain" small style={styles.link} onPress={() => router.push('/household')} />
          <PixelButton label="RECAP" tone="plain" small style={styles.link} onPress={() => router.push('/recap')} />
          <PixelButton label="CLOSET" tone="plain" small style={styles.link} onPress={() => router.push('/closet')} />
        </View>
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

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scroll: {
    padding: 17,
    paddingBottom: 40,
    gap: 14,
  },
  gear: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
    borderWidth: 2,
    borderColor: colors.ink,
    shadowColor: colors.ink,
    shadowOffset: { width: 2, height: 2 },
    shadowOpacity: 1,
    shadowRadius: 0,
  },
  gearText: {
    fontSize: 22,
    color: colors.ink,
  },
  hero: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    borderWidth: 3,
  },
  buddySlot: {
    width: 88,
    alignItems: 'center',
  },
  heroText: {
    flex: 1,
    gap: 8,
  },
  heroLevel: {
    fontFamily: fonts.pixel,
    fontSize: 8,
    color: colors.ink,
  },
  heroBody: {
    fontFamily: fonts.hand,
    fontSize: 18,
    lineHeight: 18,
    color: colors.ink,
  },
  stages: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
  },
  stage: {
    paddingHorizontal: 4,
    paddingVertical: 3,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  stageText: {
    fontFamily: fonts.pixel,
    fontSize: 6,
    color: colors.ink,
  },
  streakCard: {
    gap: 10,
  },
  streakRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  streakTitle: {
    fontFamily: fonts.pixel,
    fontSize: 9,
    color: colors.ink,
  },
  freezes: {
    paddingHorizontal: 5,
    paddingVertical: 4,
    backgroundColor: colors.sky,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  freezesText: {
    fontFamily: fonts.pixel,
    fontSize: 6,
    color: colors.ink,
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
  section: {
    gap: 8,
  },
  badges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  badge: {
    width: '22.5%',
    height: 60,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: colors.ink,
  },
  badgePicked: {
    borderWidth: 3,
    shadowColor: colors.ink,
    shadowOffset: { width: 2, height: 2 },
    shadowOpacity: 1,
    shadowRadius: 0,
  },
  locked: {
    opacity: 0.3,
  },
  badgeDetail: {
    gap: 2,
    paddingVertical: 8,
  },
  badgeName: {
    fontFamily: fonts.pixel,
    fontSize: 7,
    color: colors.ink,
  },
  badgeDesc: {
    fontFamily: fonts.hand,
    fontSize: 18,
    color: colors.ink,
  },
  stats: {
    flexDirection: 'row',
    gap: 8,
  },
  stat: {
    flex: 1,
    gap: 4,
    padding: 8,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  statValue: {
    fontFamily: fonts.pixel,
    fontSize: 14,
    color: colors.ink,
  },
  statLabel: {
    fontFamily: fonts.pixel,
    fontSize: 6,
    color: colors.ink,
  },
  links: {
    flexDirection: 'row',
    gap: 8,
  },
  link: {
    flex: 1,
  },
});

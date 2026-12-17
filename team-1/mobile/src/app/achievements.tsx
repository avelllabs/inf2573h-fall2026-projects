import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BadgeTile } from '@/components/BadgeTile';
import { BottomSheet } from '@/components/BottomSheet';
import { ShareCard, shareBadge } from '@/components/ShareCard';
import { Tappable } from '@/components/Tappable';
import { Card, PixelButton, ProgressBar, ScreenHeader, SectionLabel } from '@/components/ui';
import { useAchievements, useHouseholdPlay } from '@/hooks/useAchievements';
import { Achievement, GROUPS } from '@/lib/badges';
import { communityMilestone } from '@/lib/globalImpact';
import { MIXED_FOOD, Slot, SlotGrid } from '@/components/SlotGrid';
import { PixelFlame } from '@/components/PixelFlame';
import { posthog } from '@/lib/posthog';
import { useAuthStore } from '@/store/authStore';
import { useCommunityStore } from '@/store/communityStore';
import { useFridgeStore } from '@/store/fridgeStore';
import { colors } from '@/theme/colors';
import { fonts } from '@/theme/fonts';
import { activeTheme, isPaper, themedStyles, useTheme } from '@/theme/theme';

const COMMUNITY_SLOTS = 20;

export default function AchievementsScreen() {
  useTheme(); // redraw when the theme changes
  const achievements = useAchievements();
  const play = useHouseholdPlay();
  const community = useCommunityStore();
  const profileName = useFridgeStore((s) => s.profile?.displayName);
  const email = useAuthStore((s) => s.session?.user.email);
  const name = profileName ?? email?.split('@')[0] ?? 'Me';
  const [open, setOpen] = useState<Achievement | null>(null);
  const card = useRef<View>(null);

  useEffect(() => {
    posthog?.capture('achievements_viewed');
    void useCommunityStore.getState().load();
  }, []);

  const milestone = community.global ? communityMilestone(community.global.total) : null;
  // Each community slot stands for an equal share of the next goal; your share fills first, in mint.
  const unit = milestone ? milestone.next / COMMUNITY_SLOTS : 1;
  const communitySlots: Slot[] = community.global
    ? Array.from({ length: Math.min(COMMUNITY_SLOTS, Math.floor(community.global.total / unit)) }, (_, i) => ({
        ...MIXED_FOOD[i % MIXED_FOOD.length],
        mine: i < Math.ceil(community.global!.mine / unit),
      }))
    : [];
  // This week's slots are the actual food that was used.
  const weekSlots: Slot[] = play.goal.thisWeek.map((e) => ({ category: e.category, name: e.itemName, mine: e.userId === play.me }));
  const earned = achievements.filter((a) => a.tier > 0).length;
  const golds = achievements.filter((a) => a.tier === a.tierCount && a.tier > 0).length;
  const memberName = (id: string) => (id === play.me ? 'You' : play.members.find((m) => m.userId === id)?.displayName ?? 'Someone');

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <ScreenHeader back title="Achievements" />

        <View style={styles.summary}>
          <Stat value={`${earned}/${achievements.length}`} label="badges earned" />
          <Stat value={String(golds)} label="gold tiers" tone={colors.yellow} />
        </View>

        {community.status === 'ready' && community.global && milestone ? (
          <>
            <SectionLabel>All of FridgePal</SectionLabel>
            <Card tone={colors.sky} style={styles.block}>
              <View style={styles.headRow} accessible accessibilityLabel={`${community.global.total} items used in time by everyone on FridgePal, ${community.global.mine} of them yours. Next goal ${milestone.next}, ${milestone.toGo} to go.`}>
                <Text style={styles.big}>{community.global.total.toLocaleString()}</Text>
                <View style={styles.flag}>
                  <Text style={styles.flagText}>GOAL {milestone.next.toLocaleString()}</Text>
                </View>
              </View>
              <SlotGrid filled={communitySlots} total={COMMUNITY_SLOTS} />
              <View style={styles.legend}>
                <View style={[styles.key, styles.keyMine]} />
                <Text style={styles.rowSub}>you {community.global.mine}</Text>
                <View style={[styles.key, styles.keyAll]} />
                <Text style={styles.rowSub}>everyone</Text>
                <View style={styles.spacer} />
                <Text style={styles.rowSub}>{milestone.toGo} to go</Text>
              </View>
            </Card>
          </>
        ) : null}

        <SectionLabel>{play.members.length > 1 ? 'Your household this week' : 'This week'}</SectionLabel>
        <Card tone={colors.mint} style={styles.block}>
          <View style={styles.headRow} accessible accessibilityLabel={`${play.goal.done} of ${play.goal.target} used in time this week.`}>
            <Text style={styles.big}>
              {play.goal.done}
              <Text style={styles.of}>/{play.goal.target}</Text>
            </Text>
            {play.goal.reached ? (
              <View style={styles.flag}>
                <Text style={styles.flagText}>GOAL HIT!</Text>
              </View>
            ) : null}
          </View>
          <SlotGrid filled={weekSlots} total={Math.min(play.goal.target, 20)} />
          {play.mvp || play.streaks.length ? (
            <View style={styles.people}>
              {play.mvp ? (
                <View style={styles.pill}>
                  <Text style={styles.pillText}>⭐ {memberName(play.mvp.userId)} · {play.mvp.count}</Text>
                </View>
              ) : null}
              {play.streaks.map((s) => (
                <View key={s.member.userId} style={styles.pill}>
                  <PixelFlame size={14} />
                  <Text style={styles.pillText}>
                    {s.member.displayName} · {s.days}
                  </Text>
                </View>
              ))}
            </View>
          ) : (
            <Text style={styles.rowSub}>Invite roommates to fill it together.</Text>
          )}
        </Card>

        {GROUPS.map((g) => {
          const list = achievements.filter((a) => a.group === g.id);
          if (!list.length) return null;
          return (
            <View key={g.id} style={styles.group}>
              <SectionLabel>{g.label}</SectionLabel>
              <View style={styles.grid}>
                {list.map((a) => (
                  <Tappable
                    key={a.id}
                    style={styles.cell}
                    onPress={() => setOpen(a)}
                    accessibilityRole="button"
                    accessibilityLabel={`${a.name}, ${a.tierName.toLowerCase()}. ${a.next ? `${Math.min(a.value, a.next)} of ${a.next}.` : ''}`}
                  >
                    <BadgeTile badge={a} />
                  </Tappable>
                ))}
              </View>
            </View>
          );
        })}
      </ScrollView>

      <BottomSheet visible={open !== null} onClose={() => setOpen(null)}>
        {open ? (
          <View style={styles.sheet}>
            <ShareCard ref={card} badge={open} name={name} />
            <Text style={styles.line}>{open.next ? `Next tier: ${open.goal}` : open.tier ? 'Top tier reached.' : open.goal}</Text>
            {open.next ? (
              <View style={styles.sheetBar}>
                <ProgressBar value={open.value / open.next} />
              </View>
            ) : null}
            {open.tier > 0 ? (
              <PixelButton label="Share this badge" onPress={() => void shareBadge(card.current, open)} />
            ) : (
              <Text style={styles.rowSub}>{open.available ? 'Locked. Keep going!' : `Comes back with the ${open.seasonNote?.toLowerCase()}.`}</Text>
            )}
          </View>
        ) : null}
      </BottomSheet>
    </SafeAreaView>
  );
}

function Stat({ value, label, tone = colors.white }: { value: string; label: string; tone?: string }) {
  return (
    <Card tone={tone} shadow="none" style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.rowSub}>{label}</Text>
    </Card>
  );
}

// Your share of a goal: mint, or the accent tint in the Paper themes (where mint is plain grey).
const mineTone = () => (isPaper(activeTheme()) ? colors.urgentBadgeBg : colors.mint);

const styles = themedStyles(() => ({
  container: { flex: 1, backgroundColor: 'transparent' },
  scroll: { padding: 20, gap: 12, paddingBottom: 40 },
  summary: { flexDirection: 'row', gap: 10 },
  stat: { flex: 1, gap: 2 },
  statValue: { fontFamily: fonts.pixel, fontSize: 18, color: colors.ink },
  block: { gap: 8 },
  big: { fontFamily: fonts.pixel, fontSize: 26, color: colors.ink },
  line: { fontFamily: fonts.hand, fontSize: 21, lineHeight: 22, color: colors.ink },
  rowTitle: { fontFamily: fonts.pixel, fontSize: 9, lineHeight: 14, color: colors.ink },
  rowSub: { fontFamily: fonts.hand, fontSize: 18, lineHeight: 19, color: colors.ink },
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  of: { fontFamily: fonts.pixel, fontSize: 14, color: colors.inkMuted },
  flag: { backgroundColor: colors.ink, paddingHorizontal: 8, paddingVertical: 6 },
  flagText: { fontFamily: fonts.pixel, fontSize: 8, color: colors.yellow },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  key: { width: 14, height: 14, borderWidth: 2, borderColor: colors.ink },
  keyMine: { backgroundColor: mineTone() },
  keyAll: { backgroundColor: colors.white },
  spacer: { flex: 1 },
  people: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 4, backgroundColor: colors.white, borderWidth: 2, borderColor: colors.ink },
  pillText: { fontFamily: fonts.hand, fontSize: 18, color: colors.ink },
  group: { gap: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  cell: { width: '30.5%', paddingVertical: 10, paddingHorizontal: 6, backgroundColor: colors.white, borderWidth: 2, borderColor: colors.ink },
  sheet: { alignItems: 'center', gap: 14, padding: 20 },
  sheetBar: { alignSelf: 'stretch' },
}));

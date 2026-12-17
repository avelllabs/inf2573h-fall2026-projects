import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import React, { useMemo, useState } from 'react';
import { NativeScrollEvent, NativeSyntheticEvent, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ItemActionSheet } from '@/components/ItemActionSheet';
import { EmptySlot, ItemTile } from '@/components/ItemTile';
import { Reward, RewardOverlay } from '@/components/RewardOverlay';
import { Tappable } from '@/components/Tappable';
import { Pips, PixelButton, ProgressBar } from '@/components/ui';
import {
  DAILY_QUEST_TARGET,
  dayKey,
  isAtRisk,
  levelProgress,
  QUEST_BONUS_XP,
  rescueXp,
  SKINS,
  startOfToday,
} from '@/lib/gamification';
import { sortedByUrgency, useFridgeStore, weeklySavedCount } from '@/store/fridgeStore';
import { colors } from '@/theme/colors';
import { fonts } from '@/theme/fonts';
import { daysUntil, FridgeItem, LoggedOutcome } from '@/types/fridge';

type ViewMode = 'fridge' | 'expiring';

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'GOOD MORNING';
  if (hour < 18) return 'GOOD AFTERNOON';
  return 'GOOD EVENING';
}

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

// Today's at-risk rescues: anything used for 15+ XP was due within a day.
function dailyRescues(log: LoggedOutcome[]): number {
  const today = startOfToday();
  return log.filter((l) => l.outcome === 'used' && new Date(l.decidedDate) >= today && (l.xp ?? 0) >= 15).length;
}

export default function FridgeHomeScreen() {
  const router = useRouter();
  const items = useFridgeStore((s) => s.items);
  const log = useFridgeStore((s) => s.log);
  const progress = useFridgeStore((s) => s.progress);
  const skin = SKINS[useFridgeStore((s) => s.profile?.skin ?? 'classic')];
  const questCompletions = useFridgeStore((s) => s.questCompletions);
  const loadDemoData = useFridgeStore((s) => s.loadDemoData);
  const resolveItem = useFridgeStore((s) => s.resolveItem);
  const markHalfLeft = useFridgeStore((s) => s.markHalfLeft);
  const completeQuest = useFridgeStore((s) => s.completeQuest);

  const [viewMode, setViewMode] = useState<ViewMode>('fridge');
  const [selected, setSelected] = useState<FridgeItem | null>(null);
  const [reward, setReward] = useState<Reward | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [pageWidth, setPageWidth] = useState(0);

  const displayItems = useMemo(() => (viewMode === 'expiring' ? sortedByUrgency(items) : items), [items, viewMode]);
  const pages = useMemo(() => chunk(chunk(displayItems, 3), 2), [displayItems]);
  // Paging resets whenever the list changes shape; keying the index avoids a reset effect.
  const pagerKey = `${viewMode}-${displayItems.length}`;
  const [pageState, setPageState] = useState({ key: pagerKey, index: 0 });
  const pageIndex = pageState.key === pagerKey ? pageState.index : 0;

  const atRisk = items.filter(isAtRisk).length;
  const dailyDone = dailyRescues(log);
  const level = progress?.level ?? 1;
  const lp = levelProgress(progress?.xp ?? 0, level);

  function onPageScrollEnd(e: NativeSyntheticEvent<NativeScrollEvent>) {
    if (!pageWidth) return;
    const index = Math.round(e.nativeEvent.contentOffset.x / pageWidth);
    if (index !== pageIndex) {
      Haptics.selectionAsync();
      setPageState({ key: pagerKey, index });
    }
  }

  async function handleUse(item: FridgeItem) {
    setSelected(null);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const xp = rescueXp(daysUntil(item.expiryDate));
    const ok = await resolveItem(item.id, 'used');
    if (!ok) return;

    const state = useFridgeStore.getState();
    const done = dailyRescues(state.log);
    const alreadyClaimed = state.questCompletions.some((q) => q.questId === 'daily' && q.completedOn === dayKey(new Date()));
    let dailyJustCompleted = false;
    if (done >= DAILY_QUEST_TARGET && !alreadyClaimed) {
      const result = await completeQuest('daily', []);
      dailyJustCompleted = result.ok;
    }
    const latest = useFridgeStore.getState();
    setReward({
      item,
      xp,
      dailyDone: done,
      dailyJustCompleted,
      savedThisWeek: weeklySavedCount(latest.log),
      streakDays: latest.progress?.streakDays ?? 1,
    });
  }

  async function handleToss(item: FridgeItem, reason: Parameters<typeof resolveItem>[2]) {
    setSelected(null);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    const ok = await resolveItem(item.id, 'tossed', reason);
    if (ok) setToast('Logged. Your streak is still lit.');
  }

  async function handleHalf(item: FridgeItem) {
    setSelected(null);
    Haptics.selectionAsync();
    const ok = await markHalfLeft(item.id);
    if (ok) setToast(`Marked half left · +5 XP`);
  }

  const dailyClaimedToday = questCompletions.some((q) => q.questId === 'daily' && q.completedOn === dayKey(new Date()));

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.top}>
        <View style={styles.headerRow}>
          <View style={styles.headerText}>
            <Text style={styles.eyebrow}>{greeting()}</Text>
            <Text style={styles.title} accessibilityRole="header">
              FridgeKeeper
            </Text>
          </View>
          <View style={styles.streak} accessibilityLabel={`${progress?.streakDays ?? 0} day streak`}>
            <Flame />
            <Text style={styles.streakText}>{progress?.streakDays ?? 0} DAY STREAK</Text>
          </View>
        </View>

        <View style={styles.hud}>
          <View style={styles.levelChip}>
            <Text style={styles.levelText}>LV {level}</Text>
          </View>
          <View style={styles.hudBar}>
            <ProgressBar value={lp.span ? lp.into / lp.span : 0} />
          </View>
          <Text style={styles.xpText}>
            {progress?.xp ?? 0}/{lp.nextAt} XP
          </Text>
        </View>

        <View style={styles.quest}>
          <View style={styles.questText}>
            <Text style={styles.eyebrow}>DAILY QUEST</Text>
            <Text style={styles.questTitle}>Rescue {DAILY_QUEST_TARGET} items due within a day</Text>
          </View>
          <Pips total={DAILY_QUEST_TARGET} done={Math.min(dailyDone, DAILY_QUEST_TARGET)} />
          <View style={[styles.questReward, dailyClaimedToday && { backgroundColor: colors.mint }]}>
            <Text style={styles.questRewardText}>{dailyClaimedToday ? 'DONE' : `+${QUEST_BONUS_XP} XP`}</Text>
          </View>
        </View>

        <View style={styles.toggle}>
          {(['fridge', 'expiring'] as ViewMode[]).map((mode) => (
            <Tappable
              key={mode}
              style={[styles.toggleTab, viewMode === mode && styles.toggleTabActive]}
              onPress={() => {
                Haptics.selectionAsync();
                setViewMode(mode);
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: viewMode === mode }}
            >
              <Text style={[styles.toggleText, viewMode === mode && styles.toggleTextActive]}>
                {mode === 'fridge' ? 'FRIDGE VIEW' : 'EXPIRING FIRST'}
              </Text>
            </Tappable>
          ))}
        </View>
      </View>

      <View style={[styles.fridgeWindow, { backgroundColor: skin.window }]}>
        <View style={[styles.fridgeHeader, { backgroundColor: skin.header }]}>
          <Text style={[styles.fridgeHeaderText, { color: skin.headerText }]}>FRIDGE</Text>
          {atRisk > 0 ? <Text style={[styles.atRisk, { color: skin.headerText }]}>{atRisk} AT RISK</Text> : null}
        </View>

        {items.length === 0 ? (
          <Animated.View entering={FadeIn.delay(150)} style={[styles.empty, { backgroundColor: skin.inner }]}>
            <Text style={styles.emptyTitle}>Nothing in here yet</Text>
            <Text style={styles.emptyBody}>Scan your groceries, add a few by hand, or load sample items to look around.</Text>
            <View style={styles.emptyActions}>
              <PixelButton label="SCAN FOOD" small onPress={() => router.push('/scan')} />
              <PixelButton label="LOAD SAMPLES" small tone="plain" onPress={loadDemoData} />
            </View>
          </Animated.View>
        ) : (
          <View style={[styles.shelves, { backgroundColor: skin.inner }]} onLayout={(e) => setPageWidth(e.nativeEvent.layout.width)}>
            {pageWidth > 0 && (
              <ScrollView
                key={pagerKey}
                horizontal
                pagingEnabled
                showsHorizontalScrollIndicator={false}
                onMomentumScrollEnd={onPageScrollEnd}
                scrollEventThrottle={16}
              >
                {pages.map((pageRows, p) => (
                  <View key={p} style={[styles.page, { width: pageWidth }]}>
                    {pageRows.map((row, i) => (
                      <View key={i} style={[styles.shelfRow, { borderBottomColor: skin.shelf }]}>
                        {row.map((item) => (
                          <ItemTile key={item.id} item={item} onPress={() => setSelected(item)} />
                        ))}
                        {row.length < 3 && Array.from({ length: 3 - row.length }).map((_, j) => <EmptySlot key={j} />)}
                      </View>
                    ))}
                  </View>
                ))}
              </ScrollView>
            )}
            {pages.length > 1 && (
              <View style={styles.dots}>
                {pages.map((_, i) => (
                  <View key={i} style={[styles.dot, i === pageIndex && styles.dotActive]} />
                ))}
              </View>
            )}
          </View>
        )}

        <View style={[styles.footer, { backgroundColor: skin.foot }]}>
          <View style={styles.foot} />
          <Text style={[styles.footerText, { color: skin.footText }]}>KEEPIN&rsquo; IT COOL</Text>
          <View style={styles.foot} />
        </View>
      </View>

      <Tappable
        style={styles.fab}
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          router.push('/add');
        }}
        accessibilityLabel="Add food"
        accessibilityRole="button"
      >
        <Text style={styles.fabPlus}>+</Text>
      </Tappable>

      {toast ? (
        <Animated.View entering={FadeIn} style={styles.toast}>
          <Text style={styles.toastText}>{toast}</Text>
          <Tappable style={styles.toastButton} onPress={() => setToast(null)} accessibilityRole="button">
            <Text style={styles.toastButtonText}>OK</Text>
          </Tappable>
        </Animated.View>
      ) : null}

      <ItemActionSheet
        item={selected}
        onClose={() => setSelected(null)}
        onUse={handleUse}
        onToss={handleToss}
        onHalf={handleHalf}
        onDetails={(item) => {
          setSelected(null);
          router.push({ pathname: '/item/[id]', params: { id: item.id } });
        }}
      />
      <RewardOverlay reward={reward} onClose={() => setReward(null)} />
    </SafeAreaView>
  );
}

function Flame() {
  return (
    <View style={styles.flame} accessibilityElementsHidden>
      <View style={styles.flameOuter} />
      <View style={styles.flameInner} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  top: {
    paddingHorizontal: 20,
    paddingTop: 8,
    gap: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  headerText: {
    flexShrink: 1,
    gap: 6,
  },
  eyebrow: {
    fontFamily: fonts.pixel,
    fontSize: 7,
    color: colors.inkMuted,
  },
  title: {
    fontFamily: fonts.pixel,
    fontSize: 17,
    color: colors.ink,
  },
  streak: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 9,
    paddingVertical: 6,
    backgroundColor: colors.yellow,
    borderWidth: 2,
    borderColor: colors.ink,
    shadowColor: colors.ink,
    shadowOffset: { width: 2, height: 2 },
    shadowOpacity: 1,
    shadowRadius: 0,
  },
  streakText: {
    fontFamily: fonts.pixel,
    fontSize: 8,
    color: colors.ink,
  },
  flame: {
    width: 12,
    height: 14,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  flameOuter: {
    position: 'absolute',
    bottom: 0,
    width: 12,
    height: 14,
    backgroundColor: colors.orange,
    borderWidth: 2,
    borderColor: colors.ink,
    borderTopLeftRadius: 6,
    borderTopRightRadius: 2,
  },
  flameInner: {
    width: 4,
    height: 5,
    marginBottom: 2,
    backgroundColor: colors.red,
  },
  hud: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  levelChip: {
    paddingHorizontal: 7,
    paddingVertical: 5,
    backgroundColor: colors.mint,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  levelText: {
    fontFamily: fonts.pixel,
    fontSize: 8,
    color: colors.ink,
  },
  hudBar: {
    flex: 1,
  },
  xpText: {
    fontFamily: fonts.pixel,
    fontSize: 7,
    color: colors.ink,
  },
  quest: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    backgroundColor: colors.white,
    borderWidth: 2,
    borderColor: colors.ink,
    shadowColor: colors.mintDark,
    shadowOffset: { width: 3, height: 3 },
    shadowOpacity: 1,
    shadowRadius: 0,
  },
  questText: {
    flex: 1,
    gap: 4,
  },
  questTitle: {
    fontFamily: fonts.hand,
    fontSize: 19,
    lineHeight: 18,
    color: colors.ink,
  },
  questReward: {
    paddingHorizontal: 6,
    paddingVertical: 5,
    backgroundColor: colors.yellow,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  questRewardText: {
    fontFamily: fonts.pixel,
    fontSize: 7,
    color: colors.ink,
  },
  toggle: {
    flexDirection: 'row',
    gap: 3,
    padding: 3,
    backgroundColor: colors.shelf,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: 8,
  },
  toggleTab: {
    flex: 1,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 4,
  },
  toggleTabActive: {
    backgroundColor: colors.white,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  toggleText: {
    fontFamily: fonts.pixel,
    fontSize: 7,
    color: colors.inkMuted,
  },
  toggleTextActive: {
    color: colors.ink,
  },
  fridgeWindow: {
    flex: 1,
    marginHorizontal: 17,
    marginTop: 12,
    marginBottom: 20,
    borderWidth: 2.5,
    borderColor: colors.ink,
    borderTopLeftRadius: 21,
    borderTopRightRadius: 21,
    borderBottomLeftRadius: 13,
    borderBottomRightRadius: 13,
    overflow: 'hidden',
  },
  fridgeHeader: {
    height: 36,
    borderBottomWidth: 2.5,
    borderBottomColor: colors.ink,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  fridgeHeaderText: {
    fontFamily: fonts.pixel,
    fontSize: 9,
    letterSpacing: 2,
  },
  atRisk: {
    fontFamily: fonts.pixel,
    fontSize: 7,
  },
  shelves: {
    flex: 1,
  },
  page: {
    paddingTop: 16,
    paddingHorizontal: 10,
    gap: 14,
  },
  shelfRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'flex-end',
    paddingBottom: 12,
    borderBottomWidth: 5,
  },
  dots: {
    position: 'absolute',
    bottom: 8,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#9CC8D5',
  },
  dotActive: {
    width: 16,
    backgroundColor: colors.ink,
  },
  footer: {
    height: 28,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 22,
  },
  foot: {
    width: 18,
    height: 9,
    backgroundColor: colors.ink,
  },
  footerText: {
    fontFamily: fonts.pixel,
    fontSize: 6,
  },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    gap: 10,
  },
  emptyTitle: {
    fontFamily: fonts.hand,
    fontSize: 24,
    color: colors.ink,
  },
  emptyBody: {
    fontFamily: fonts.hand,
    fontSize: 18,
    color: colors.inkMuted,
    textAlign: 'center',
  },
  emptyActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
  },
  fab: {
    position: 'absolute',
    right: 24,
    bottom: 30,
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: colors.yellow,
    borderWidth: 2.5,
    borderColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.ink,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 1,
    shadowRadius: 0,
  },
  fabPlus: {
    fontSize: 32,
    lineHeight: 34,
    color: colors.ink,
    fontWeight: '700',
  },
  toast: {
    position: 'absolute',
    left: 20,
    right: 20,
    bottom: 104,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: 14,
    backgroundColor: colors.ink,
  },
  toastText: {
    flex: 1,
    fontFamily: fonts.hand,
    fontSize: 20,
    color: colors.background,
  },
  toastButton: {
    minWidth: 52,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toastButtonText: {
    fontFamily: fonts.pixel,
    fontSize: 8,
    color: colors.yellow,
  },
});

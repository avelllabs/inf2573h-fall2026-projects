import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSharedValue } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { HomePager } from '@/components/HomePager';
import { HouseholdDropdown } from '@/components/HouseholdDropdown';
import { Buddy, PLAY_SPROUT } from '@/components/Buddy';
import { hitButton, HoldMenu, holdLayout, HoldState, Rect } from '@/components/HoldMenu';
import { EmptySlot, ItemTile, TileHold } from '@/components/ItemTile';
import { StreakIcon } from '@/components/StreakIcon';
import { FirstFridgePrompt } from '@/components/FirstFridgePrompt';
import { PixelFoodArt } from '@/components/PixelFoodArt';
import { StreakSheet } from '@/components/StreakSheet';
import { SponsoredRecipeCard } from '@/components/SponsoredRecipeCard';
import { AddFoodSheet } from '@/components/AddFoodSheet';
import { Tappable } from '@/components/Tappable';
import { TossReasonSheet } from '@/components/TossReasonSheet';
import { PixelButton } from '@/components/ui';
import { buddyStage, matchQuests, QUEST_BONUS_XP, QuestMatch, rescueXp, streakStatus } from '@/lib/gamification';
import { posthog } from '@/lib/posthog';
import { matchAiRecipes } from '@/lib/recipes';
import { firstImpression, pickSponsored, SPONSORED_QUESTS, sponsorProps } from '@/lib/sponsored';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store/authStore';
import { useFeedbackStore } from '@/store/feedbackStore';
import { useFridgeLook } from '@/hooks/useFridgeLook';
import { staleItems } from '@/lib/fridgeCheck';
import { sortedByUrgency, useFridgeStore, weeklySavedCount } from '@/store/fridgeStore';
import { useSettingsStore } from '@/store/settingsStore';
import { colors } from '@/theme/colors';
import { fonts } from '@/theme/fonts';
import { daysUntil, FoodCategory, FridgeItem } from '@/types/fridge';
import { activeTheme, isPaper, themed, themedConst, themedStyles, useTheme } from '@/theme/theme';
import { PLAY, paperHome as PH, playHome as YH } from '@/theme/homeStyles';
import { PRINT } from '@/theme/print';
import { PlusIcon, SortIcon, SproutBean, StreakBurst } from '@/components/ThemeIcons';

type Tab = 'fridge' | 'recipes';
type SortMode = 'expiry' | 'category' | 'recent';
type GroupId = 'dairy' | 'produce' | 'meat' | 'bakery' | 'leftovers' | 'drinks' | 'other';

// Category chips. Paper prints them all on plain stock; the other themes tint each one.
const GROUPS: { id: GroupId; label: string; tone: string; categories: FoodCategory[] }[] = themedConst(() => {
  const plain = isPaper(activeTheme());
  const tone = (c: string) => (plain ? colors.white : c);
  return [
    { id: 'dairy', label: 'Dairy & eggs', tone: tone(colors.sky), categories: ['dairy', 'cheese', 'egg'] },
    { id: 'produce', label: 'Produce', tone: tone(colors.mint), categories: ['produce'] },
    { id: 'meat', label: 'Meat & fish', tone: tone(colors.accentPink), categories: ['meat'] },
    { id: 'bakery', label: 'Bakery', tone: tone('#FFE3B0'), categories: ['bread'] },
    { id: 'leftovers', label: 'Leftovers', tone: tone('#E6DBF5'), categories: ['leftovers'] },
    { id: 'drinks', label: 'Drinks', tone: tone(colors.expiringBadgeBg), categories: ['beverage'] },
    { id: 'other', label: 'Other', tone: colors.paper, categories: ['condiment', 'other'] },
  ];
});

const FRIDGE_BORDER_WIDTH = 2.5;
const FRIDGE_TOP_RADIUS = 21;
const FRIDGE_BOTTOM_RADIUS = 13;

const SORTS: { id: SortMode; label: string }[] = [
  { id: 'expiry', label: 'Use soon' },
  { id: 'category', label: 'Category' },
  { id: 'recent', label: 'Newest' },
];

function groupOf(item: FridgeItem): GroupId {
  return GROUPS.find((g) => g.categories.includes(item.category))?.id ?? 'other';
}

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

function dayBadge(item: FridgeItem) {
  const d = daysUntil(item.expiryDate);
  if (d < 0) return { label: 'OVERDUE', bg: colors.todayBadgeBg };
  if (d === 0) return { label: 'TODAY', bg: colors.todayBadgeBg };
  if (d === 1) return { label: '1 DAY', bg: colors.urgentBadgeBg };
  return { label: `${d} DAYS`, bg: d <= 3 ? colors.expiringBadgeBg : colors.freshBadgeBg };
}

export default function HomeScreen() {
  const theme = useTheme();
  const paper = isPaper(theme);
  const play = theme.id === 'play';
  const router = useRouter();
  const params = useLocalSearchParams<{ tab?: string; household?: string; toss?: string }>();
  const signedOut = useAuthStore((s) => s.session === null);
  const isTest = useAuthStore((s) => s.session?.user.is_anonymous === true);
  const onboarded = useSettingsStore((s) => s.onboarded);
  const items = useFridgeStore((s) => s.items);
  const progress = useFridgeStore((s) => s.progress);
  const profile = useFridgeStore((s) => s.profile);
  const look = useFridgeLook();
  const loadDemoData = useFridgeStore((s) => s.loadDemoData);
  const resolveItem = useFridgeStore((s) => s.resolveItem);
  const aiRecipes = useFridgeStore((s) => s.aiRecipes);
  const aiStatus = useFridgeStore((s) => s.aiRecipesStatus);
  const loadAiRecipes = useFridgeStore((s) => s.loadAiRecipes);
  const refreshesLeft = useFridgeStore((s) => s.aiRefreshesLeft);
  const loadStatus = useFridgeStore((s) => s.loadStatus);
  const syncError = useFridgeStore((s) => s.syncError);
  const liveConnected = useFridgeStore((s) => s.liveConnected);
  const fridgeReady = !supabase || loadStatus === 'ready';
  const staleCount = useMemo(() => staleItems(items).length, [items]);
  const [localHouseholdOpen, setHouseholdOpen] = useState(false);
  const householdOpen = localHouseholdOpen || params.household === '1';
  const syncFromServer = useFridgeStore((s) => s.syncFromServer);

  const tab: Tab = params.tab === 'recipes' ? 'recipes' : 'fridge';
  const [group, setGroup] = useState<GroupId | 'all'>('all');
  const [sort, setSort] = useState<SortMode>('expiry');
  const [tossing, setTossing] = useState<FridgeItem | null>(null);
  // "Tossed" on the Lock Screen opens here, straight at the reason step.
  const linkedToss = params.toss ? items.find((i) => i.id === params.toss) ?? null : null;
  const tossTarget = tossing ?? linkedToss;
  function closeToss() {
    setTossing(null);
    if (params.toss) router.setParams({ toss: undefined });
  }
  const [hold, setHold] = useState<HoldState | null>(null);
  const holdRef = useRef<HoldState | null>(null);
  const justHeld = useRef(false);
  const fingerX = useSharedValue(0);
  const fingerY = useSharedValue(0);
  // Where the hold overlay sits on screen; gesture coordinates are window-relative.
  const overlayRef = useRef<View>(null);
  const [area, setArea] = useState<Rect>({ x: 0, y: 0, width: 0, height: 0 });
  const [refreshing, setRefreshing] = useState<Tab | null>(null);
  const reward = useFeedbackStore((s) => s.reward);
  const acting = useFeedbackStore((s) => s.acting);
  const [pendingItem, setPendingItem] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);

  const level = progress?.level ?? 1;
  const streak = streakStatus(progress);
  const streakPending = streak.state === 'at_risk' || streak.state === 'saver';
  const [streakOpen, setStreakOpen] = useState(false);
  const urgent = items.filter((i) => daysUntil(i.expiryDate) <= 1);
  const recipes = useMemo(() => matchQuests(items), [items]);
  const aiMatches = useMemo(() => matchAiRecipes(aiRecipes, items), [aiRecipes, items]);
  // Sponsored recipes only appear when they use food already in the fridge (see lib/sponsored.ts).
  const groceryStores = useSettingsStore((s) => s.groceryStores);
  const featured = useMemo(
    () => pickSponsored(matchQuests(items, SPONSORED_QUESTS), groceryStores.map((store) => store.name)),
    [items, groceryStores],
  );
  useEffect(() => {
    if (tab !== 'recipes') return;
    for (const f of featured) {
      if (firstImpression(f.match.quest.id)) posthog?.capture('sponsored_recipe_shown', sponsorProps(f));
    }
  }, [tab, featured]);

  // Opening the Recipes tab only fetches the household's saved ideas. The server makes a new batch by
  // itself only on a later day, when more food is close to its date; anything else is "new ideas".
  useEffect(() => {
    if (tab !== 'recipes') return;
    const timer = setTimeout(() => loadAiRecipes(), 600);
    return () => clearTimeout(timer);
  }, [tab, loadAiRecipes]);
  const outOfIdeas = aiStatus === 'limit' || refreshesLeft === 0;

  // Show the level-up moment once per new level (not on first load of an existing account).
  useEffect(() => {
    if (progress === null || reward || acting) return;
    const { lastSeenLevel, setLastSeenLevel } = useSettingsStore.getState();
    if (lastSeenLevel !== null && level > lastSeenLevel) router.push('/level-up');
    if (lastSeenLevel === null || level > lastSeenLevel) setLastSeenLevel(level);
  }, [level, progress, router, reward, acting]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: items.length };
    for (const item of items) c[groupOf(item)] = (c[groupOf(item)] ?? 0) + 1;
    return c;
  }, [items]);

  const sections = useMemo(() => {
    const visible = items.filter((i) => group === 'all' || groupOf(i) === group);
    if (sort === 'expiry') {
      const sorted = sortedByUrgency(visible);
      const soon = sorted.filter((i) => daysUntil(i.expiryDate) <= 2);
      const later = sorted.filter((i) => daysUntil(i.expiryDate) > 2);
      return [
        { key: 'soon', title: 'USE SOON', urgent: true, items: soon },
        { key: 'later', title: 'LATER', urgent: false, items: later },
      ].filter((s) => s.items.length > 0);
    }
    if (sort === 'category') {
      return GROUPS.map((g) => ({
        key: g.id,
        title: g.label.toUpperCase(),
        urgent: false,
        items: sortedByUrgency(visible.filter((i) => groupOf(i) === g.id)),
      })).filter((s) => s.items.length > 0);
    }
    const recent = [...visible].sort((a, b) => new Date(b.addedDate).getTime() - new Date(a.addedDate).getTime());
    return recent.length ? [{ key: 'recent', title: 'NEWEST', urgent: false, items: recent }] : [];
  }, [items, group, sort]);

    // Sign in first; onboarding only runs once, for an account that hasn't done it yet.
  if (supabase && signedOut) return <Redirect href="/sign-in" />;
  if (supabase && profile && !profile.onboarded) return <Redirect href="/onboarding" />;
  if (!supabase && !onboarded) return <Redirect href="/onboarding" />;

  function chooseTab(next: Tab) {
    if (next === tab) return;
    Haptics.selectionAsync();
    router.setParams({ tab: next });
  }

  async function refresh(which: Tab) {
    setRefreshing(which);
    // Pulling to refresh never spends a "new ideas" go; it just reloads what's saved.
    if (which === 'fridge') await syncFromServer();
    else await loadAiRecipes();
    setRefreshing(null);
  }

  // Hold an item for the Pinterest-style menu; release over an action to do it, anywhere else to cancel.
  const tileHold: TileHold = {
    fingerX,
    fingerY,
    onStart(item, x, y) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      holdRef.current = holdLayout(item, x, y, area);
      setHold(holdRef.current);
    },
    onEnd(item, x, y) {
      const current = holdRef.current;
      holdRef.current = null;
      setHold(null);
      // A hold ends with a touch-up; don't let that also open the item.
      justHeld.current = true;
      setTimeout(() => (justHeld.current = false), 400);
      const action = current ? hitButton(current, x, y) : null;
      if (action) tileHold.onAction(item, action);
    },
    onAction(item, action) {
      if (action === 'used') handleUse(item);
      else setTossing(item);
    },
  };

  function openItem(item: FridgeItem) {
    if (justHeld.current) return;
    router.push({ pathname: '/item/[id]', params: { id: item.id } });
  }

  function cycleSort() {
    Haptics.selectionAsync();
    const i = SORTS.findIndex((s) => s.id === sort);
    setSort(SORTS[(i + 1) % SORTS.length].id);
  }

  async function handleUse(item: FridgeItem) {
    const feedback = useFeedbackStore.getState();
    if (feedback.acting) return;
    feedback.setActing(true); setPendingItem(item.id);
    try {
      const ok = await resolveItem(item.id, 'used');
      if (!ok) return;
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      const latest = useFridgeStore.getState();
      const logged = latest.log.find((entry) => entry.name === item.name && entry.outcome === 'used');
      feedback.setReward({ item, xp: logged?.xp ?? rescueXp(daysUntil(item.expiryDate)), savedThisWeek: weeklySavedCount(latest.log), streakDays: latest.progress?.streakDays ?? 1 });
    } finally { setPendingItem(null); feedback.setActing(false); }
  }

  async function handleToss(item: FridgeItem, reason: Parameters<typeof resolveItem>[2]) {
    const feedback = useFeedbackStore.getState();
    if (feedback.acting) return;
    closeToss(); feedback.setActing(true); setPendingItem(item.id);
    try {
      const ok = await resolveItem(item.id, 'tossed', reason);
      if (ok) { Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning); feedback.setNotice(`${item.name} tossed. No XP lost.`); }
    } finally { setPendingItem(null); feedback.setActing(false); }
  }

  const sortLabel = SORTS.find((s) => s.id === sort)!.label;
  const groupLabel = group === 'all' ? null : GROUPS.find((g) => g.id === group)!.label;

  const renderRecipe = (m: QuestMatch) => (
    <View key={m.quest.id} style={styles.recipe}>
      <View style={styles.recipeTop}>
        <Text style={styles.recipeTitle}>{m.quest.title}</Text>
        <View style={styles.recipeChips}>
          <View style={styles.savesChip} accessibilityLabel={`Saves ${m.items.length} items`}>
            <Text style={styles.savesChipText}>SAVES {m.items.length}</Text>
          </View>
          <View style={styles.xpChip}>
            <Text style={styles.xpChipText}>+{QUEST_BONUS_XP} XP</Text>
          </View>
        </View>
      </View>
      <Text style={styles.recipeMeta}>
        {m.quest.minutes} min{m.atRiskCount > 0 ? ` · ${m.atRiskCount} to use soon` : ''}
      </Text>
      <View style={styles.uses}>
        {m.items.map((item) => {
          const b = dayBadge(item);
          return (
            <View key={item.id} style={styles.use}>
              <PixelFoodArt category={item.category} name={item.name} size={28} />
              <Text style={styles.useName} numberOfLines={1}>
                {item.name}
              </Text>
              <View style={[styles.useBadge, { backgroundColor: b.bg }]}>
                <Text style={styles.useBadgeText}>{b.label}</Text>
              </View>
            </View>
          );
        })}
      </View>
      <Text style={styles.recipeMeta}>
        {m.missing.length > 0 ? `Also needs: ${m.missing.join(', ').toLowerCase()}. ` : ''}
        {m.quest.pantry.length > 0 ? `Pantry: ${m.quest.pantry.join(', ')}` : ''}
      </Text>
      <PixelButton label="Cook this" small onPress={() => router.push({ pathname: '/quest/[id]', params: { id: m.quest.id } })} />
    </View>
  );

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <View style={[styles.header, paper && PH.header, play && YH.header]}>
        <View style={styles.headerText}>
          {isTest ? <Text style={[styles.eyebrow, styles.testEyebrow]}>TEST PROFILE</Text> : null}
          <HouseholdDropdown open={householdOpen} onOpenChange={(open) => {
            setHouseholdOpen(open);
            if (open) { setHold(null); holdRef.current = null; setTossing(null); useFeedbackStore.getState().clear(); }
            if (!open) router.setParams({ household: undefined });
          }} />
        </View>
        <Tappable
          style={[styles.streak, streakPending && styles.streakPending, paper && PH.streak, play && YH.streak]}
          onPress={() => {
            setStreakOpen(true);
            posthog?.capture('streak_opened', { state: streak.state, days: streak.days });
          }}
          accessibilityRole="button"
          accessibilityLabel={`${streak.days} day streak${streakPending ? ', rescue something today to keep it' : ''}`}
        >
          {play ? <StreakBurst size={52} ink={PLAY.ink} /> : <StreakIcon theme={theme} size={paper ? 13 : undefined} />}
          <Text style={[styles.streakText, paper && PH.streakText, play && YH.streakText]}>{paper ? `${streak.days}d` : streak.days}</Text>
          {streakPending ? (
            <View style={styles.streakAlert}>
              <Text style={styles.streakAlertText}>!</Text>
            </View>
          ) : null}
        </Tappable>
        <Tappable
          style={[styles.avatar, paper && PH.avatar, play && YH.avatar]}
          onPress={() => router.push('/profile')}
          accessibilityRole="button"
          accessibilityLabel={`Your profile, level ${level}`}
        >
          {/* The same Sprout as on the profile page, in this theme's look (components/Buddy.tsx). */}
          {play ? (
            <SproutBean size={34} colors={PLAY_SPROUT} stage={buddyStage(level)} />
          ) : (
            <View style={styles.avatarBuddy} pointerEvents="none">
              <Buddy scale={paper ? 0.36 : 0.42} stage={buddyStage(level)} />
            </View>
          )}
          <View style={[styles.levelTag, paper && PH.levelTag, play && YH.levelTag]}>
            <Text style={[styles.levelTagText, paper && PH.levelTagText, play && YH.levelTagText]}>LV{level}</Text>
          </View>
        </Tappable>
      </View>

      {!fridgeReady ? <View style={{ flex: 1, padding: 24, justifyContent: 'center', gap: 20 }}>
        {loadStatus !== 'error' ? <ActivityIndicator accessibilityLabel="Loading selected fridge" color={colors.ink} /> : null}
        <Text style={themed({ fontFamily: fonts.hand, fontSize: 24, color: colors.ink })} accessibilityRole={syncError ? 'alert' : undefined}>{syncError ?? 'Loading your fridge…'}</Text>
        {loadStatus === 'error' ? <PixelButton label="Retry loading fridge" onPress={() => void syncFromServer()} /> : null}
      </View> : <>
      {supabase && !liveConnected ? <Text style={themed({ fontFamily: fonts.hand, fontSize: 18, color: colors.inkMuted, paddingHorizontal: 20 })}>Live updates reconnecting.</Text> : null}
      {staleCount > 0 ? (
        <Tappable style={styles.checkBanner} onPress={() => router.push('/fridge-check')} accessibilityRole="button" accessibilityLabel={`${staleCount} items need a quick check`}>
          <Text style={styles.checkText}>
            {staleCount} item{staleCount === 1 ? '' : 's'} need{staleCount === 1 ? 's' : ''} a quick check
          </Text>
          <Text style={styles.checkGo}>CHECK ›</Text>
        </Tappable>
      ) : null}
      <View style={[styles.tabs, paper && PH.tabs, play && YH.tabs]} accessibilityRole="tablist">
        {(['fridge', 'recipes'] as Tab[]).map((t, ti) => {
          const on = tab === t;
          const count = t === 'fridge' ? urgent.length : aiMatches.length + recipes.length;
          return (
            <Tappable
              key={t}
              style={[
                styles.tab,
                on && styles.tabOn,
                paper && PH.tab,
                paper && ti > 0 && PH.tabDivider,
                play && YH.tab,
                play && on && YH.tabOn,
              ]}
              onPress={() => chooseTab(t)}
              scaleTo={0.98}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              accessibilityLabel={
                t === 'fridge' ? `Fridge items, ${urgent.length} expiring by tomorrow` : `Recipes, ${aiMatches.length + recipes.length} match your fridge`
              }
            >
              <Text style={[styles.tabText, on && styles.tabTextOn, paper && PH.tabText, paper && on && PH.tabTextOn, play && YH.tabText]}>
                {play ? (t === 'fridge' ? 'Fridge items' : 'Recipes') : t === 'fridge' ? 'FRIDGE ITEMS' : 'RECIPES'}
              </Text>
              {count > 0 ? (
                <View
                  style={[
                    styles.tabBadge,
                    t === 'fridge' ? styles.tabBadgeAlert : styles.tabBadgeCount,
                    paper && (t === 'fridge' ? PH.tabBadgeAlert : PH.tabBadgeCount),
                    play && YH.tabBadge,
                    play && t !== 'fridge' && YH.tabBadgeCount,
                  ]}
                >
                  <Text style={[styles.tabBadgeText, paper && PH.tabBadgeText, paper && t !== 'fridge' && PH.tabBadgeCountText, play && YH.tabBadgeText]}>
                    {t === 'fridge' ? `${count} EXPIRING` : count}
                  </Text>
                </View>
              ) : null}
              {paper && on ? <View style={PH.tabUnderline} pointerEvents="none" /> : null}
            </Tappable>
          );
        })}
      </View>

      <HomePager page={tab === 'recipes' ? 1 : 0} onPageChange={(page) => chooseTab(page === 0 ? 'fridge' : 'recipes')} scrollEnabled={!hold}>
        <View style={[styles.panel, paper && PH.panel, play && YH.panel]}>
          {items.length > 0 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsBar} contentContainerStyle={[styles.chips, paper && PH.chips, play && YH.chips]}>
              {[{ id: 'all' as const, label: 'All', tone: colors.white }, ...GROUPS.filter((g) => counts[g.id])].map((g) => {
                const on = group === g.id;
                return (
                  <Tappable
                    key={g.id}
                    style={[
                      styles.chip,
                      { backgroundColor: on ? colors.ink : g.tone },
                      paper && PH.chip,
                      paper && on && PH.chipOn,
                      play && YH.chip,
                      play && { backgroundColor: on ? PLAY.ink : (PLAY.chips[g.id] ?? g.tone) },
                    ]}
                    onPress={() => {
                      Haptics.selectionAsync();
                      setGroup(g.id);
                    }}
                    scaleTo={0.96}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={`${g.label}, ${counts[g.id] ?? 0} items`}
                  >
                    <Text style={[styles.chipText, on && styles.chipTextOn, paper && PH.chipText, paper && on && PH.chipTextOn, play && YH.chipText, play && on && YH.chipTextOn]}>
                      {g.label} <Text style={[styles.chipCount, paper && PH.chipCount, paper && on && PH.chipCountOn, play && YH.chipCount]}>{counts[g.id] ?? 0}</Text>
                    </Text>
                  </Tappable>
                );
              })}
            </ScrollView>
          ) : null}

          <View style={[styles.fridge, paper && PH.fridge, play && YH.fridge]}>
            <View style={[styles.fridgeSurface, { backgroundColor: look.window }, paper && PH.fridgeSurface, play && YH.fridgeSurface]}>
              <View style={[styles.fridgeHeader, { backgroundColor: look.header }, paper && PH.fridgeHeader, play && YH.fridgeHeader]}>
                <Text style={[styles.fridgeHeaderText, { color: look.headerText }, paper && PH.fridgeHeaderText, play && YH.fridgeHeaderText]}>
                  {paper || play ? 'Fridge' : 'FRIDGE'}
                </Text>
                {items.length > 0 ? (
                  <Tappable
                    style={[styles.sortButton, paper && PH.sortButton, play && YH.sortButton]}
                    onPress={cycleSort}
                    scaleTo={0.96}
                    accessibilityRole="button"
                    accessibilityLabel={`Sort: ${sortLabel}. Tap to change`}
                  >
                    {paper || play ? <SortIcon size={12} color={paper ? PRINT.ink2 : PLAY.ink} width={paper ? 1.6 : 2.6} /> : null}
                    <Text style={[styles.sortText, paper && PH.sortText, play && YH.sortText]}>
                      {paper ? sortLabel.toUpperCase() : play ? sortLabel : `⇅ ${sortLabel.toUpperCase()}`}
                    </Text>
                  </Tappable>
                ) : null}
              </View>
              <ScrollView
                directionalLockEnabled
                nestedScrollEnabled
                style={[styles.fridgeInner, { backgroundColor: look.inner }, paper && PH.fridgeInner, play && YH.fridgeInner]}
                contentContainerStyle={[styles.fridgeInnerContent, paper && PH.fridgeInnerContent, play && YH.fridgeInnerContent]}
                refreshControl={<RefreshControl refreshing={refreshing === 'fridge'} onRefresh={() => refresh('fridge')} tintColor={colors.ink} />}
              >
                {items.length === 0 ? (
                  <View style={styles.empty}>
                    <Text style={styles.emptyTitle}>Your fridge is empty</Text>
                    <View style={styles.emptyLinks}>
                      {__DEV__ ? (
                        <Tappable style={styles.textLink} onPress={loadDemoData} accessibilityRole="button">
                          <Text style={styles.textLinkText}>Load samples</Text>
                        </Tappable>
                      ) : null}
                    </View>
                  </View>
                ) : sections.length === 0 ? (
                  <View style={styles.empty}>
                    <Text style={styles.emptyBody}>No {groupLabel?.toLowerCase()} in here.</Text>
                  </View>
                ) : (
                  sections.map((section) => (
                    <View key={section.key}>
                      <View style={[styles.shelfLabel, paper && PH.shelfLabel, play && YH.shelfLabel, play && !section.urgent && YH.shelfLabelLater]}>
                        <Text
                          style={[
                            styles.shelfLabelText,
                            section.urgent && styles.shelfLabelUrgent,
                            paper && PH.shelfLabelText,
                            paper && section.urgent && PH.shelfLabelUrgent,
                            play && YH.shelfLabelText,
                            play && section.urgent && YH.shelfLabelUrgent,
                          ]}
                        >
                          {play ? section.title.charAt(0) + section.title.slice(1).toLowerCase() : section.title} · {section.items.length}
                        </Text>
                      </View>
                      {chunk(section.items, 3).map((row, i) => {
                        const cells = [
                          ...row.map((item) => (
                            <ItemTile key={item.id} item={item} onPress={() => openItem(item)} hold={tileHold} held={hold?.item.id === item.id} pending={pendingItem === item.id} />
                          )),
                          ...Array.from({ length: 3 - row.length }).map((_, j) => <EmptySlot key={`empty-${j}`} />),
                        ];
                        return (
                          <View key={i} style={[styles.shelf, { borderBottomColor: look.shelf }, paper && PH.shelf, play && YH.shelf]}>
                            {paper || play
                              ? cells.map((cell, ci) => (
                                  <View key={cell.key} style={[paper ? PH.cell : YH.cell, paper && ci > 0 && PH.cellDivider]}>
                                    {cell}
                                  </View>
                                ))
                              : cells}
                          </View>
                        );
                      })}
                    </View>
                  ))
                )}
              </ScrollView>
              {paper ? (
                // The design's 3px double rule: two 1px lines with a 1px gap.
                <View style={PH.foot}>
                  <View style={PH.footLine} />
                  <View style={PH.footGap} />
                  <View style={PH.footLine} />
                </View>
              ) : (
                <View style={[styles.fridgeFoot, { backgroundColor: look.foot }, play && YH.foot]}>
                  <View style={[styles.footBlock, play && YH.footBlock]} />
                  <View style={[styles.footBlock, play && YH.footBlock]} />
                </View>
              )}
            </View>
          </View>
        </View>
        <View style={styles.panel}>
            <ScrollView
              directionalLockEnabled
              nestedScrollEnabled
              contentContainerStyle={styles.recipesList}
              refreshControl={<RefreshControl refreshing={refreshing === 'recipes'} onRefresh={() => refresh('recipes')} tintColor={colors.ink} />}
            >
              {featured.length > 0 ? (
                <>
                  <View style={styles.aiHeader}>
                    <Text style={styles.shelfLabelText}>FEATURED</Text>
                  </View>
                  {featured.map((f) => (
                    <SponsoredRecipeCard key={f.match.quest.id} sponsored={f} />
                  ))}
                </>
              ) : null}
              <View style={styles.aiHeader}>
                <Text style={styles.shelfLabelText}>QUICK IDEAS · 20 MIN OR LESS</Text>
                <Tappable
                  style={styles.aiRefresh}
                  onPress={() => loadAiRecipes(true)}
                  disabled={aiStatus === 'loading' || outOfIdeas}
                  accessibilityRole="button"
                  accessibilityLabel={outOfIdeas ? 'No new recipe ideas left today' : refreshesLeft === null ? 'Get new recipe ideas' : `Get new recipe ideas, ${refreshesLeft} left today`}
                >
                  <Text style={styles.aiRefreshText}>
                    {aiStatus === 'loading' ? 'THINKING…' : outOfIdeas ? 'BACK TOMORROW' : refreshesLeft === null ? 'NEW IDEAS' : `NEW IDEAS · ${refreshesLeft}`}
                  </Text>
                </Tappable>
              </View>
              {aiMatches.length > 0 ? (
                <>
                  {aiMatches.map(renderRecipe)}
                </>
              ) : aiStatus === 'loading' ? (
                <View style={styles.aiPlaceholder}>
                  <Text style={styles.emptyBody}>Loading recipes…</Text>
                </View>
              ) : aiStatus === 'error' && items.length >= 2 ? (
                <Text style={styles.aiCaption}>Couldn&rsquo;t load new recipes.</Text>
              ) : null}
              {recipes.length > 0 ? (
                <>
                  <View style={styles.aiHeader}>
                    <Text style={styles.shelfLabelText}>CLASSICS</Text>
                  </View>
                  {recipes.map(renderRecipe)}
                </>
              ) : aiMatches.length === 0 && aiStatus !== 'loading' ? (
                <View style={styles.recipesEmpty}>
                  <Text style={styles.emptyTitle}>No recipes yet</Text>
                  <Text style={styles.emptyBody}>Needs 2 fridge items.</Text>
                </View>
              ) : null}
            </ScrollView>
        </View>
      </HomePager>

      <View style={[styles.bottomBar, { backgroundColor: look.page }, paper && PH.bottomBar, play && YH.bottomBar]}>
        {paper ? (
          <Tappable style={PH.cta} onPress={() => setAddOpen(true)} scaleTo={0.98} accessibilityRole="button" accessibilityLabel="Add food">
            <View style={PH.ctaPlus}>
              <PlusIcon size={14} color={PRINT.onAccent} width={2} />
            </View>
            <Text style={PH.ctaText}>ADD FOOD</Text>
          </Tappable>
        ) : play ? (
          <Pressable onPress={() => setAddOpen(true)} accessibilityRole="button" accessibilityLabel="Add food" style={({ pressed }) => [YH.cta, pressed && YH.ctaPressed]}>
            <View style={YH.ctaPlus}>
              <Text style={YH.ctaPlusText}>+</Text>
            </View>
            <Text style={YH.ctaText}>Add food</Text>
          </Pressable>
        ) : (
          <PixelButton label="+ Add food" tone="reward" style={styles.flex} onPress={() => setAddOpen(true)} />
        )}
      </View>

      </>}
      <View
        ref={overlayRef}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
        onLayout={() => overlayRef.current?.measureInWindow((x, y, width, height) => setArea({ x, y, width, height }))}
      >
        <HoldMenu hold={fridgeReady ? hold : null} area={area} fingerX={fingerX} fingerY={fingerY} />
      </View>
      <TossReasonSheet item={fridgeReady ? tossTarget : null} onClose={closeToss} onToss={handleToss} />
      <AddFoodSheet visible={fridgeReady && addOpen} onClose={() => setAddOpen(false)}
        onManual={() => { setAddOpen(false); router.push('/add'); }}
        onScan={() => { setAddOpen(false); router.push('/scan'); }} />
      <StreakSheet visible={streakOpen} status={streak} onClose={() => setStreakOpen(false)} />
      <FirstFridgePrompt />
    </SafeAreaView>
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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  headerText: {
    flex: 1,
    gap: 6,
  },
  eyebrow: {
    fontFamily: fonts.pixel,
    fontSize: 7,
    color: colors.inkMuted,
  },
  testEyebrow: {
    color: colors.red,
  },
  title: {
    fontFamily: fonts.pixel,
    fontSize: 17,
    color: colors.ink,
  },
  streak: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 32,
    paddingHorizontal: 8,
    backgroundColor: colors.yellow,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  streakPending: {
    backgroundColor: colors.paper,
  },
  streakAlert: {
    position: 'absolute',
    top: -8,
    right: -8,
    width: 16,
    height: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.red,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  streakAlertText: {
    fontFamily: fonts.pixel,
    fontSize: 7,
    color: colors.white,
  },
  streakText: {
    fontFamily: fonts.pixel,
    fontSize: 9,
    color: colors.ink,
  },
  avatar: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: colors.mint,
    borderWidth: 3,
    borderColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarBuddy: {
    width: 44,
    height: 44,
    borderRadius: 22,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  levelTag: {
    position: 'absolute',
    right: -8,
    bottom: -6,
    paddingHorizontal: 3,
    paddingVertical: 2,
    backgroundColor: colors.ink,
  },
  levelTagText: {
    fontFamily: fonts.pixel,
    fontSize: 6,
    color: colors.yellow,
  },
  tabs: {
    flexDirection: 'row',
    gap: 3,
    marginHorizontal: 20,
    marginTop: 14,
    padding: 3,
    backgroundColor: colors.shelf,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: 10,
  },
  tab: {
    flex: 1,
    minHeight: 56,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 6,
    borderRadius: 7,
  },
  tabBadge: {
    paddingHorizontal: 4,
    paddingVertical: 3,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  tabBadgeAlert: {
    backgroundColor: colors.todayBadgeBg,
  },
  tabBadgeCount: {
    backgroundColor: colors.yellow,
  },
  tabBadgeText: {
    fontFamily: fonts.pixel,
    fontSize: 6,
    color: colors.ink,
  },
  tabOn: {
    backgroundColor: colors.white,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  tabText: {
    fontFamily: fonts.pixel,
    fontSize: 8,
    color: colors.inkMuted,
  },
  tabTextOn: {
    color: colors.ink,
  },
  panel: {
    flex: 1,
    gap: 10,
    paddingTop: 10,
  },
  chipsBar: {
    flexGrow: 0,
  },
  chips: {
    gap: 8,
    paddingHorizontal: 20,
  },
  chip: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRadius: 20,
  },
  chipText: {
    fontFamily: fonts.hand,
    fontSize: 19,
    color: colors.ink,
  },
  chipTextOn: {
    color: colors.background,
  },
  chipCount: {
    opacity: 0.7,
  },
  sortButton: {
    minHeight: 30,
    justifyContent: 'center',
    paddingHorizontal: 8,
    backgroundColor: colors.white,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  sortText: {
    fontFamily: fonts.pixel,
    fontSize: 7,
    color: colors.ink,
  },
  fridge: {
    flex: 1,
    marginHorizontal: 17,
    marginBottom: 10,
    padding: FRIDGE_BORDER_WIDTH,
    backgroundColor: colors.ink,
    borderTopLeftRadius: FRIDGE_TOP_RADIUS,
    borderTopRightRadius: FRIDGE_TOP_RADIUS,
    borderBottomLeftRadius: FRIDGE_BOTTOM_RADIUS,
    borderBottomRightRadius: FRIDGE_BOTTOM_RADIUS,
    overflow: 'hidden',
  },
  // Inset the content curve by the frame thickness so fills cannot cover its corners.
  fridgeSurface: {
    flex: 1,
    borderTopLeftRadius: FRIDGE_TOP_RADIUS - FRIDGE_BORDER_WIDTH,
    borderTopRightRadius: FRIDGE_TOP_RADIUS - FRIDGE_BORDER_WIDTH,
    borderBottomLeftRadius: FRIDGE_BOTTOM_RADIUS - FRIDGE_BORDER_WIDTH,
    borderBottomRightRadius: FRIDGE_BOTTOM_RADIUS - FRIDGE_BORDER_WIDTH,
    overflow: 'hidden',
  },
  fridgeHeader: {
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: 16,
    paddingRight: 8,
    borderBottomWidth: 2.5,
    borderBottomColor: colors.ink,
  },
  fridgeHeaderText: {
    fontFamily: fonts.pixel,
    fontSize: 9,
    letterSpacing: 2,
  },
  fridgeInner: {
    flex: 1,
  },
  fridgeInnerContent: {
    paddingHorizontal: 10,
    paddingBottom: 14,
  },
  shelfLabel: {
    paddingTop: 12,
    paddingBottom: 4,
    paddingHorizontal: 4,
  },
  shelfLabelText: {
    fontFamily: fonts.pixel,
    fontSize: 7,
    color: colors.inkMuted,
  },
  shelfLabelUrgent: {
    color: colors.expired,
  },
  shelf: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'flex-end',
    paddingTop: 18,
    paddingBottom: 10,
    borderBottomWidth: 5,
  },
  fridgeFoot: {
    height: 28,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 22,
  },
  footBlock: {
    width: 18,
    height: 9,
    backgroundColor: colors.ink,
  },
  fridgeFootText: {
    fontFamily: fonts.pixel,
    fontSize: 6,
  },
  empty: {
    alignItems: 'center',
    paddingVertical: 36,
    paddingHorizontal: 18,
    gap: 10,
  },
  emptyTitle: {
    fontFamily: fonts.hand,
    fontSize: 24,
    color: colors.ink,
  },
  emptyBody: {
    fontFamily: fonts.hand,
    fontSize: 19,
    lineHeight: 20,
    color: colors.inkMuted,
    textAlign: 'center',
  },
  emptyLinks: {
    flexDirection: 'row',
    gap: 18,
  },
  textLink: {
    minHeight: 44,
    justifyContent: 'center',
  },
  textLinkText: {
    fontFamily: fonts.hand,
    fontSize: 19,
    color: colors.ink,
    textDecorationLine: 'underline',
  },
  recipesLead: {
    fontFamily: fonts.hand,
    fontSize: 20,
    lineHeight: 21,
    color: colors.ink,
    paddingHorizontal: 20,
  },
  aiHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 20,
    marginTop: 4,
  },
  aiRefresh: {
    paddingHorizontal: 8,
    paddingVertical: 6,
    backgroundColor: colors.mint,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  aiRefreshText: {
    fontFamily: fonts.pixel,
    fontSize: 7,
    color: colors.ink,
  },
  aiCaption: {
    fontFamily: fonts.hand,
    fontSize: 16,
    color: colors.inkMuted,
    marginHorizontal: 20,
  },
  aiPlaceholder: {
    marginHorizontal: 20,
    paddingVertical: 24,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: colors.inkMuted,
  },
  recipesList: {
    gap: 12,
    paddingBottom: 16,
  },
  recipesEmpty: {
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 20,
    paddingVertical: 28,
    paddingHorizontal: 16,
    borderWidth: 2,
    borderColor: colors.ink,
    borderStyle: 'dashed',
  },
  recipe: {
    gap: 8,
    marginHorizontal: 20,
    padding: 14,
    backgroundColor: colors.white,
    borderWidth: 2,
    borderColor: colors.ink,
    shadowColor: colors.mintDark,
    shadowOffset: { width: 3, height: 3 },
    shadowOpacity: 1,
    shadowRadius: 0,
  },
  recipeTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  recipeTitle: {
    flex: 1,
    fontFamily: fonts.pixel,
    fontSize: 10,
    lineHeight: 15,
    color: colors.ink,
  },
  recipeChips: {
    alignItems: 'flex-end',
    gap: 4,
  },
  savesChip: {
    paddingHorizontal: 5,
    paddingVertical: 4,
    backgroundColor: colors.mint,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  savesChipText: {
    fontFamily: fonts.pixel,
    fontSize: 7,
    color: colors.ink,
  },
  xpChip: {
    paddingHorizontal: 5,
    paddingVertical: 4,
    backgroundColor: colors.yellow,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  xpChipText: {
    fontFamily: fonts.pixel,
    fontSize: 7,
    color: colors.ink,
  },
  recipeMeta: {
    fontFamily: fonts.hand,
    fontSize: 18,
    lineHeight: 19,
    color: colors.inkMuted,
  },
  uses: {
    flexDirection: 'row',
    gap: 6,
  },
  use: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
    paddingVertical: 6,
    backgroundColor: colors.paper,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  useName: {
    fontFamily: fonts.hand,
    fontSize: 16,
    color: colors.ink,
    maxWidth: '92%',
  },
  useBadge: {
    paddingHorizontal: 3,
    paddingVertical: 2,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  useBadgeText: {
    fontFamily: fonts.pixel,
    fontSize: 6,
    color: colors.ink,
  },
  checkBanner: {
    marginHorizontal: 20,
    marginBottom: 8,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    backgroundColor: colors.expiringBg,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  checkText: { fontFamily: fonts.hand, fontSize: 20, color: colors.ink },
  checkGo: { fontFamily: fonts.pixel, fontSize: 8, color: colors.ink },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 6,
    borderTopWidth: 2,
    borderTopColor: colors.ink,
  },
  addButton: {
    width: 54,
    height: 54,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
    borderWidth: 2,
    borderColor: colors.ink,
    shadowColor: colors.ink,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 1,
    shadowRadius: 0,
  },
  addPlus: {
    fontSize: 28,
    lineHeight: 30,
    fontWeight: '700',
    color: colors.ink,
  },
  toast: {
    position: 'absolute',
    left: 20,
    right: 20,
    bottom: 96,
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
}));

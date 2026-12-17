import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import React, { useState } from 'react';
import { Modal, ScrollView, Text, View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BottomSheet } from '@/components/BottomSheet';
import { Confetti } from '@/components/Confetti';
import { PixelFoodArt } from '@/components/PixelFoodArt';
import { SponsorNote } from '@/components/SponsoredRecipeCard';
import { Tappable } from '@/components/Tappable';
import { Card, PixelButton, ScreenHeader, SectionLabel } from '@/components/ui';
import { matchQuests, QUEST_BONUS_XP, QuestMatch, QUESTS, tierFor } from '@/lib/gamification';
import { matchAiRecipes } from '@/lib/recipes';
import { isMyStore, isSponsoredId, SPONSORED_QUESTS, sponsorFor } from '@/lib/sponsored';
import { useFridgeStore } from '@/store/fridgeStore';
import { useSettingsStore } from '@/store/settingsStore';
import { colors } from '@/theme/colors';
import { fonts } from '@/theme/fonts';
import { daysUntil, FridgeItem } from '@/types/fridge';
import { pixelOr, themedStyles, useTheme } from '@/theme/theme';

function badgeFor(item: FridgeItem) {
  const d = daysUntil(item.expiryDate);
  if (d < 0) return { label: 'OVERDUE', bg: colors.todayBadgeBg };
  if (d === 0) return { label: 'TODAY', bg: colors.todayBadgeBg };
  if (d === 1) return { label: '1 DAY', bg: colors.urgentBadgeBg };
  if (d <= 3) return { label: `${d} DAYS`, bg: colors.expiringBadgeBg };
  return { label: 'FRESH', bg: colors.freshBg };
}

export default function QuestScreen() {
  useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const completeQuest = useFridgeStore((s) => s.completeQuest);
  const currentItems = useFridgeStore((s) => s.items);
  // Snapshot the recipe and its ingredients when the quest starts so finishing it doesn't reshuffle the list.
  const [match] = useState<QuestMatch | undefined>(() => {
    const { items, aiRecipes } = useFridgeStore.getState();
    if (QUESTS.some((q) => q.id === id)) return matchQuests(items).find((m) => m.quest.id === id);
    if (isSponsoredId(id)) return matchQuests(items, SPONSORED_QUESTS).find((m) => m.quest.id === id);
    return matchAiRecipes(aiRecipes, items).find((m) => m.quest.id === id);
  });
  const quest = match?.quest ?? QUESTS.find((q) => q.id === id) ?? SPONSORED_QUESTS.find((q) => q.id === id);
  const sponsor = sponsorFor(id);
  const myStores = useSettingsStore((s) => s.groceryStores);
  const ingredients = match?.items ?? [];
  const [done, setDone] = useState<boolean[]>(() => (quest ? quest.steps.map(() => false) : []));
  const [finishing, setFinishing] = useState(false);
  const [result, setResult] = useState<{ xp: number } | null>(null);
  const [confirming, setConfirming] = useState(false);
  // Which ingredients the cook used up; anything unticked stays in the fridge.
  const [usedIds, setUsedIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  if (!quest) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.center}>
          <Text style={styles.body}>Recipe unavailable.</Text>
          <PixelButton label="Back to recipes" onPress={() => router.dismissTo({ pathname: '/', params: { tab: 'recipes' } })} />
        </View>
      </SafeAreaView>
    );
  }

  const doneCount = done.filter(Boolean).length;
  const inFridge = (item: FridgeItem) => currentItems.some((current) => current.id === item.id);
  const available = ingredients.length > 0 && ingredients.every(inFridge);
  const usedItems = ingredients.filter((item) => usedIds.includes(item.id));
  const usedAvailable = usedItems.length > 0 && usedItems.every(inFridge);
  const rescuedCount = usedItems.filter((i) => tierFor(daysUntil(i.expiryDate)) === 'rescued').length;
  const savedCount = usedItems.filter((i) => tierFor(daysUntil(i.expiryDate)) === 'saved').length;
  const resultChip = [`+${result?.xp ?? 0} XP`, rescuedCount ? `${rescuedCount} RESCUED` : null, savedCount ? `${savedCount} SAVED` : null, '+1 MEAL']
    .filter(Boolean)
    .join(' · ');

  function openConfirm() {
    setError(null);
    setUsedIds(ingredients.filter(inFridge).map((i) => i.id));
    setConfirming(true);
  }

  function toggleUsed(id: string) {
    Haptics.selectionAsync();
    setUsedIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));
  }

  async function finish() {
    if (finishing || !usedAvailable) return;
    setFinishing(true); setError(null);
    try {
      const res = await completeQuest(quest!.id, usedItems.map((i) => i.id));
      if (res.ok) { setResult({ xp: res.xp }); setConfirming(false); Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); }
      else setError("We couldn't save that. Check your connection and try again.");
    } catch { setError("We couldn't save that. Check your connection and try again."); }
    finally { setFinishing(false); }
  }

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <ScreenHeader back eyebrow={`Recipe · ${quest.minutes} min · +${QUEST_BONUS_XP} XP bonus`} title={quest.title} />

        {sponsor ? <SponsorNote sponsor={sponsor} myStore={isMyStore(sponsor, myStores.map((store) => store.name))} /> : null}

        <Card tone={colors.mint} style={styles.fromFridge}>
          <SectionLabel>From your fridge</SectionLabel>
          {ingredients.length === 0 ? (
            <Text style={styles.body}>These ingredients are no longer in your fridge.</Text>
          ) : (
            <View style={styles.ingredients}>
              {ingredients.map((item) => {
                const badge = badgeFor(item);
                return (
                  <View key={item.id} style={styles.ingredient}>
                    <PixelFoodArt category={item.category} name={item.name} size={34} />
                    <Text style={styles.ingredientName} numberOfLines={1}>
                      {item.name}
                    </Text>
                    <View style={[styles.badge, { backgroundColor: badge.bg }]}>
                      <Text style={styles.badgeText}>{badge.label}</Text>
                    </View>
                  </View>
                );
              })}
            </View>
          )}
          <Text style={styles.pantry}>Pantry: {quest.pantry.join(', ')}</Text>
        </Card>

        <View style={styles.stepsHeader}>
          <SectionLabel>Steps</SectionLabel>
          <Text style={styles.stepsCount}>
            {doneCount}/{quest.steps.length}
          </Text>
        </View>
        {quest.steps.map((step, i) => (
          <Tappable
            key={step}
            style={[styles.step, done[i] && styles.stepDone]}
            onPress={() => {
              Haptics.selectionAsync();
              setDone((d) => d.map((v, j) => (j === i ? !v : v)));
            }}
            scaleTo={0.98}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: done[i] }}
          >
            <View style={[styles.check, done[i] && styles.checkOn]}>
              <Text style={styles.checkMark}>{done[i] ? '✓' : ''}</Text>
            </View>
            <Text style={[styles.stepText, done[i] && styles.stepTextDone]}>{step}</Text>
          </Tappable>
        ))}

        <PixelButton
          label="I cooked it!"
          disabled={!available || finishing}
          loading={finishing}
          onPress={openConfirm}
        />
      </ScrollView>

      <BottomSheet visible={confirming && result === null} onClose={() => { if (!finishing) setConfirming(false); }} backgroundColor={colors.paper}>
        <View style={styles.sheet}>
          <View style={styles.sheetHeading}>
            <Text style={styles.confirmTitle} accessibilityRole="header">COOKED IT?</Text>
            <Tappable onPress={() => setConfirming(false)} disabled={finishing} style={styles.close} accessibilityRole="button" accessibilityLabel="Close">
              <Text style={styles.closeText}>×</Text>
            </Tappable>
          </View>
          <Text style={styles.sheetHint}>Tick what you used up. Anything left over stays in your fridge.</Text>
          <View style={styles.usedList}>
            {ingredients.map((item) => {
              const on = usedIds.includes(item.id);
              const gone = !inFridge(item);
              const badge = badgeFor(item);
              return (
                <Tappable
                  key={item.id}
                  style={[styles.usedRow, on && styles.usedRowOn, gone && styles.usedRowGone]}
                  onPress={() => toggleUsed(item.id)}
                  disabled={gone || finishing}
                  scaleTo={0.98}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on, disabled: gone }}
                  accessibilityLabel={gone ? `${item.name}, already out of your fridge` : `${item.name}, ${on ? 'used up' : 'staying in the fridge'}`}
                >
                  <PixelFoodArt category={item.category} name={item.name} size={36} />
                  <View style={styles.usedText}>
                    <Text style={styles.usedName} numberOfLines={1}>{item.name}</Text>
                    <Text style={styles.usedSub}>{gone ? 'Already gone' : on ? 'Used up' : 'Stays in the fridge'}</Text>
                  </View>
                  <View style={[styles.badge, { backgroundColor: badge.bg }]}>
                    <Text style={styles.badgeText}>{badge.label}</Text>
                  </View>
                  <View style={[styles.check, on && styles.checkOn]}>
                    <Text style={styles.checkMark}>{on ? '✓' : ''}</Text>
                  </View>
                </Tappable>
              );
            })}
          </View>
          {!available ? <Text style={styles.sheetNote} accessibilityRole="alert">Some of this is already out of your fridge.</Text> : null}
          {error ? <Text style={styles.sheetNote} accessibilityRole="alert">{error}</Text> : null}
          <PixelButton label="Yes, I cooked it" onPress={finish} loading={finishing} disabled={!usedAvailable || finishing} />
          <Text style={styles.sheetFoot}>
            {usedItems.length === 0
              ? 'Tick at least one item you used up.'
              : `${usedItems.length} item${usedItems.length === 1 ? '' : 's'} will leave your fridge.`}
          </Text>
        </View>
      </BottomSheet>

      <Modal visible={result !== null} animationType="fade" onRequestClose={() => router.dismissTo({ pathname: '/', params: { tab: 'recipes' } })}>
        <View style={styles.complete}>
          <Confetti />
          <Animated.View entering={ZoomIn.delay(100)} style={styles.inkChip}>
            <Text style={styles.inkChipText}>{resultChip}</Text>
          </Animated.View>
          <Animated.Text entering={ZoomIn} style={styles.completeTitle} accessibilityRole="header">
            MEAL{'\n'}COOKED!
          </Animated.Text>
          <View style={styles.completeSprites}>
            {usedItems.map((item) => (
              <PixelFoodArt key={item.id} category={item.category} name={item.name} size={52} />
            ))}
          </View>
          <Text style={styles.body}>{listNames(usedItems.map((i) => i.name))}, used up.</Text>
          <PixelButton label="Back to recipes" style={styles.stretch} onPress={() => router.dismissTo({ pathname: '/', params: { tab: 'recipes' } })} />
        </View>
      </Modal>
    </SafeAreaView>
  );
}

// "Cheese, spinach and eggs"
function listNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

const styles = themedStyles(() => ({
  sheet: { paddingHorizontal: 24, paddingTop: 8, paddingBottom: 20, gap: 12 },
  sheetHeading: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  confirmTitle: { flex: 1, fontFamily: fonts.pixel, fontSize: 11, lineHeight: 16, color: colors.ink },
  close: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: colors.ink,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: { fontSize: 26, lineHeight: 28, color: colors.ink },
  sheetHint: { fontFamily: fonts.hand, fontSize: 19, color: colors.inkMuted },
  usedList: { gap: 8 },
  usedRow: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: colors.white,
    borderWidth: 2,
    borderColor: colors.ink,
    shadowColor: colors.ink,
    shadowOffset: { width: 2, height: 2 },
    shadowOpacity: 1,
    shadowRadius: 0,
  },
  usedRowOn: { backgroundColor: pixelOr('#DFF3DF', colors.freshBg) },
  usedRowGone: { opacity: 0.5, shadowOpacity: 0 },
  usedText: { flex: 1, gap: 1 },
  usedName: { fontFamily: fonts.hand, fontSize: 21, color: colors.ink },
  usedSub: { fontFamily: fonts.hand, fontSize: 16, color: colors.inkMuted },
  sheetNote: { fontFamily: fonts.hand, fontSize: 18, color: colors.ink },
  sheetFoot: { fontFamily: fonts.hand, fontSize: 17, color: colors.inkMuted, textAlign: 'center' },
  container: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  scroll: {
    padding: 17,
    gap: 12,
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    padding: 24,
    gap: 16,
  },
  body: {
    fontFamily: fonts.hand,
    fontSize: 20,
    color: colors.ink,
    textAlign: 'center',
  },
  fromFridge: {
    gap: 8,
    borderWidth: 3,
  },
  ingredients: {
    flexDirection: 'row',
    gap: 8,
  },
  ingredient: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
    paddingVertical: 6,
    backgroundColor: colors.paper,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  ingredientName: {
    fontFamily: fonts.hand,
    fontSize: 17,
    color: colors.ink,
    maxWidth: '92%',
  },
  badge: {
    paddingHorizontal: 3,
    paddingVertical: 2,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  badgeText: {
    fontFamily: fonts.pixel,
    fontSize: 6,
    color: colors.ink,
  },
  pantry: {
    fontFamily: fonts.hand,
    fontSize: 17,
    color: colors.ink,
  },
  stepsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  stepsCount: {
    fontFamily: fonts.pixel,
    fontSize: 7,
    color: colors.ink,
  },
  step: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: colors.white,
    borderWidth: 2,
    borderColor: colors.ink,
    shadowColor: colors.ink,
    shadowOffset: { width: 2, height: 2 },
    shadowOpacity: 1,
    shadowRadius: 0,
  },
  stepDone: {
    backgroundColor: pixelOr('#DFF3DF', colors.freshBg),
    shadowOpacity: 0,
  },
  check: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  checkOn: {
    backgroundColor: colors.green,
  },
  checkMark: {
    fontFamily: fonts.pixel,
    fontSize: 9,
    color: colors.ink,
  },
  stepText: {
    flex: 1,
    fontFamily: fonts.hand,
    fontSize: 20,
    lineHeight: 20,
    color: colors.ink,
  },
  stepTextDone: {
    textDecorationLine: 'line-through',
  },
  complete: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
    gap: 16,
  },
  inkChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: colors.ink,
  },
  inkChipText: {
    fontFamily: fonts.pixel,
    fontSize: 9,
    color: colors.yellow,
  },
  completeTitle: {
    fontFamily: fonts.pixel,
    fontSize: 20,
    lineHeight: 30,
    color: colors.ink,
    textAlign: 'center',
  },
  completeSprites: {
    flexDirection: 'row',
    gap: 8,
  },
  stretch: {
    alignSelf: 'stretch',
  },
}));

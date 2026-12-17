import { Redirect, useFocusEffect, useIsFocused, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';
import ReanimatedSwipeable from 'react-native-gesture-handler/ReanimatedSwipeable';
import Animated, { FadeOut, LinearTransition } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CATEGORY_LABELS, CategoryPicker } from '@/components/CategoryPicker';
import { ExpiryField } from '@/components/ExpiryField';
import { dateAfterDays } from '@/lib/expiry';
import { daysUntil } from '@/types/fridge';
import { PixelFoodArt } from '@/components/PixelFoodArt';
import { Tappable } from '@/components/Tappable';
import { Card, PixelButton, ScreenHeader } from '@/components/ui';
import { findRebuys } from '@/lib/fridgeCheck';
import { posthog } from '@/lib/posthog';
import { scanLabel } from '@/lib/scanLabel';
import { groupByStorage, isOutOfFridge, outOfFridgeCounts } from '@/lib/scanStorage';
import { supabase } from '@/lib/supabase';
import { needsScanReview, ScanItem, useScanStore } from '@/store/scanStore';
import { useFridgeStore } from '@/store/fridgeStore';
import { colors } from '@/theme/colors';
import { fonts } from '@/theme/fonts';
import { themedStyles, useTheme } from '@/theme/theme';

export default function ScanReviewScreen() {
  useTheme();
  const router = useRouter();
  const isFocused = useIsFocused();
  const source = useScanStore((s) => s.source);
  const items = useScanStore((s) => s.items);
  const scanId = useScanStore((s) => s.scanId);
  const reviewTiming = useScanStore((s) => s.reviewTiming);
  const recordedReview = useRef(false);
  const [listLaidOut, setListLaidOut] = useState(false);
  useEffect(() => {
    if (!isFocused || !listLaidOut || !reviewTiming || recordedReview.current) return;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        recordedReview.current = true;
        const now = performance.now();
        posthog?.capture('scan_review_rendered', {
          scan_input: reviewTiming.route,
          trace_id: reviewTiming.traceId ?? null,
          scan_to_review_ms: Math.round(now - reviewTiming.started),
          review_navigation_ms: Math.round(now - reviewTiming.navigationStarted),
        });
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [isFocused, listLaidOut, reviewTiming]);
  const updateItem = useScanStore((s) => s.updateItem);
  const setCategory = useScanStore((s) => s.setCategory);
  const addBlank = useScanStore((s) => s.addBlank);
  const removeItem = useScanStore((s) => s.removeItem);
  const clear = useScanStore((s) => s.clear);
  const [picking, setPicking] = useState<string | null>(null);
  const addItems = useFridgeStore((s) => s.addItems);
  const fridgeItems = useFridgeStore((s) => s.items);
  const resolveItem = useFridgeStore((s) => s.resolveItem);
  // Old copies of food being bought again. Ticked = "finished the old one", logged as used on save.
  // Past-date copies start ticked (almost always gone); fresher ones are left for the person to say.
  const [finished, setFinished] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  // Scanned items swiped away. Fridge ones count as removed corrections, same as unticked ones;
  // counter/pantry items start unticked, so swiping one away is a skip, not a correction.
  const [swiped, setSwiped] = useState<ScanItem[]>([]);
  const swipedAway = swiped.filter((i) => !isOutOfFridge(i.storage)).length;
  const swipedOutside = swiped.length - swipedAway;

  useFocusEffect(useCallback(() => () => clear(), [clear]));

  if (items.length === 0) return isFocused && !saving ? <Redirect href="/scan" /> : null;

  const chosen = items.filter((i) => i.selected && i.name.trim());
  const pickingItem = items.find((i) => i.key === picking) ?? null;
  const unsure = items.filter(needsScanReview).length;
  const { cold, outside } = groupByStorage(items);
  const rebuys = [...new Map([...findRebuys(chosen, fridgeItems).values()].map((i) => [i.id, i])).values()];
  const isFinished = (id: string) => finished[id] ?? daysUntil(fridgeItems.find((i) => i.id === id)?.expiryDate ?? '') < 0;

  async function save() {
    if (saving) return;
    setSaving(true);
    const ok = await addItems(
      chosen.map((i) => {
        const expiry = new Date();
        expiry.setDate(expiry.getDate() + i.days);
        return { name: i.name.trim(), category: i.category, quantity: i.quantity, expiryDate: expiry.toISOString(), source };
      })
    );
    if (!ok) return setSaving(false);
    const closed = rebuys.filter((r) => isFinished(r.id));
    for (const old of closed) await resolveItem(old.id, 'used');
    setSaving(false);
    if (rebuys.length) posthog?.capture('scan_rebuys', { found: rebuys.length, finished: closed.length });
    posthog?.capture('scan_confirmed', {
      method: source,
      items_detected: items.length,
      items_confirmed: chosen.length,
      ...outOfFridgeCounts(items, swipedOutside),
    });
    // How often people had to fix the scanner's guesses: a rough accuracy measure for receipts vs photos.
    // Counter/pantry items start unticked, so leaving them out isn't a correction (counted above).
    const detected = items.filter((i) => i.original && !isOutOfFridge(i.storage));
    const corrections = {
      renamed: chosen.filter((i) => i.original && i.name.trim() !== i.original.name).length,
      retyped: chosen.filter((i) => i.original && i.category !== i.original.category).length,
      added: chosen.filter((i) => !i.original).length,
      removed: detected.filter((i) => !i.selected).length + swipedAway,
    };
    if (Object.values(corrections).some((n) => n > 0)) {
      posthog?.capture('scan_corrected', { method: source, items_detected: detected.length, ...corrections });
    }
    // The saved list is this scan's answer key for the scan evals. Best effort: never blocks saving.
    if (scanId && supabase) {
      void supabase.rpc('label_scan', { p_scan_id: scanId, p_label: scanLabel(items, swiped) }).then(({ error }) => {
        if (error) console.warn('scan label not saved', error.message);
      });
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    router.dismissTo('/');
  }

  function remove(key: string) {
    const item = items.find((i) => i.key === key);
    if (!item) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (item.original) setSwiped((list) => [...list, item]);
    removeItem(key);
  }

  function renderRow(item: ScanItem) {
    const lowConfidence = needsScanReview(item);
    const outOfFridge = isOutOfFridge(item.storage);
    return (
      <Animated.View key={item.key} layout={LinearTransition.duration(180)} exiting={FadeOut.duration(150)}>
        <ReanimatedSwipeable
          friction={1.5}
          rightThreshold={90}
          overshootRight={false}
          onSwipeableOpen={() => remove(item.key)}
          renderRightActions={() => (
            <View style={styles.removeAction}>
              <Text style={styles.removeText}>REMOVE</Text>
            </View>
          )}
        >
          <View style={[styles.row, !item.selected && styles.rowOff]}>
            <Tappable
              style={[styles.check, item.selected && styles.checkOn]}
              onPress={() => {
                Haptics.selectionAsync();
                updateItem(item.key, { selected: !item.selected });
              }}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: item.selected }}
              accessibilityLabel={outOfFridge ? `Add ${item.name} to the fridge anyway` : `Add ${item.name}`}
            >
              {item.selected ? <Text style={styles.checkMark}>✓</Text> : null}
            </Tappable>
            <Tappable
              style={styles.typeButton}
              onPress={() => setPicking(item.key)}
              accessibilityRole="button"
              accessibilityLabel={`Type: ${CATEGORY_LABELS[item.category]}. Change type`}
            >
              <PixelFoodArt category={item.category} name={item.name} size={34} />
              <Text style={styles.typeText} numberOfLines={1}>
                {CATEGORY_LABELS[item.category].toUpperCase()} ▾
              </Text>
            </Tappable>
            <View style={styles.flex}>
              <TextInput
                style={styles.name}
                value={item.name}
                onChangeText={(name) => updateItem(item.key, { name })}
                placeholder="What is it?"
                placeholderTextColor={colors.inkMuted}
                autoFocus={!item.original && !item.name}
                accessibilityLabel="Item name"
              />
              {outOfFridge && item.storageTip ? <Text style={styles.tip}>{item.storageTip}</Text> : null}
              <View style={styles.metaRow}>
                <View style={{flex: 1}}><ExpiryField compact value={dateAfterDays(item.days)} onChange={(iso) => updateItem(item.key, { days: daysUntil(iso), daysTouched: true })}/></View>
                {item.storage !== 'fridge' ? (
                  <View style={[styles.chip, item.storage === 'freezer' && styles.chipFreezer]}>
                    <Text style={styles.chipText}>{item.storage.toUpperCase()}</Text>
                  </View>
                ) : null}
                {lowConfidence ? (
                  <View style={styles.unsure}>
                    <Text style={styles.unsureText}>CHECK</Text>
                  </View>
                ) : null}
              </View>
            </View>
          </View>
        </ReanimatedSwipeable>
      </Animated.View>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => setListLaidOut(true)}
      >
        <ScreenHeader back eyebrow={source === 'receipt' ? 'Receipt scan' : 'Photo scan'} title="Looks Good?" />

        <Card tone={colors.mint} style={styles.summary}>
          <Text style={styles.summaryTitle}>
            {items.length} ITEM{items.length === 1 ? '' : 'S'} FOUND
          </Text>
          {unsure > 0 ? <Text style={styles.summaryBody}>{unsure} need review</Text> : null}
          {outside.length > 0 ? <Text style={styles.summaryBody}>{outside.length} better kept out of the fridge</Text> : null}
        </Card>

        <View style={styles.list}>
          {cold.map(renderRow)}
        </View>

        <PixelButton
          label="+ Add something it missed"
          tone="plain"
          small
          onPress={() => {
            Haptics.selectionAsync();
            addBlank();
          }}
        />

        {outside.length > 0 ? (
          <View style={styles.list}>
            <View style={styles.sectionHead}>
              <Text style={styles.sectionTitle}>KEEP THESE OUT OF THE FRIDGE</Text>
              <Text style={styles.sectionBody}>Tick any you still want to track.</Text>
            </View>
            {outside.map(renderRow)}
          </View>
        ) : null}

        {rebuys.length > 0 ? (
          <View style={styles.list}>
            <View style={styles.sectionHead}>
              <Text style={styles.sectionTitle}>BUYING THESE AGAIN?</Text>
              <Text style={styles.sectionBody}>Tick the old ones you’ve finished, so they leave your fridge.</Text>
            </View>
            {rebuys.map((old) => {
              const on = isFinished(old.id);
              return (
                <Tappable
                  key={old.id}
                  style={[styles.rebuy, on && styles.rebuyOn]}
                  onPress={() => {
                    Haptics.selectionAsync();
                    setFinished((f) => ({ ...f, [old.id]: !on }));
                  }}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  accessibilityLabel={`Finished the old ${old.name}`}
                >
                  <View style={[styles.rebuyBox, on && styles.rebuyBoxOn]}>
                    <Text style={styles.rebuyTick}>{on ? '✓' : ''}</Text>
                  </View>
                  <PixelFoodArt category={old.category} name={old.name} size={30} />
                  <View style={styles.rebuyCopy}>
                    <Text style={styles.rebuyName}>Finished the old {old.name}?</Text>
                    <Text style={styles.sectionBody}>
                      {daysUntil(old.expiryDate) < 0 ? 'Past its date' : `Good for ${daysUntil(old.expiryDate)} more days`}
                    </Text>
                  </View>
                </Tappable>
              );
            })}
          </View>
        ) : null}
      </ScrollView>

      <CategoryPicker
        visible={pickingItem !== null}
        itemName={pickingItem?.name ?? ''}
        value={pickingItem?.category ?? 'other'}
        onPick={(category) => {
          if (pickingItem) setCategory(pickingItem.key, category);
          setPicking(null);
        }}
        onClose={() => setPicking(null)}
      />

      <View style={styles.footer}>
        <PixelButton
          label={chosen.length === 0 ? 'Pick at least 1 item' : `Add ${chosen.length} to fridge`}
          disabled={chosen.length === 0}
          loading={saving}
          onPress={save}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = themedStyles(() => ({
  rebuy: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: colors.white,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  rebuyOn: { backgroundColor: colors.freshBg },
  rebuyBox: { width: 26, height: 26, borderWidth: 2, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.white },
  rebuyBoxOn: { backgroundColor: colors.green },
  rebuyTick: { fontFamily: fonts.pixel, fontSize: 10, color: colors.ink },
  rebuyCopy: { flex: 1 },
  rebuyName: { fontFamily: fonts.hand, fontSize: 20, color: colors.ink },
  container: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  scroll: {
    padding: 17,
    gap: 12,
  },
  flex: {
    flex: 1,
  },
  summary: {
    gap: 4,
  },
  summaryTitle: {
    fontFamily: fonts.pixel,
    fontSize: 9,
    color: colors.ink,
  },
  summaryBody: {
    fontFamily: fonts.hand,
    fontSize: 19,
    color: colors.ink,
  },
  list: {
    gap: 7,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingHorizontal: 9,
    paddingVertical: 6,
    backgroundColor: colors.white,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  removeAction: {
    justifyContent: 'center',
    paddingHorizontal: 18,
    marginLeft: 8,
    backgroundColor: colors.red,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  removeText: {
    fontFamily: fonts.pixel,
    fontSize: 8,
    color: colors.white,
  },
  rowOff: {
    backgroundColor: colors.paper,
    borderStyle: 'dashed',
  },
  check: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: colors.ink,
    backgroundColor: colors.white,
  },
  checkOn: {
    backgroundColor: colors.green,
  },
  checkMark: {
    fontSize: 18,
    fontWeight: '900',
    color: colors.ink,
  },
  typeButton: {
    width: 62,
    alignItems: 'center',
    gap: 3,
    paddingVertical: 2,
  },
  typeText: {
    fontFamily: fonts.pixel,
    fontSize: 5,
    color: colors.ink,
  },
  name: {
    fontFamily: fonts.hand,
    fontSize: 21,
    color: colors.ink,
    paddingVertical: 2,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  meta: {
    fontFamily: fonts.hand,
    fontSize: 17,
    color: colors.inkMuted,
  },
  step: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: colors.ink,
    backgroundColor: colors.yellow,
  },
  stepText: {
    fontSize: 16,
    fontWeight: '900',
    color: colors.ink,
  },
  days: {
    minWidth: 30,
    textAlign: 'center',
    fontFamily: fonts.pixel,
    fontSize: 8,
    color: colors.ink,
  },
  tip: {
    fontFamily: fonts.hand,
    fontSize: 16,
    color: colors.inkMuted,
    marginTop: -2,
  },
  sectionHead: {
    gap: 2,
    marginTop: 6,
  },
  sectionTitle: {
    fontFamily: fonts.pixel,
    fontSize: 8,
    color: colors.ink,
  },
  sectionBody: {
    fontFamily: fonts.hand,
    fontSize: 17,
    color: colors.inkMuted,
  },
  chip: {
    paddingHorizontal: 6,
    paddingVertical: 4,
    backgroundColor: colors.shelf,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  chipFreezer: {
    backgroundColor: colors.sky,
  },
  chipText: {
    fontFamily: fonts.pixel,
    fontSize: 6,
    color: colors.ink,
  },
  unsure: {
    marginLeft: 'auto',
    paddingHorizontal: 6,
    paddingVertical: 4,
    backgroundColor: colors.expiringBadgeBg,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  unsureText: {
    fontFamily: fonts.pixel,
    fontSize: 6,
    color: colors.ink,
  },
  footnote: {
    fontFamily: fonts.hand,
    fontSize: 16,
    textAlign: 'center',
    color: colors.inkMuted,
  },
  footer: {
    paddingHorizontal: 17,
    paddingBottom: 8,
  },
}));

import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Text, View } from 'react-native';

import { useAppSize } from '@/hooks/useAppSize';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Buddy } from '@/components/Buddy';
import { PixelFoodArt } from '@/components/PixelFoodArt';
import { Tappable } from '@/components/Tappable';
import { Card, PixelButton, ProgressBar, ScreenHeader } from '@/components/ui';
import { staleItems, STILL_HERE_DAYS, stillHereDate } from '@/lib/fridgeCheck';
import { posthog } from '@/lib/posthog';
import { useFridgeStore } from '@/store/fridgeStore';
import { colors } from '@/theme/colors';
import { fonts } from '@/theme/fonts';
import { daysUntil, FridgeItem } from '@/types/fridge';
import { themedStyles, useTheme } from '@/theme/theme';

type Answer = 'used' | 'tossed' | 'still' | 'half';
const SWIPE = 110;

const LABELS: Record<Answer, string> = { used: 'Used', tossed: 'Tossed', still: 'Still here', half: 'Half left' };

function ago(item: FridgeItem) {
  const d = -daysUntil(item.expiryDate);
  return d === 1 ? 'Best by yesterday' : `Best by ${d} days ago`;
}

// Fridge check: everything past its date with nothing logged, one card at a time.
// Swipe right = used, left = tossed, up = still here; buttons do the same.
export default function FridgeCheckScreen() {
  useTheme(); // redraw when the theme changes
  const router = useRouter();
  const items = useFridgeStore((s) => s.items);
  const resolveItem = useFridgeStore((s) => s.resolveItem);
  const markHalfLeft = useFridgeStore((s) => s.markHalfLeft);
  const updateItem = useFridgeStore((s) => s.updateItem);
  // The queue is fixed when the screen opens, so cards don't reshuffle while answering.
  const [queue] = useState(() => staleItems(useFridgeStore.getState().items));
  const [answeredIds, setAnsweredIds] = useState<Set<string>>(() => new Set());
  const [tally, setTally] = useState<Record<Answer, number>>({ used: 0, tossed: 0, still: 0, half: 0 });
  const [busy, setBusy] = useState(false);
  const [confirmAll, setConfirmAll] = useState(false);
  const started = useRef(false);
  const { width } = useAppSize();

  // Items handled elsewhere (by a housemate, or in another screen) drop out too.
  const remaining = useMemo(() => queue.filter((q) => !answeredIds.has(q.id) && items.some((i) => i.id === q.id)), [queue, answeredIds, items]);
  const current = remaining[0] ?? null;
  const done = queue.length > 0 && !current;

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    posthog?.capture('fridge_check_opened', { stale: queue.length });
  }, [queue.length]);

  useEffect(() => {
    if (done) posthog?.capture('fridge_check_finished', { ...tally, total: queue.length });
  }, [done, tally, queue.length]);

  const x = useSharedValue(0);
  const y = useSharedValue(0);

  async function answer(a: Answer, item: FridgeItem | null = current) {
    if (!item || busy) return;
    setBusy(true);
    Haptics.selectionAsync();
    let ok = true;
    if (a === 'used' || a === 'tossed') ok = await resolveItem(item.id, a);
    else if (a === 'half') ok = (await markHalfLeft(item.id)) && (await updateItem(item.id, { expiryDate: stillHereDate() }));
    else ok = await updateItem(item.id, { expiryDate: stillHereDate() });
    if (ok) {
      setTally((t) => ({ ...t, [a]: t[a] + 1 }));
      setAnsweredIds((ids) => new Set(ids).add(item.id));
    }
    x.value = 0;
    y.value = 0;
    setBusy(false);
  }

  async function allUsed() {
    setConfirmAll(false);
    setBusy(true);
    let count = 0;
    for (const item of remaining) if (await resolveItem(item.id, 'used')) count++;
    setTally((t) => ({ ...t, used: t.used + count }));
    setAnsweredIds(new Set(queue.map((q) => q.id)));
    posthog?.capture('fridge_check_bulk_used', { count });
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setBusy(false);
  }

  const pan = Gesture.Pan()
    .enabled(!busy && current !== null)
    .onUpdate((e) => {
      x.value = e.translationX;
      y.value = Math.min(0, e.translationY);
    })
    .onEnd((e) => {
      if (e.translationX > SWIPE) {
        x.value = withTiming(width, { duration: 160 });
        runOnJS(answer)('used');
      } else if (e.translationX < -SWIPE) {
        x.value = withTiming(-width, { duration: 160 });
        runOnJS(answer)('tossed');
      } else if (e.translationY < -SWIPE) {
        y.value = withTiming(-600, { duration: 160 });
        runOnJS(answer)('still');
      } else {
        x.value = withSpring(0);
        y.value = withSpring(0);
      }
    });

  const cardStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { translateY: y.value }, { rotate: `${x.value / 25}deg` }],
  }));
  const usedHint = useAnimatedStyle(() => ({ opacity: Math.max(0, Math.min(1, x.value / SWIPE)) }));
  const tossHint = useAnimatedStyle(() => ({ opacity: Math.max(0, Math.min(1, -x.value / SWIPE)) }));
  const stillHint = useAnimatedStyle(() => ({ opacity: Math.max(0, Math.min(1, -y.value / SWIPE)) }));

  const answered = tally.used + tally.tossed + tally.still + tally.half;

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <View style={styles.inner}>
        <ScreenHeader back title="Fridge check" />

        {queue.length === 0 ? (
          <View style={styles.center}>
            <Buddy scale={1.2} stage="leafy" bob />
            <Text style={styles.title}>ALL CAUGHT UP</Text>
            <Text style={styles.lead}>Nothing’s past its date. Your fridge and the app match.</Text>
            <PixelButton label="Back to my fridge" onPress={() => router.back()} />
          </View>
        ) : done ? (
          <View style={styles.center}>
            <Buddy scale={1.2} stage="leafy" bob />
            <Text style={styles.title}>FRIDGE CHECKED!</Text>
            <Card shadow="none" style={styles.summary}>
              {(Object.keys(LABELS) as Answer[])
                .filter((a) => tally[a] > 0)
                .map((a) => (
                  <View key={a} style={styles.row}>
                    <Text style={styles.rowText}>{LABELS[a]}</Text>
                    <Text style={styles.rowText}>{tally[a]}</Text>
                  </View>
                ))}
            </Card>
            <Text style={styles.lead}>Your reminders and recipes are up to date again.</Text>
            <PixelButton label="Done" onPress={() => router.back()} />
          </View>
        ) : (
          <>
            <View style={styles.progress}>
              <ProgressBar value={answered / queue.length} />
              <Text style={styles.small}>
                {answered} of {queue.length} checked
              </Text>
            </View>

            <View style={styles.deck}>
              {remaining[1] ? <View style={[styles.card, styles.behind]} /> : null}
              <GestureDetector gesture={pan}>
                <Animated.View style={[styles.card, cardStyle]} accessible accessibilityLabel={`${current?.name}. ${current ? ago(current) : ''}`}>
                  <Animated.Text style={[styles.stamp, styles.stampUsed, usedHint]}>USED</Animated.Text>
                  <Animated.Text style={[styles.stamp, styles.stampToss, tossHint]}>TOSSED</Animated.Text>
                  <Animated.Text style={[styles.stamp, styles.stampStill, stillHint]}>STILL HERE</Animated.Text>
                  {current ? (
                    <>
                      <PixelFoodArt category={current.category} name={current.name} size={120} />
                      <Text style={styles.name}>{current.name}</Text>
                      <Text style={styles.when}>{ago(current)}</Text>
                      <Text style={styles.small}>Still in your fridge?</Text>
                    </>
                  ) : null}
                </Animated.View>
              </GestureDetector>
            </View>

            <Text style={styles.hint}>Swipe → used · ← tossed · ↑ still here</Text>
            <View style={styles.buttons}>
              <PixelButton label="Tossed" tone="plain" small onPress={() => void answer('tossed')} disabled={busy} style={styles.flex} />
              <PixelButton label="Used" small onPress={() => void answer('used')} disabled={busy} style={styles.flex} />
            </View>
            <View style={styles.buttons}>
              <PixelButton label={`Still here (+${STILL_HERE_DAYS} days)`} tone="plain" small onPress={() => void answer('still')} disabled={busy} style={styles.flex} />
              <PixelButton label="Half left" tone="plain" small onPress={() => void answer('half')} disabled={busy || (current?.amountLeft ?? 1) <= 0.5} style={styles.flex} />
            </View>

            {remaining.length > 1 ? (
              confirmAll ? (
                <Card tone={colors.yellow} shadow="none" style={styles.confirm}>
                  <Text style={styles.rowText}>Mark all {remaining.length} as used?</Text>
                  <View style={styles.buttons}>
                    <PixelButton label="Cancel" tone="plain" small onPress={() => setConfirmAll(false)} style={styles.flex} />
                    <PixelButton label="Yes, all used" small onPress={() => void allUsed()} style={styles.flex} />
                  </View>
                </Card>
              ) : (
                <Tappable style={styles.link} onPress={() => setConfirmAll(true)} accessibilityRole="button">
                  <Text style={styles.linkText}>They’re all gone: mark the rest as used</Text>
                </Tappable>
              )
            ) : null}
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = themedStyles(() => ({
  container: { flex: 1, backgroundColor: 'transparent' },
  inner: { flex: 1, padding: 20, gap: 12 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16 },
  title: { fontFamily: fonts.pixel, fontSize: 16, color: colors.ink, textAlign: 'center' },
  lead: { fontFamily: fonts.hand, fontSize: 22, color: colors.ink, textAlign: 'center' },
  summary: { alignSelf: 'stretch', gap: 6 },
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  rowText: { fontFamily: fonts.hand, fontSize: 22, color: colors.ink },
  progress: { gap: 4 },
  small: { fontFamily: fonts.hand, fontSize: 19, color: colors.inkMuted, textAlign: 'center' },
  deck: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  card: {
    width: '88%',
    aspectRatio: 0.85,
    maxHeight: 380,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: colors.white,
    borderWidth: 3,
    borderColor: colors.ink,
    shadowColor: colors.ink,
    shadowOffset: { width: 4, height: 5 },
    shadowOpacity: 1,
    shadowRadius: 0,
  },
  behind: { position: 'absolute', transform: [{ rotate: '-3deg' }, { translateY: 8 }], backgroundColor: colors.paper },
  name: { fontFamily: fonts.pixel, fontSize: 14, lineHeight: 20, color: colors.ink, textAlign: 'center', paddingHorizontal: 12 },
  when: { fontFamily: fonts.hand, fontSize: 22, color: colors.expired },
  stamp: { position: 'absolute', top: 18, fontFamily: fonts.pixel, fontSize: 12, paddingHorizontal: 8, paddingVertical: 6, borderWidth: 3 },
  stampUsed: { left: 16, color: colors.fresh, borderColor: colors.fresh, transform: [{ rotate: '-12deg' }] },
  stampToss: { right: 16, color: colors.expired, borderColor: colors.expired, transform: [{ rotate: '12deg' }] },
  stampStill: { color: colors.ink, borderColor: colors.ink },
  hint: { fontFamily: fonts.hand, fontSize: 18, color: colors.inkMuted, textAlign: 'center' },
  buttons: { flexDirection: 'row', gap: 10 },
  flex: { flex: 1 },
  confirm: { gap: 8 },
  link: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  linkText: { fontFamily: fonts.hand, fontSize: 19, color: colors.ink, textDecorationLine: 'underline' },
}));

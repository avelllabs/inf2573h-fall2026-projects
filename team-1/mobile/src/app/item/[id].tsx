import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CATEGORY_LABELS, CategoryPicker } from '@/components/CategoryPicker';
import { ExpiryField } from '@/components/ExpiryField';
import { PixelFoodArt } from '@/components/PixelFoodArt';
import { Tappable } from '@/components/Tappable';
import { TossReasonSheet } from '@/components/TossReasonSheet';
import { Card, PixelButton, ScreenHeader, SectionLabel } from '@/components/ui';
import { amountLabel, expiryLabel, sameCalendarDay } from '@/lib/expiry';
import { FRESHNESS_TIPS, matchQuests, rescueXp } from '@/lib/gamification';
import { posthog } from '@/lib/posthog';
import { useFeedbackStore } from '@/store/feedbackStore';
import { useFridgeStore, weeklySavedCount } from '@/store/fridgeStore';
import { colors } from '@/theme/colors';
import { fonts } from '@/theme/fonts';
import { daysUntil, TossReason } from '@/types/fridge';
import { themedStyles, useTheme } from '@/theme/theme';

const AMOUNTS = [1, 0.75, 0.5, 0.25];

export default function ItemDetailScreen() {
  useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const current = useFridgeStore((s) => s.items.find((i) => i.id === id));
  const [initialItem] = useState(current);
  const items = useFridgeStore((s) => s.items);
  const updateItem = useFridgeStore((s) => s.updateItem);
  const setAmountLeft = useFridgeStore((s) => s.setAmountLeft);
  const markHalfLeft = useFridgeStore((s) => s.markHalfLeft);
  const resolveItem = useFridgeStore((s) => s.resolveItem);
  const [name, setName] = useState(current?.name ?? '');
  const [expiry, setExpiry] = useState(
    current?.expiryDate ?? new Date().toISOString(),
  );
  const [category, setCategory] = useState(current?.category ?? 'other');
  const [amount, setAmount] = useState(current?.amountLeft ?? 1);
  const [busy, setBusy] = useState<'edit' | 'amount' | 'finish' | null>(null);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [askingWhy, setAskingWhy] = useState(false);
  const [tipsOpen, setTipsOpen] = useState(false);
  // Whole-item resolution removes the optimistic row. Keep its identity visible
  // until the request finishes, rather than flashing the missing-item screen.
  const item = current ?? (busy === 'finish' ? initialItem : undefined);

  if (!item)
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.missing}>
          <Text style={styles.body}>
            This item is no longer in your fridge.
          </Text>
          <PixelButton
            label="Back to fridge"
            onPress={() => router.replace('/')}
          />
        </View>
      </SafeAreaView>
    );

  const dirty =
    name.trim() !== item.name ||
    !sameCalendarDay(expiry, item.expiryDate) ||
    category !== item.category;
  const amountChanged = Math.abs(amount - (item.amountLeft ?? 1)) > 0.001;
  const questsUsingIt = matchQuests(items).filter((m) =>
    m.items.some((i) => i.id === item.id),
  ).length;

  async function save() {
    if (busy || !dirty || !name.trim()) return;
    setBusy('edit');
    setError(null);
    setSaved(false);
    try {
      const ok = await updateItem(item!.id, {
        name: name.trim(),
        expiryDate: expiry,
        category,
      });
      if (ok) {
        setName(name.trim());
        setSaved(true);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        posthog?.capture('item_edited', {
          field: 'details',
          source: item!.source ?? 'manual',
        });
      } else setError("Couldn't save your changes. Try again.");
    } catch {
      setError("Couldn't save your changes. Try again.");
    } finally {
      setBusy(null);
    }
  }

  async function saveAmount() {
    if (busy || !amountChanged) return;
    setBusy('amount');
    setError(null);
    try {
      const ok =
        amount === 0.5 && (item!.amountLeft ?? 1) > 0.5
          ? await markHalfLeft(item!.id)
          : await setAmountLeft(item!.id, amount);
      if (ok) {
        useFeedbackStore
          .getState()
          .setNotice(`${item!.name} · ${amountLabel(amount)} left`);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } else setError("Couldn't update the amount. Try again.");
    } catch {
      setError("Couldn't update the amount. Try again.");
    } finally {
      setBusy(null);
    }
  }

  async function finish(outcome: 'used' | 'tossed', reason?: TossReason) {
    if (busy || dirty) return;
    setAskingWhy(false);
    setBusy('finish');
    setError(null);
    const feedback = useFeedbackStore.getState();
    feedback.setActing(true);
    try {
      const ok = await resolveItem(item!.id, outcome, reason);
      if (!ok) {
        setError("Couldn't log this item. Try again.");
        return;
      }
      if (outcome === 'used') {
        const latest = useFridgeStore.getState();
        const logged = latest.log.find(
          (entry) => entry.name === item!.name && entry.outcome === 'used',
        );
        feedback.setReward({
          item: item!,
          xp: logged?.xp ?? rescueXp(daysUntil(item!.expiryDate)),
          savedThisWeek: weeklySavedCount(latest.log),
          streakDays: latest.progress?.streakDays ?? 1,
        });
      } else feedback.setNotice(`${item!.name} tossed. No XP lost.`);
      router.replace('/');
    } catch {
      setError("Couldn't log this item. Try again.");
    } finally {
      feedback.setActing(false);
      setBusy(null);
    }
  }

  const changed = () => {
    setSaved(false);
    setError(null);
  };
  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
        >
          <ScreenHeader back title="Item Details" />
          <Card tone={colors.sky} style={styles.hero}>
            <PixelFoodArt category={item.category} name={item.name} size={52} />
            <View style={styles.flex}>
              <Text style={styles.heroName}>{item.name}</Text>
              <Text style={styles.body}>
                {item.quantity} · {amountLabel(item.amountLeft ?? 1)} left
              </Text>
            </View>
          </Card>
          <View style={styles.field}>
            <SectionLabel>Name</SectionLabel>
            <TextInput
              value={name}
              onChangeText={(v) => {
                setName(v);
                changed();
              }}
              style={styles.input}
              maxLength={80}
              editable={!busy}
              accessibilityLabel="Item name"
            />
          </View>
          <View style={styles.field}>
            <SectionLabel>Category</SectionLabel>
            <Tappable
              disabled={!!busy}
              style={styles.type}
              onPress={() => setPicking(true)}
              accessibilityRole="button"
              accessibilityLabel={`Category: ${CATEGORY_LABELS[category]}. Change category`}
            >
              <PixelFoodArt category={category} size={24} />
              <Text style={[styles.body, styles.flex]}>
                {CATEGORY_LABELS[category]}
              </Text>
              <Text style={styles.body}>▾</Text>
            </Tappable>
          </View>
          <ExpiryField
            value={expiry}
            onChange={(v) => {
              setExpiry(v);
              changed();
            }}
            disabled={!!busy}
          />
          {dirty || busy === 'edit' ? (
            <PixelButton
              label="Save changes"
              disabled={!dirty || !name.trim() || !!busy}
              loading={busy === 'edit'}
              onPress={save}
            />
          ) : null}
          {saved && !dirty && !busy ? (
            <Text style={styles.body} accessibilityLiveRegion="polite">
              Changes saved ✓
            </Text>
          ) : null}
          <Card tone={colors.mint} shadow="none" style={styles.field}>
            <SectionLabel>Amount left</SectionLabel>
            <View style={styles.amounts}>
              {AMOUNTS.map((value) => (
                <Tappable
                  key={value}
                  disabled={!!busy}
                  onPress={() => setAmount(value)}
                  style={[styles.amount, value === amount && styles.selected]}
                  accessibilityRole="button"
                  accessibilityLabel={`${amountLabel(value)} left`}
                  accessibilityState={{
                    selected: value === amount,
                    disabled: !!busy,
                  }}
                >
                  <Text style={styles.body}>{amountLabel(value)}</Text>
                </Tappable>
              ))}
            </View>
            {amountChanged || busy === 'amount' ? (
              <PixelButton
                label="Update amount left"
                tone="plain"
                small
                onPress={saveAmount}
                disabled={!amountChanged || !!busy}
                loading={busy === 'amount'}
              />
            ) : null}
          </Card>
          {error ? (
            <Text style={styles.error} accessibilityRole="alert">
              {error}
            </Text>
          ) : null}
          <View style={styles.actions}>
            <PixelButton
              label="Used all of it"
              small
              style={styles.flex}
              disabled={!!busy || dirty}
              loading={busy === 'finish'}
              onPress={() => finish('used')}
            />
            <PixelButton
              label="Tossed it"
              tone="danger"
              small
              style={styles.flex}
              disabled={!!busy || dirty}
              onPress={() => setAskingWhy(true)}
            />
          </View>
          {questsUsingIt ? (
            <PixelButton
              label={`${questsUsingIt} recipes`}
              tone="reward"
              small
              onPress={() =>
                router.dismissTo({ pathname: '/', params: { tab: 'recipes' } })
              }
            />
          ) : null}
          <Text style={styles.body}>
            Added {expiryLabel(item.addedDate)}
            {item.source ? ` · ${item.source}` : ''}
          </Text>
          <Tappable
            onPress={() => setTipsOpen(!tipsOpen)}
            style={styles.tipsToggle}
            accessibilityRole="button"
            accessibilityState={{ expanded: tipsOpen }}
          >
            <Text style={styles.body}>
              Freshness tips {tipsOpen ? '▴' : '▾'}
            </Text>
          </Tappable>
          {tipsOpen ? (
            <Card shadow="none" style={styles.field}>
              {FRESHNESS_TIPS[item.category].tips.map(([label, text]) => (
                <Text key={label} style={styles.body}>
                  {label}: {text}
                </Text>
              ))}
            </Card>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
      <CategoryPicker
        visible={picking}
        itemName={name}
        value={category}
        onPick={(value) => {
          setCategory(value);
          setPicking(false);
          changed();
        }}
        onClose={() => setPicking(false)}
      />
      <TossReasonSheet
        item={askingWhy ? item : null}
        onClose={() => setAskingWhy(false)}
        onToss={(_, reason) => finish('tossed', reason)}
      />
    </SafeAreaView>
  );
}

const styles = themedStyles(() => ({
  container: { flex: 1, backgroundColor: 'transparent' },
  flex: { flex: 1 },
  scroll: { padding: 17, gap: 14, paddingBottom: 28 },
  missing: { flex: 1, justifyContent: 'center', padding: 24, gap: 16 },
  body: { fontFamily: fonts.hand, fontSize: 23, color: colors.ink },
  hero: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  heroName: {
    fontFamily: fonts.pixel,
    fontSize: 12,
    lineHeight: 20,
    color: colors.ink,
  },
  field: { gap: 8 },
  input: {
    minHeight: 50,
    borderWidth: 2,
    borderColor: colors.ink,
    backgroundColor: colors.white,
    paddingHorizontal: 12,
    fontFamily: fonts.hand,
    fontSize: 24,
    color: colors.ink,
  },
  type: {
    minHeight: 50,
    borderWidth: 2,
    borderColor: colors.ink,
    backgroundColor: colors.white,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 12,
  },
  amounts: { flexDirection: 'row', gap: 8 },
  amount: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  selected: { backgroundColor: colors.yellow },
  actions: { flexDirection: 'row', gap: 10 },
  error: { fontFamily: fonts.hand, fontSize: 22, color: colors.ink },
  tipsToggle: { minHeight: 44, justifyContent: 'center' },
}));

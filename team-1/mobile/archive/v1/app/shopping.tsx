import React, { useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PixelFoodArt } from '@/components/PixelFoodArt';
import { Tappable } from '@/components/Tappable';
import { Card, PixelButton, ScreenHeader } from '@/components/ui';
import { useFridgeStore } from '@/store/fridgeStore';
import { colors } from '@/theme/colors';
import { fonts } from '@/theme/fonts';
import { daysUntil, FridgeItem } from '@/types/fridge';

function normalize(name: string) {
  return name.toLowerCase().replace(/s\b/g, '').trim();
}

// Loose name match so "Milk" on the list finds "Whole milk" in the fridge.
function findInFridge(name: string, items: FridgeItem[]): FridgeItem | undefined {
  const n = normalize(name);
  if (!n) return undefined;
  return items.find((i) => {
    const f = normalize(i.name);
    return f === n || f.includes(n) || n.includes(f);
  });
}

export default function ShoppingScreen() {
  const items = useFridgeStore((s) => s.items);
  const shopping = useFridgeStore((s) => s.shopping);
  const addShopping = useFridgeStore((s) => s.addShopping);
  const toggleShopping = useFridgeStore((s) => s.toggleShopping);
  const removeShopping = useFridgeStore((s) => s.removeShopping);
  const [draft, setDraft] = useState('');

  const rows = useMemo(() => shopping.map((s) => ({ ...s, have: s.checked ? undefined : findInFridge(s.name, items) })), [shopping, items]);
  const dupes = rows.filter((r) => r.have);
  const checked = rows.filter((r) => r.checked);

  function add() {
    if (!draft.trim()) return;
    addShopping(draft);
    setDraft('');
  }

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <ScreenHeader back eyebrow="SHOP YOUR FRIDGE FIRST" title="SHOPPING LIST" />

          <View style={styles.addRow}>
            <TextInput
              style={styles.input}
              value={draft}
              onChangeText={setDraft}
              placeholder="Add an item…"
              placeholderTextColor={colors.inkMuted}
              returnKeyType="done"
              onSubmitEditing={add}
              accessibilityLabel="Add an item"
            />
            <Tappable style={styles.addButton} onPress={add} accessibilityRole="button" accessibilityLabel="Add to list">
              <Text style={styles.addButtonText}>+</Text>
            </Tappable>
          </View>

          {dupes.length > 0 ? (
            <Card tone={colors.expiringBadgeBg} shadow="none" dashed style={styles.dupes}>
              <Text style={styles.dupesText}>
                {dupes.length} on your list {dupes.length === 1 ? 'is' : 'are'} already in your fridge.
              </Text>
              <PixelButton label="SKIP THEM" tone="plain" small onPress={() => removeShopping(dupes.map((d) => d.id))} />
            </Card>
          ) : null}

          {rows.length === 0 ? (
            <Card shadow="none" dashed style={styles.empty}>
              <Text style={styles.emptyText}>Nothing on the list. Add what you need and housemates will see it too.</Text>
            </Card>
          ) : (
            <View style={styles.list}>
              {rows.map((r, i) => (
                <View key={r.id} style={[styles.row, i === rows.length - 1 && styles.rowLast]}>
                  <Tappable
                    style={styles.checkHit}
                    onPress={() => toggleShopping(r.id)}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: r.checked }}
                    accessibilityLabel={`Got ${r.name}`}
                  >
                    <View style={[styles.check, r.checked && styles.checkOn]}>
                      <Text style={styles.checkMark}>{r.checked ? '✓' : ''}</Text>
                    </View>
                  </Tappable>
                  <View style={styles.rowText}>
                    <Text style={[styles.rowName, r.checked && styles.struck]}>{r.name}</Text>
                    {r.have ? (
                      <Text style={styles.haveText}>
                        You have {r.have.name.toLowerCase()} · {daysUntil(r.have.expiryDate) <= 1 ? 'use it first' : `fresh for ${daysUntil(r.have.expiryDate)} days`}
                      </Text>
                    ) : null}
                  </View>
                  {r.have ? <PixelFoodArt category={r.have.category} name={r.have.name} size={30} /> : null}
                </View>
              ))}
            </View>
          )}

          {checked.length > 0 ? (
            <PixelButton label={`CLEAR ${checked.length} CHECKED`} tone="plain" small onPress={() => removeShopping(checked.map((c) => c.id))} />
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  flex: {
    flex: 1,
  },
  scroll: {
    padding: 17,
    gap: 14,
  },
  addRow: {
    flexDirection: 'row',
    gap: 8,
  },
  input: {
    flex: 1,
    minHeight: 48,
    paddingHorizontal: 12,
    backgroundColor: colors.white,
    borderWidth: 2,
    borderColor: colors.ink,
    fontFamily: fonts.hand,
    fontSize: 21,
    color: colors.ink,
  },
  addButton: {
    width: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.yellow,
    borderWidth: 2,
    borderColor: colors.ink,
    shadowColor: colors.ink,
    shadowOffset: { width: 2, height: 2 },
    shadowOpacity: 1,
    shadowRadius: 0,
  },
  addButtonText: {
    fontFamily: fonts.pixel,
    fontSize: 14,
    color: colors.ink,
  },
  dupes: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  dupesText: {
    flex: 1,
    fontFamily: fonts.hand,
    fontSize: 19,
    lineHeight: 19,
    color: colors.ink,
  },
  empty: {
    padding: 16,
  },
  emptyText: {
    fontFamily: fonts.hand,
    fontSize: 19,
    color: colors.ink,
    textAlign: 'center',
  },
  list: {
    backgroundColor: colors.white,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingRight: 10,
    borderBottomWidth: 2,
    borderBottomColor: colors.shelf,
  },
  rowLast: {
    borderBottomWidth: 0,
  },
  checkHit: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  check: {
    width: 22,
    height: 22,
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
  rowText: {
    flex: 1,
    paddingVertical: 8,
  },
  rowName: {
    fontFamily: fonts.hand,
    fontSize: 21,
    lineHeight: 21,
    color: colors.ink,
  },
  struck: {
    textDecorationLine: 'line-through',
    color: colors.inkMuted,
  },
  haveText: {
    fontFamily: fonts.hand,
    fontSize: 16,
    lineHeight: 16,
    color: '#8A5200',
  },
});

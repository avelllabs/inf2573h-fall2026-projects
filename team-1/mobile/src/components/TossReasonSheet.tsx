import React, { useState } from 'react';
import { Text, View } from 'react-native';

import { BottomSheet } from '@/components/BottomSheet';
import { Tappable } from '@/components/Tappable';
import { colors } from '@/theme/colors';
import { fonts } from '@/theme/fonts';
import { FridgeItem, TossReason } from '@/types/fridge';
import { themedStyles } from '@/theme/theme';

const REASONS: { id: TossReason; label: string }[] = [
  { id: 'forgot', label: 'Forgot it' },
  { id: 'too_much', label: 'Bought too much' },
  { id: 'went_off', label: 'Went off early' },
  { id: 'didnt_like', label: "Didn't like it" },
];

// Asks why an item was tossed. Shown after "Tossed it" from the hold menu or the item screen.
export function TossReasonSheet({
  item,
  onClose,
  onToss,
}: {
  item: FridgeItem | null;
  onClose: () => void;
  onToss: (item: FridgeItem, reason: TossReason) => void;
}) {
  const [lastItem, setLastItem] = useState(item);
  if (item && item !== lastItem) setLastItem(item);
  const displayedItem = item ?? lastItem;
  return (
    <BottomSheet visible={item !== null} onClose={onClose} backgroundColor={colors.paper}>
      {(dismiss) => (
        <View style={styles.sheet}>
          <View style={styles.why}>
            <View style={styles.heading}>
              <Text style={styles.whyTitle}>TOSS {displayedItem?.name.toUpperCase()}?</Text>
              <Tappable onPress={onClose} style={styles.close} accessibilityRole="button" accessibilityLabel="Close">
                <Text style={styles.closeText}>×</Text>
              </Tappable>
            </View>
            <View style={styles.reasonGrid}>
              {REASONS.map((r) => (
                <Tappable key={r.id} style={styles.reason} onPress={() => { if (item) dismiss(() => onToss(item, r.id)); }} accessibilityRole="button">
                  <Text style={styles.reasonText}>{r.label}</Text>
                </Tappable>
              ))}
            </View>
          </View>
        </View>
      )}
    </BottomSheet>
  );
}

const styles = themedStyles(() => ({
  sheet: {
    paddingHorizontal: 24,
    paddingTop: 8,
    paddingBottom: 20,
  },
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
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
  closeText: {
    fontSize: 26,
    lineHeight: 28,
    color: colors.ink,
  },
  why: {
    gap: 14,
    alignItems: 'center',
    paddingTop: 8,
  },
  whyTitle: {
    flex: 1,
    lineHeight: 16,
    fontFamily: fonts.pixel,
    fontSize: 11,
    color: colors.ink,
  },
  whyBody: {
    fontFamily: fonts.hand,
    fontSize: 19,
    color: colors.inkMuted,
    textAlign: 'center',
  },
  reasonGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    alignSelf: 'stretch',
  },
  reason: {
    width: '47%',
    minHeight: 48,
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
  reasonText: {
    fontFamily: fonts.hand,
    fontSize: 20,
    color: colors.ink,
  },
}));

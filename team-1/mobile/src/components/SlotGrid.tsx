import React from 'react';
import { View } from 'react-native';

import { PixelFoodArt } from '@/components/PixelFoodArt';
import { colors } from '@/theme/colors';
import { FoodCategory } from '@/types/fridge';
import { activeTheme, isPaper, themedStyles } from '@/theme/theme';

export interface Slot {
  category: FoodCategory;
  name: string;
  mine?: boolean;
}

// A goal drawn as pixel food slots: filled slots show food, empty ones are dashed outlines.
// Slots marked `mine` get a mint tile so people can spot their own part of a shared goal.
export function SlotGrid({ filled, total, columns = 10, size = 26 }: { filled: Slot[]; total: number; columns?: number; size?: number }) {
  return (
    <View style={styles.grid} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {Array.from({ length: total }, (_, i) => {
        const slot = filled[i];
        return (
          <View
            key={i}
            style={[
              styles.cell,
              { width: `${100 / columns}%` },
            ]}
          >
            <View style={[styles.tile, { height: size + 8 }, slot ? (slot.mine ? styles.mine : styles.full) : styles.empty]}>
              {slot ? <PixelFoodArt category={slot.category} name={slot.name} size={size} /> : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

// Sprites to fill community slots, cycled so the grid looks like a real mixed haul.
export const MIXED_FOOD: { category: FoodCategory; name: string }[] = [
  { category: 'produce', name: 'berries' },
  { category: 'dairy', name: 'milk' },
  { category: 'produce', name: 'banana' },
  { category: 'produce', name: 'spinach' },
  { category: 'egg', name: 'eggs' },
  { category: 'cheese', name: 'cheddar' },
  { category: 'produce', name: 'apple' },
  { category: 'bread', name: 'bagel' },
  { category: 'produce', name: 'carrot' },
  { category: 'dairy', name: 'yogurt' },
  { category: 'produce', name: 'tomato' },
  { category: 'leftovers', name: 'pizza' },
];

// Your share of a goal: mint, or the accent tint in the Paper themes (where mint is plain grey).
const mineTone = () => (isPaper(activeTheme()) ? colors.urgentBadgeBg : colors.mint);

const styles = themedStyles(() => ({
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { padding: 2 },
  tile: { alignItems: 'center', justifyContent: 'center', borderWidth: 2 },
  full: { backgroundColor: colors.white, borderColor: colors.ink },
  mine: { backgroundColor: mineTone(), borderColor: colors.ink },
  empty: { backgroundColor: 'transparent', borderColor: colors.inkMuted, borderStyle: 'dashed' },
}));

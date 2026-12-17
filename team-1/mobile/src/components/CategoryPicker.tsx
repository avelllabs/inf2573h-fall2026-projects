import * as Haptics from 'expo-haptics';
import React from 'react';
import { Text, View } from 'react-native';

import { PixelFoodArt } from '@/components/PixelFoodArt';
import { BottomSheet } from '@/components/BottomSheet';
import { Tappable } from '@/components/Tappable';
import { colors } from '@/theme/colors';
import { fonts } from '@/theme/fonts';
import { FoodCategory } from '@/types/fridge';
import { pixelOr, themedStyles } from '@/theme/theme';

export const CATEGORY_LABELS: Record<FoodCategory, string> = {
  produce: 'Produce',
  dairy: 'Dairy',
  cheese: 'Cheese',
  egg: 'Eggs',
  meat: 'Meat & fish',
  bread: 'Bread',
  beverage: 'Drinks',
  condiment: 'Condiments',
  leftovers: 'Leftovers',
  other: 'Other',
};

const ORDER: FoodCategory[] = ['produce', 'dairy', 'cheese', 'egg', 'meat', 'bread', 'beverage', 'condiment', 'leftovers', 'other'];

// Bottom sheet for correcting what kind of food an item is (sets its shelf, filter, default dates and tips).
export function CategoryPicker({
  visible,
  itemName,
  value,
  onPick,
  onClose,
}: {
  visible: boolean;
  itemName: string;
  value: FoodCategory;
  onPick: (category: FoodCategory) => void;
  onClose: () => void;
}) {
  return (
    <BottomSheet visible={visible} onClose={onClose}>
      <View style={styles.sheet}>
        <Text style={styles.title}>WHAT KIND OF FOOD?</Text>
        <Text style={styles.subtitle} numberOfLines={1}>
          {itemName || 'This item'}
        </Text>
        <View style={styles.grid}>
          {ORDER.map((category) => {
            const active = category === value;
            return (
              <Tappable
                key={category}
                style={[styles.option, active && styles.optionActive]}
                onPress={() => {
                  Haptics.selectionAsync();
                  onPick(category);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={CATEGORY_LABELS[category]}
              >
                <PixelFoodArt category={category} name="" size={28} />
                <Text style={styles.optionLabel} numberOfLines={1}>
                  {CATEGORY_LABELS[category]}
                </Text>
              </Tappable>
            );
          })}
        </View>
      </View>
    </BottomSheet>
  );
}

const styles = themedStyles(() => ({
  sheet: {
    paddingHorizontal: 17,
    paddingTop: 8,
    paddingBottom: 12,
    gap: 6,
  },
  title: {
    fontFamily: fonts.pixel,
    fontSize: 9,
    color: colors.ink,
  },
  subtitle: {
    fontFamily: fonts.hand,
    fontSize: 19,
    color: colors.inkMuted,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
    marginTop: 6,
    marginBottom: 8,
  },
  option: {
    width: '18%',
    minHeight: 72,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: colors.white,
    borderWidth: 2,
    borderColor: pixelOr('#D9CDB8', colors.shelf),
  },
  optionActive: {
    backgroundColor: pixelOr('#DFF3DF', colors.freshBg),
    borderWidth: 3,
    borderColor: colors.ink,
  },
  optionLabel: {
    fontFamily: fonts.hand,
    fontSize: 12,
    color: colors.ink,
    fontWeight: '700',
  },
}));

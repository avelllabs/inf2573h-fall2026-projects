import React from 'react';
import { Text, View } from 'react-native';

import { PixelIcon } from '@/components/nudge/icons';
import { PixelFoodArt } from '@/components/PixelFoodArt';
import type { FoodRef, Urgency } from '@/lib/nudgeCopy';
import { colors } from '@/theme/colors';
import { fonts } from '@/theme/fonts';
import { themedConst, themedStyles } from '@/theme/theme';

// The card colour says how urgent it is; the sprite says what it is. Same colours as the fridge badges.
export const URGENCY_BG: Record<Urgency, string> = themedConst(() => ({
  today: colors.todayBadgeBg,
  soon: colors.expiringBadgeBg,
  fresh: colors.freshBadgeBg,
  past: colors.expiredBg,
}));

interface Props {
  food: FoodRef;
  urgency?: Urgency;
  size?: number;
  dashed?: boolean; // not in your fridge: drawn faint with a dashed frame
  badge?: 'have' | 'add';
  tag?: string;
  bg?: string;
}

export function FoodTile({ food, urgency = 'fresh', size = 56, dashed, badge, tag, bg }: Props) {
  return (
    <View
      style={[styles.tile, { width: size, height: size, backgroundColor: dashed ? 'transparent' : bg ?? URGENCY_BG[urgency], borderStyle: dashed ? 'dashed' : 'solid' }]}
      accessibilityLabel={food.name}
    >
      <View style={{ opacity: dashed ? 0.5 : 1 }}>
        <PixelFoodArt category={food.category} name={food.name} size={Math.round(size * 0.78)} />
      </View>
      {tag ? (
        <View style={[styles.tag, { backgroundColor: URGENCY_BG[urgency] }]}>
          <Text style={styles.tagText}>{tag}</Text>
        </View>
      ) : null}
      {badge ? (
        <View style={[styles.badge, { backgroundColor: badge === 'have' ? colors.green : colors.sky }]}>
          {badge === 'have' ? <PixelIcon name="tick" width={9} /> : <Text style={styles.plus}>+</Text>}
        </View>
      ) : null}
    </View>
  );
}

const styles = themedStyles(() => ({
  tile: { borderRadius: 10, borderWidth: 2, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  tag: { position: 'absolute', left: -4, top: -9, borderWidth: 2, borderColor: colors.ink, paddingHorizontal: 4, paddingTop: 3, paddingBottom: 2 },
  tagText: { fontFamily: fonts.pixel, fontSize: 6, color: colors.ink },
  badge: { position: 'absolute', right: -6, bottom: -6, width: 16, height: 16, borderWidth: 2, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  plus: { fontFamily: fonts.pixel, fontSize: 9, color: colors.ink, lineHeight: 11 },
}));

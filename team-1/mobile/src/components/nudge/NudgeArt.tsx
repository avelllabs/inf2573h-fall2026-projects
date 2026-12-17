import React from 'react';
import { Text, View } from 'react-native';

import { FoodTile, URGENCY_BG } from '@/components/nudge/FoodTile';
import { PixelIcon } from '@/components/nudge/icons';
import type { NudgeArt as Art, StripIngredient, FoodRef } from '@/lib/nudgeCopy';
import { colors } from '@/theme/colors';
import { fonts } from '@/theme/fonts';
import { themedStyles } from '@/theme/theme';

const ART = 60;

function IconTile({ bg, children }: { bg: string; children: React.ReactNode }) {
  return <View style={[styles.iconTile, { backgroundColor: bg }]}>{children}</View>;
}

// The picture on the left of a banner: one food, a stack of three, or an icon for the place.
export function NudgeArtView({ art }: { art: Art }) {
  switch (art.type) {
    case 'food':
      return <FoodTile food={art.food} urgency={art.urgency} size={ART} tag={art.tag} />;
    case 'stack': {
      const foods = art.foods.slice(0, 3);
      return (
        <View style={styles.stack}>
          {foods.map((f, i) => (
            <View key={i} style={{ position: 'absolute', left: i * 15, top: i * 14, zIndex: i }}>
              <FoodTile food={f.food} urgency={f.urgency} size={36} />
            </View>
          ))}
        </View>
      );
    }
    case 'basket':
      return <IconTile bg={colors.sky}><PixelIcon name="basket" width={36} /></IconTile>;
    case 'house':
      return <IconTile bg={colors.mint}><PixelIcon name="house" width={40} /></IconTile>;
    case 'receipt':
      return <IconTile bg={colors.freshBadgeBg}><PixelIcon name="receipt" width={28} /></IconTile>;
  }
}

// What you need for a dish. Missing items are dashed and carry a +.
export function IngredientStrip({ ingredients, dish, size = 44 }: { ingredients: StripIngredient[]; dish?: FoodRef; size?: number }) {
  return (
    <View style={styles.strip} accessibilityLabel={`Ingredients: ${ingredients.map((i) => `${i.food.name} ${i.have ? 'in your fridge' : 'missing'}`).join(', ')}`}>
      {ingredients.map((ing, i) => (
        <React.Fragment key={i}>
          {i > 0 ? <Text style={styles.op}>+</Text> : null}
          <FoodTile food={ing.food} urgency={ing.urgency ?? 'fresh'} size={size} dashed={!ing.have} badge={ing.have ? 'have' : 'add'} />
        </React.Fragment>
      ))}
      {dish ? (
        <>
          <Text style={styles.op}>{'>'}</Text>
          <FoodTile food={dish} size={size} bg={colors.accentPink} />
        </>
      ) : null}
    </View>
  );
}

export { URGENCY_BG };

const styles = themedStyles(() => ({
  iconTile: { width: ART, height: ART, borderRadius: 10, borderWidth: 2, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  stack: { width: 68, height: 68 },
  strip: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 7, paddingTop: 6, paddingBottom: 2 },
  op: { fontFamily: fonts.pixel, fontSize: 9, color: colors.inkMuted },
}));

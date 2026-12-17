import React from 'react';
import { Image, Text, View } from 'react-native';

import { Buddy } from '@/components/Buddy';
import { EstimateText } from '@/components/nudge/EstimateText';
import { FoodTile, URGENCY_BG } from '@/components/nudge/FoodTile';
import { PixelIcon } from '@/components/nudge/icons';
import { IngredientStrip } from '@/components/nudge/NudgeArt';
import { Tag } from '@/components/nudge/Tag';
import { PixelFoodArt } from '@/components/PixelFoodArt';
import { Tappable } from '@/components/Tappable';
import { WidgetFrame } from '@/components/widgets/WidgetFrame';
import type { CalmModel, CookModel, PastModel, ShopModel, ToggleModel, UseTodayModel, WeekModel } from '@/lib/widgetData';

import { colors } from '@/theme/colors';
import { fonts } from '@/theme/fonts';
import { isPaper, themedConst, themedStyles, useTheme } from '@/theme/theme';
import { PAPER_ART, PLAY_ART } from '@/assets/themeArtPngs';


// The six home-screen widgets and the Shopping mode switch, drawn from the same models the native
// widgets will use. Small, medium and large match what an iPhone home screen offers.


// The sleeping sprout and the basket: pixel drawings in Pixel, the theme's own art otherwise.
function ThemeArt({ name, size, children }: { name: 'sprout' | 'basket'; size: number; children: React.ReactNode }) {
  const theme = useTheme();
  if (theme.id === 'pixel') return <>{children}</>;
  const art = isPaper(theme) ? PAPER_ART : PLAY_ART;
  return <Image source={art[name]} style={{ width: size, height: size }} accessibilityIgnoresInvertColors />;
}

export function UseTodayWidget({ model }: { model: UseTodayModel }) {
  return (
    <WidgetFrame size="small" label="USE TODAY" right={<Tag label={String(model.dueCount)} tone={colors.todayBadgeBg} />}>
      <View style={styles.artRow}>
        <FoodTile food={model.food} urgency={model.food.urgency} size={54} />
      </View>
      <Text style={styles.name} numberOfLines={1}>{model.food.name}</Text>
      <EstimateText text={model.line} style={styles.sub} numberOfLines={1} />
    </WidgetFrame>
  );
}

export function CookTonightWidget({ model }: { model: CookModel }) {
  return (
    <WidgetFrame size="medium" tint="pink" label="COOK TONIGHT" right={<Tag label={model.tag} tone={model.missing ? colors.urgentBadgeBg : colors.expiringBadgeBg} />}>
      <Text style={styles.recipe} numberOfLines={1}>{model.dish}</Text>
      <IngredientStrip ingredients={model.ingredients} dish={model.dishFood} />
      <Text style={styles.note}>{model.note}</Text>
    </WidgetFrame>
  );
}

const BAR: Record<string, string> = themedConst(() => ({ today: colors.red, soon: colors.orange, fresh: colors.green, past: colors.red }));

export function ThisWeekWidget({ model }: { model: WeekModel }) {
  return (
    <WidgetFrame size="medium" tint="sky" label="THIS WEEK" right={<Tag label={`${model.total} EXPIRING`} tone={colors.expiringBadgeBg} />}>
      <View style={styles.week} accessibilityLabel="Food expiring in the next 7 days">
        {model.days.map((d, i) => (
          <View key={i} style={[styles.day, d.today && { backgroundColor: colors.expiringBadgeBg }]}>
            <Text style={styles.dayLabel}>{d.label}</Text>
            <Text style={styles.dayDate}>{d.date}</Text>
            <View style={styles.dayFoods}>
              {d.foods.slice(0, 2).map((f) => <PixelFoodArt key={f.id} category={f.category} name={f.name} size={24} />)}
              {d.foods.length > 2 ? <Text style={styles.more}>+{d.foods.length - 2}</Text> : null}
            </View>
            <View style={[styles.bar, { backgroundColor: d.tone ? BAR[d.tone] : 'transparent' }]} />
          </View>
        ))}
      </View>
    </WidgetFrame>
  );
}

export function PastDateWidget({ model }: { model: PastModel }) {
  return (
    <WidgetFrame size="medium" tint="butter" label="PAST THEIR DATE" right={<Tag label={String(model.total)} tone={colors.todayBadgeBg} />}>
      {model.rows.map((r) => (
        <View key={r.food.id} style={styles.pastRow}>
          <FoodTile food={r.food} urgency="past" size={40} />
          <Text style={styles.pastName} numberOfLines={1}>{r.food.name}</Text>
          <Tag label={r.label} tone={colors.todayBadgeBg} />
        </View>
      ))}
    </WidgetFrame>
  );
}

export function BeforeYouShopWidget({ model }: { model: ShopModel }) {
  return (
    <WidgetFrame size="large" tint="sky" label="BEFORE YOU SHOP" right={<Tag label={model.tag} tone={colors.sky} />}>
      <View style={styles.cols}>
        <View style={[styles.col, { backgroundColor: colors.freshBg }]}>
          <Text style={styles.colHead}>SKIP · YOU HAVE</Text>
          {model.skip.length ? model.skip.map((r, i) => <ShopRowView key={i} row={r} />) : <Text style={styles.shopSub}>Nothing in your fridge yet</Text>}
        </View>
        <View style={[styles.col, { backgroundColor: colors.white }]}>
          <Text style={styles.colHead}>GET · LOW OR NEEDED</Text>
          {model.get.length ? model.get.map((r, i) => <ShopRowView key={i} row={r} box />) : <Text style={styles.shopSub}>Nothing low</Text>}
        </View>
      </View>
    </WidgetFrame>
  );
}

function ShopRowView({ row, box }: { row: ShopModel['skip'][number]; box?: boolean }) {
  return (
    <View style={styles.shopRow}>
      {box ? <View style={styles.checkbox} /> : null}
      <PixelFoodArt category={row.food.category} name={row.food.name} size={30} />
      <View style={{ flex: 1 }}>
        <Text style={styles.shopName} numberOfLines={1}>{row.food.name}</Text>
        <EstimateText text={row.sub} style={styles.shopSub} numberOfLines={1} />
      </View>
    </View>
  );
}

export function CalmWidget({ model }: { model: CalmModel }) {
  return (
    <WidgetFrame size="small" tint="fridge" label="ALL CALM">
      <View style={styles.calmArt}>
        <View style={styles.shelf}><ThemeArt name="sprout" size={52}><Buddy scale={0.66} asleep /></ThemeArt></View>
      </View>
      <Text style={styles.name}>Nothing due</Text>
      {model.next ? <EstimateText text={model.next} style={styles.sub} numberOfLines={1} /> : null}
    </WidgetFrame>
  );
}

// The one widget with a control: a switch you can flip without opening the app.
export function ShoppingModeWidget({ model, onToggle }: { model: ToggleModel; onToggle?: (on: boolean) => void }) {
  return (
    <WidgetFrame size="small" tint={model.on ? 'shopOn' : 'cream'} label="SHOPPING MODE">
      <View style={styles.artRow}>
        <View style={styles.basketTile}><ThemeArt name="basket" size={44}><PixelIcon name="basket" width={32} /></ThemeArt></View>
      </View>
      <Tappable
        style={styles.switchRow}
        onPress={() => onToggle?.(!model.on)}
        scaleTo={0.97}
        accessibilityRole="switch"
        accessibilityLabel="Shopping mode"
        accessibilityState={{ checked: model.on }}
      >
        <View style={[styles.track, model.on && { backgroundColor: colors.freshBadgeBg }]}>
          <View style={[styles.knob, { left: model.on ? 22 : 2 }]} />
        </View>
        <View>
          <Text style={styles.switchText}>{model.on ? 'On' : 'Off'}</Text>
          {model.on ? <Text style={styles.sub}>{model.toGet} to get</Text> : null}
        </View>
      </Tappable>
    </WidgetFrame>
  );
}

export { URGENCY_BG };

const styles = themedStyles(() => ({
  artRow: { paddingTop: 2, flexDirection: 'row', alignItems: 'flex-end' },
  name: { fontFamily: fonts.hand, fontSize: 23, lineHeight: 23, color: colors.ink },
  sub: { fontFamily: fonts.hand, fontSize: 17, lineHeight: 17, color: colors.inkMuted },
  recipe: { fontFamily: fonts.hand, fontSize: 24, lineHeight: 24, color: colors.ink },
  note: { fontFamily: fonts.hand, fontSize: 19, lineHeight: 19, color: colors.inkMuted },
  week: { flexDirection: 'row', gap: 4, height: 98 },
  day: { flex: 1, borderWidth: 2, borderColor: colors.ink, borderRadius: 8, backgroundColor: colors.paper, alignItems: 'center', paddingTop: 5, gap: 3, overflow: 'hidden' },
  dayLabel: { fontFamily: fonts.pixel, fontSize: 6, color: colors.ink, letterSpacing: -0.5 },
  dayDate: { fontFamily: fonts.hand, fontSize: 18, lineHeight: 18, color: colors.inkMuted },
  dayFoods: { flex: 1, alignItems: 'center' },
  more: { fontFamily: fonts.pixel, fontSize: 6, color: colors.inkMuted },
  bar: { alignSelf: 'stretch', height: 6, borderTopWidth: 2, borderTopColor: colors.ink },
  pastRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 3 },
  pastName: { flex: 1, fontFamily: fonts.hand, fontSize: 22, lineHeight: 22, color: colors.ink },
  cols: { flexDirection: 'row', gap: 10, flex: 1 },
  col: { flex: 1, borderWidth: 2, borderColor: colors.ink, borderRadius: 10, padding: 9, gap: 9, alignSelf: 'flex-start' },
  colHead: { fontFamily: fonts.pixel, fontSize: 7, lineHeight: 10, color: colors.ink },
  shopRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  checkbox: { width: 14, height: 14, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.paper },
  shopName: { fontFamily: fonts.hand, fontSize: 19, lineHeight: 19, color: colors.ink },
  shopSub: { fontFamily: fonts.hand, fontSize: 17, lineHeight: 17, color: colors.inkMuted },
  calmArt: { alignItems: 'center', paddingTop: 2 },
  shelf: { borderBottomWidth: 5, borderBottomColor: colors.shelf, paddingHorizontal: 12, height: 56, justifyContent: 'flex-end' },
  basketTile: { width: 54, height: 54, borderRadius: 10, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.sky, alignItems: 'center', justifyContent: 'center' },
  switchRow: { marginTop: 'auto', flexDirection: 'row', alignItems: 'center', gap: 9 },
  track: { width: 44, height: 24, borderWidth: 2, borderColor: colors.ink, backgroundColor: colors.paper },
  knob: { position: 'absolute', top: 2, width: 16, height: 16, backgroundColor: colors.ink },
  switchText: { fontFamily: fonts.hand, fontSize: 22, lineHeight: 22, color: colors.ink },
}));

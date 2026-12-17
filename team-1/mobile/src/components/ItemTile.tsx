import React, { useEffect } from 'react';
import { Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
  Easing,
  FadeOut,
  useReducedMotion,
} from 'react-native-reanimated';

import { PixelFoodArt } from '@/components/PixelFoodArt';
import { Tappable } from '@/components/Tappable';
import { colors } from '@/theme/colors';
import { fonts } from '@/theme/fonts';
import { amountLabel, expiryLabel } from '@/lib/expiry';
import { daysUntil, FridgeItem } from '@/types/fridge';
import { activeTheme, isPaper, themedConst, themedStyles, useTheme } from '@/theme/theme';
import { paperHome as PH, playHome as YH } from '@/theme/homeStyles';

// Hold an item to open the hold menu, then slide onto an action and let go.
export interface TileHold {
  fingerX: SharedValue<number>;
  fingerY: SharedValue<number>;
  onStart: (item: FridgeItem, x: number, y: number) => void;
  onEnd: (item: FridgeItem, x: number, y: number) => void;
  onAction: (item: FridgeItem, action: 'used' | 'tossed') => void;
}

interface ItemTileProps {
  item: FridgeItem;
  onPress: () => void;
  hold?: TileHold;
  held?: boolean;
  pending?: boolean;
}

type Tier = 'critical' | 'soon' | 'later' | 'fresh';

// Paper only marks what needs using: the accent for today/tomorrow, a quiet grey for the rest.
const DOT_COLOR: Record<Tier, string> = themedConst(() =>
  isPaper(activeTheme())
    ? { critical: colors.red, soon: colors.red, later: colors.shelf, fresh: colors.shelf }
    : { critical: colors.red, soon: colors.orange, later: colors.yellow, fresh: colors.green }
);

const BADGE_BG: Record<'critical' | 'soon' | 'later', string> = themedConst(() => ({
  critical: colors.todayBadgeBg,
  soon: colors.urgentBadgeBg,
  later: colors.expiringBadgeBg,
}));

function tierOf(days: number): Tier {
  if (days <= 0) return 'critical';
  if (days === 1) return 'soon';
  if (days <= 3) return 'later';
  return 'fresh';
}

function badgeLabel(days: number): string {
  if (days < 0) return 'OVERDUE';
  if (days === 0) return 'TODAY';
  if (days === 1) return '1 DAY';
  return `${days} DAYS`;
}

export function ItemTile({ item, onPress, hold, held, pending }: ItemTileProps) {
  const theme = useTheme();
  const paper = isPaper(theme);
  const play = theme.id === 'play';
  const days = daysUntil(item.expiryDate);
  const tier = tierOf(days);
  const reducedMotion = useReducedMotion();
  // Pixel wobbles food due soon; Play bobs food due now (the design's pl-bob); Paper stays still.
  const wobbles = !reducedMotion && !pending && !paper && !play && (tier === 'critical' || tier === 'soon');
  const bobs = !reducedMotion && !pending && play && tier === 'critical';

  const rotation = useSharedValue(0);
  const lift = useSharedValue(0);

  useEffect(() => {
    if (bobs) {
      const half = { duration: 900, easing: Easing.inOut(Easing.ease) };
      lift.value = withRepeat(withSequence(withTiming(-3, half), withTiming(0, half)), -1);
      rotation.value = withRepeat(withSequence(withTiming(-5, half), withTiming(0, half)), -1);
    } else if (wobbles) {
      rotation.value = withDelay(
        Math.random() * 500,
        withRepeat(
          withSequence(
            withTiming(-6, { duration: 120 }),
            withTiming(6, { duration: 240 }),
            withTiming(-4, { duration: 200 }),
            withTiming(0, { duration: 150 }),
            withTiming(0, { duration: 1400 })
          ),
          -1
        )
      );
    } else {
      rotation.value = 0;
      lift.value = 0;
    }
  }, [wobbles, bobs, rotation, lift]);

  const wobbleStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: lift.value }, { rotate: `${rotation.value}deg` }],
  }));

  const holding = useSharedValue(false);
  const holdGesture = Gesture.Pan()
    .enabled(!!hold)
    .activateAfterLongPress(350)
    .onStart((e) => {
      if (!hold) return;
      holding.set(true);
      hold.fingerX.set(e.absoluteX);
      hold.fingerY.set(e.absoluteY);
      runOnJS(hold.onStart)(item, e.absoluteX, e.absoluteY);
    })
    .onUpdate((e) => {
      if (!hold) return;
      hold.fingerX.set(e.absoluteX);
      hold.fingerY.set(e.absoluteY);
    })
    .onFinalize((e) => {
      if (!hold || !holding.get()) return;
      holding.set(false);
      runOnJS(hold.onEnd)(item, e.absoluteX, e.absoluteY);
    });

  const tile = (
    <Tappable
      onPress={onPress}
      disabled={pending}
      style={[styles.slot, paper && PH.tile, play && YH.tile, held && styles.held, pending && styles.pending]}
      accessibilityLabel={`${item.name}, ${expiryLabel(item.expiryDate)}, ${badgeLabel(days).toLowerCase()}, ${amountLabel(item.amountLeft ?? 1)} left`}
      accessibilityHint={hold ? 'Opens the item. Hold and slide for Used it or Tossed it.' : undefined}
      accessibilityActions={
        hold
          ? [
              { name: 'used', label: 'Used it' },
              { name: 'tossed', label: 'Tossed it' },
            ]
          : undefined
      }
      onAccessibilityAction={(e) => {
        const name = e.nativeEvent.actionName;
        if (hold && (name === 'used' || name === 'tossed')) hold.onAction(item, name);
      }}
    >
      {/* Pixel: a boxed badge above the food. Play: a tilted sticker in the corner. Paper: a caption under the name. */}
      {tier !== 'fresh' && !paper && (
        <View
          style={[
            styles.badge,
            { backgroundColor: BADGE_BG[tier] },
            play && YH.tileSticker,
            play && tier === 'critical' && YH.tileStickerHot,
            play && days < 0 && YH.tileStickerOverdue,
          ]}
        >
          <Text style={[styles.badgeText, play && YH.tileStickerText]}>{badgeLabel(days)}</Text>
        </View>
      )}
      <Animated.View style={[wobbleStyle, wobbles && styles.glow]}>
        <PixelFoodArt category={item.category} name={item.name} size={paper ? 56 : play ? 54 : 55} />
      </Animated.View>
      {play ? null : <View style={[styles.dot, { backgroundColor: DOT_COLOR[tier] }, paper && PH.tileDot, paper && tier === 'critical' && PH.tileDotHot]} />}
      <Text style={[styles.name, paper && PH.tileName, play && YH.tileName]} numberOfLines={1}>
        {item.name}
      </Text>
      {paper ? (
        <Text style={[PH.tileCaption, tier === 'critical' && PH.tileCaptionHot]} numberOfLines={1}>
          {tier === 'fresh' ? expiryLabel(item.expiryDate).toUpperCase() : badgeLabel(days)}
        </Text>
      ) : play ? (
        tier === 'fresh' ? <Text style={YH.tileDate}>{expiryLabel(item.expiryDate)}</Text> : null
      ) : (
        <Text style={styles.date}>{expiryLabel(item.expiryDate)}</Text>
      )}
      {(item.amountLeft ?? 1) < 1 ? (
        <Text style={paper ? PH.tileCaption : play ? YH.tileDate : styles.date}>
          {paper ? `${amountLabel(item.amountLeft!)} LEFT` : `${amountLabel(item.amountLeft!)} left`}
        </Text>
      ) : null}
    </Tappable>
  );
  const animated = <Animated.View exiting={reducedMotion ? undefined : FadeOut.duration(180)}>{tile}</Animated.View>;
  return hold ? <GestureDetector gesture={holdGesture}>{animated}</GestureDetector> : animated;
}

export function EmptySlot() {
  const theme = useTheme();
  const paper = isPaper(theme);
  return <View style={[styles.emptySlot, paper && PH.emptySlot, theme.id === 'play' && YH.emptySlot]} />;
}

const styles = themedStyles(() => ({
  slot: {
    width: 96,
    alignItems: 'center',
  },
  date: { fontFamily: fonts.hand, fontSize: 16, color: colors.inkMuted },
  pending: { backgroundColor: colors.mint },
  held: {
    opacity: 0.25,
  },
  badge: {
    position: 'absolute',
    top: -11,
    zIndex: 2,
    borderWidth: 2,
    borderColor: colors.ink,
    paddingHorizontal: 5,
    paddingVertical: 3,
    shadowColor: colors.ink,
    shadowOffset: { width: 1, height: 2 },
    shadowOpacity: 1,
    shadowRadius: 0,
    elevation: 3,
  },
  badgeText: {
    fontFamily: fonts.pixel,
    fontSize: 6,
    color: colors.ink,
  },
  glow: {
    shadowColor: colors.orange,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.55,
    shadowRadius: 5,
  },
  dot: {
    position: 'absolute',
    top: 44,
    right: 14,
    width: 11,
    height: 11,
    borderWidth: 2,
    borderColor: colors.ink,
  },
  name: {
    fontFamily: fonts.hand,
    fontSize: 19,
    color: colors.ink,
    marginTop: 2,
    maxWidth: 92,
  },
  emptySlot: {
    width: 96,
    height: 55,
  },
}));

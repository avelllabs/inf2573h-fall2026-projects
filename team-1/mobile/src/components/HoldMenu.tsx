import * as Haptics from 'expo-haptics';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, runOnJS, SharedValue, useAnimatedReaction, useAnimatedStyle, withSpring, ZoomIn } from 'react-native-reanimated';

import { PixelFoodArt } from '@/components/PixelFoodArt';
import { colors } from '@/theme/colors';
import { fonts } from '@/theme/fonts';
import { FridgeItem } from '@/types/fridge';
import { themedConst, themedStyles } from '@/theme/theme';

export type HoldAction = 'used' | 'tossed';
export interface HoldButton {
  id: HoldAction;
  x: number;
  y: number;
}
export interface HoldState {
  item: FridgeItem;
  originX: number;
  originY: number;
  buttons: HoldButton[];
}
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const RADIUS = 92;
const BUTTON = 62;
const HIT = 46;

const LOOK: Record<HoldAction, { glyph: string; label: string; tone: string }> = themedConst(() => ({
  used: { glyph: '✓', label: 'USED IT!', tone: colors.green },
  tossed: { glyph: '✕', label: 'TOSSED IT', tone: colors.todayBadgeBg },
}));

// Fans the buttons out above the finger, like Pinterest's hold menu: below it near the top of the
// screen, and tilted inward near the left or right edge so they stay on screen. All in window coords.
export function holdLayout(item: FridgeItem, originX: number, originY: number, area: Rect): HoldState {
  const nearTop = originY - area.y < RADIUS + 90;
  const nearLeft = originX - area.x < RADIUS;
  const nearRight = area.x + area.width - originX < RADIUS;
  let angles = [-130, -50];
  if (nearLeft) angles = [-75, -15];
  if (nearRight) angles = [-165, -105];
  if (nearTop) angles = angles.map((a) => -a);
  const ids: HoldAction[] = ['used', 'tossed'];
  // Keep Used it on the left whichever way the arc points.
  const buttons = angles
    .map((deg) => ({ x: originX + RADIUS * Math.cos((deg * Math.PI) / 180), y: originY + RADIUS * Math.sin((deg * Math.PI) / 180) }))
    .sort((a, b) => a.x - b.x)
    .map((b, i) => ({ ...b, id: ids[i] }));
  return { item, originX, originY, buttons };
}

export function hitButton(hold: HoldState, x: number, y: number): HoldAction | null {
  const hit = hold.buttons.find((b) => Math.hypot(b.x - x, b.y - y) < HIT);
  return hit?.id ?? null;
}

function ActionButton({ button, area, fingerX, fingerY, index }: { button: HoldButton; area: Rect; fingerX: SharedValue<number>; fingerY: SharedValue<number>; index: number }) {
  const look = LOOK[button.id];
  const hover = useAnimatedStyle(() => {
    const on = Math.hypot(button.x - fingerX.value, button.y - fingerY.value) < HIT;
    return { transform: [{ scale: withSpring(on ? 1.3 : 1, { damping: 14, stiffness: 260 }) }] };
  });
  const label = useAnimatedStyle(() => {
    const on = Math.hypot(button.x - fingerX.value, button.y - fingerY.value) < HIT;
    return { opacity: on ? 1 : 0 };
  });
  return (
    <View style={[styles.buttonWrap, { left: button.x - area.x - BUTTON / 2, top: button.y - area.y - BUTTON / 2 }]}>
      <Animated.View style={[styles.label, label]}>
        <Text style={styles.labelText}>{look.label}</Text>
      </Animated.View>
      <Animated.View entering={ZoomIn.delay(40 * index).duration(160)}>
        <Animated.View style={[styles.button, { backgroundColor: look.tone }, hover]}>
          <Text style={styles.glyph}>{look.glyph}</Text>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

// The dimmed overlay shown while an item is held. Touches stay with the item's own gesture, so this
// only draws; the screen decides what a release over a button does.
export function HoldMenu({ hold, area, fingerX, fingerY }: { hold: HoldState | null; area: Rect; fingerX: SharedValue<number>; fingerY: SharedValue<number> }) {
  useAnimatedReaction(
    () => {
      if (!hold) return -1;
      return hold.buttons.findIndex((b) => Math.hypot(b.x - fingerX.value, b.y - fingerY.value) < HIT);
    },
    (now, before) => {
      if (now !== before && now >= 0) runOnJS(Haptics.selectionAsync)();
    },
    [hold]
  );

  if (!hold) return null;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Animated.View entering={FadeIn.duration(150)} style={[StyleSheet.absoluteFill, styles.dim]} />
      <View style={[styles.origin, { left: hold.originX - area.x - 40, top: hold.originY - area.y - 40 }]}>
        <PixelFoodArt category={hold.item.category} name={hold.item.name} size={52} />
      </View>
      {hold.buttons.map((b, i) => (
        <ActionButton key={b.id} button={b} area={area} fingerX={fingerX} fingerY={fingerY} index={i} />
      ))}
    </View>
  );
}

const styles = themedStyles(() => ({
  dim: {
    backgroundColor: 'rgba(43, 43, 58, 0.55)',
  },
  origin: {
    position: 'absolute',
    width: 80,
    height: 80,
    borderRadius: 40,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.paper,
    borderWidth: 3,
    borderColor: colors.ink,
  },
  buttonWrap: {
    position: 'absolute',
    width: BUTTON,
    alignItems: 'center',
  },
  button: {
    width: BUTTON,
    height: BUTTON,
    borderRadius: BUTTON / 2,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: colors.ink,
  },
  glyph: {
    fontSize: 26,
    fontWeight: '900',
    color: colors.ink,
  },
  label: {
    position: 'absolute',
    bottom: BUTTON + 14,
    width: 120,
    alignItems: 'center',
  },
  labelText: {
    fontFamily: fonts.pixel,
    fontSize: 8,
    color: colors.ink,
    backgroundColor: colors.paper,
    borderWidth: 2,
    borderColor: colors.ink,
    paddingHorizontal: 6,
    paddingVertical: 4,
    overflow: 'hidden',
  },
}));

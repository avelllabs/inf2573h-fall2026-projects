// Icons drawn exactly as in the Paper and Play Mode designs (FridgePal Theme Options artifact).
import React, { useEffect } from 'react';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Ellipse, Path } from 'react-native-svg';

const CHEVRON = 'M6 9l6 6 6-6';
const SORT = 'M8 4v16M8 4L4.5 7.5M8 4l3.5 3.5M16 20V4M16 20l-3.5-3.5M16 20l3.5-3.5';
const PLUS = 'M12 5v14M5 12h14';
const BURST = 'M50 4l9 14 16-6 1 17 17 3-8 15 12 12-16 7 3 17-17-2-6 16-11-13-11 13-6-16-17 2 3-17-16-7 12-12-8-15 17-3 1-17 16 6z';

const line = (d: string, size: number, color: string, width: number) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" accessibilityElementsHidden>
    <Path d={d} stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

export const ChevronIcon = ({ size, color, width }: { size: number; color: string; width: number }) => line(CHEVRON, size, color, width);
export const SortIcon = ({ size, color, width }: { size: number; color: string; width: number }) => line(SORT, size, color, width);
export const PlusIcon = ({ size, color, width }: { size: number; color: string; width: number }) => line(PLUS, size, color, width);

// Play Mode's streak: an orange burst that turns once every 14 seconds.
export function StreakBurst({ size, ink }: { size: number; ink: string }) {
  const reduced = useReducedMotion();
  const turn = useSharedValue(0);
  useEffect(() => {
    if (!reduced) turn.value = withRepeat(withTiming(360, { duration: 14000, easing: Easing.linear }), -1);
  }, [reduced, turn]);
  const spin = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value}deg` }] }));
  return (
    <Animated.View style={[{ position: 'absolute', width: size, height: size }, spin]} pointerEvents="none">
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Path d={BURST} fill="#FF9F1C" stroke={ink} strokeWidth={5} strokeLinejoin="round" />
      </Svg>
    </Animated.View>
  );
}

export type SproutStage = 'seed' | 'sprout' | 'leafy' | 'bloom';
export interface SproutColors { body: string; ink: string; face: string; leaf: string; cheek?: string }

// Sprout as a round bean with a stem: Play Mode's profile picture, and Sprout in Paper and Paper Dark.
// Leaves grow with each stage (seed: none, sprout: one, leafy: two, bloom: two and a flower).
export function SproutBean({ size, colors: c, stage = 'sprout', asleep = false }: { size: number; colors: SproutColors; stage?: SproutStage; asleep?: boolean }) {
  const leaves = stage === 'seed' ? 0 : stage === 'sprout' ? 1 : 2;
  return (
    // Framed 2 units lower than the drawing's origin so the bean sits centred in round icons.
    <Svg width={size} height={size} viewBox="0 2 40 40" accessibilityElementsHidden>
      {/* The stem runs into the body, so it never looks detached. */}
      <Path d="M20 16v-8" stroke={c.ink} strokeWidth={3} strokeLinecap="round" />
      {leaves >= 1 ? <Path d="M20 9c0-5 5-7 9-6-1 5-5 7-9 6z" fill={c.leaf} stroke={c.ink} strokeWidth={2.2} strokeLinejoin="round" /> : null}
      {leaves >= 2 ? <Path d="M20 9c0-5-5-7-9-6 1 5 5 7 9 6z" fill={c.leaf} stroke={c.ink} strokeWidth={2.2} strokeLinejoin="round" /> : null}
      {stage === 'bloom' ? <Circle cx={20} cy={6} r={2.6} fill="#FF7AC6" stroke={c.ink} strokeWidth={1.8} /> : null}
      <Ellipse cx={20} cy={25} rx={13} ry={11} fill={c.body} stroke={c.ink} strokeWidth={3} />
      {asleep ? (
        <>
          <Path d="M13 24h4M23 24h4" stroke={c.face} strokeWidth={2.2} strokeLinecap="round" />
        </>
      ) : (
        <>
          <Circle cx={15} cy={24} r={2.2} fill={c.face} />
          <Circle cx={25} cy={24} r={2.2} fill={c.face} />
        </>
      )}
      {c.cheek ? (
        <>
          <Ellipse cx={11.5} cy={27.5} rx={1.8} ry={1.1} fill={c.cheek} />
          <Ellipse cx={28.5} cy={27.5} rx={1.8} ry={1.1} fill={c.cheek} />
        </>
      ) : null}
      <Path d="M16 29q4 3 8 0" fill="none" stroke={c.face} strokeWidth={2.4} strokeLinecap="round" />
    </Svg>
  );
}

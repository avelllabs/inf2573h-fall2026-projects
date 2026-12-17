import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';

import { useAppSize } from '@/hooks/useAppSize';
import Animated, { Easing, useAnimatedStyle, useSharedValue, useReducedMotion, withDelay, withRepeat, withTiming } from 'react-native-reanimated';

import { colors } from '@/theme/colors';
import { themedConst, themedStyles } from '@/theme/theme';

const PIECES = themedConst(() => ([
  { x: 0.08, color: colors.yellow, delay: 0 },
  { x: 0.2, color: colors.green, delay: 450 },
  { x: 0.33, color: colors.todayBadgeBg, delay: 1000 },
  { x: 0.47, color: colors.sky, delay: 200 },
  { x: 0.6, color: colors.orange, delay: 750 },
  { x: 0.73, color: colors.mint, delay: 1300 },
  { x: 0.86, color: colors.yellow, delay: 350 },
]));

export function Confetti() {
  const { width, height } = useAppSize();
  const reducedMotion = useReducedMotion();
  if (reducedMotion) return null;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {PIECES.map((p, i) => (
        <Piece key={i} left={p.x * width} color={p.color} delay={p.delay} fall={height + 80} />
      ))}
    </View>
  );
}

function Piece({ left, color, delay, fall }: { left: number; color: string; delay: number; fall: number }) {
  const progress = useSharedValue(0);
  useEffect(() => {
    progress.value = withDelay(delay, withRepeat(withTiming(1, { duration: 2600, easing: Easing.linear }), -1));
  }, [delay, progress]);
  const style = useAnimatedStyle(() => ({
    transform: [{ translateY: -60 + progress.value * fall }, { rotate: `${progress.value * 600}deg` }],
  }));
  return <Animated.View style={[styles.piece, { left, backgroundColor: color }, style]} />;
}

const styles = themedStyles(() => ({
  piece: {
    position: 'absolute',
    top: 0,
    width: 10,
    height: 10,
    borderWidth: 2,
    borderColor: colors.ink,
  },
}));

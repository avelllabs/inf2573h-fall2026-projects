import React, { useEffect, useId, useRef, useState } from 'react';
import { Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useIsFocused } from 'expo-router';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import Animated, { cancelAnimation, Easing, type SharedValue, useAnimatedProps, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import type { TrainingHeroMode } from '../lib/training-hero';
import { useAppTheme } from '../theme';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const AnimatedPath = Animated.createAnimatedComponent(Path);

function TrackLight({ phase, offset, fill, radius }: { phase: SharedValue<number>; offset: number; fill: string; radius: number }) {
  const animatedProps = useAnimatedProps(() => {
    const angle = (phase.value - offset) * Math.PI * 2;
    return { cx: 210 + Math.cos(angle) * 107, cy: 120 + Math.sin(angle) * 47 };
  });
  return <AnimatedCircle animatedProps={animatedProps} r={radius} fill={fill}/>;
}

function StrengthFold({ phase, index, fill }: { phase: SharedValue<number>; index: number; fill: string }) {
  const animatedProps = useAnimatedProps(() => {
    const press = (1 - Math.cos(phase.value * Math.PI * 2)) / 2;
    const x = 210 + (index - 3) * (24 - press * 6);
    const top = 64 + Math.abs(index - 3) * 6 + press * 8;
    const bottom = 178 - Math.abs(index - 3) * 3 - press * 8;
    return { d: `M${x - 7} ${bottom} C${x - 21} ${bottom - 27} ${x - 17} ${top + 18} ${x + 7} ${top} C${x + 20} ${top + 30} ${x + 18} ${bottom - 19} ${x - 7} ${bottom}Z` };
  });
  return <AnimatedPath animatedProps={animatedProps} fill={fill}/>;
}

function RestPetal({ phase, index, fill }: { phase: SharedValue<number>; index: number; fill: string }) {
  const animatedProps = useAnimatedProps(() => {
    const breath = (1 - Math.cos(phase.value * Math.PI * 2)) / 2;
    const angle = (index - 2) * (0.43 + breath * 0.035);
    const length = 106 + breath * 9 - Math.abs(index - 2) * 8;
    const tipX = 210 + Math.sin(angle) * length, tipY = 179 - Math.cos(angle) * length;
    const side = 24 + breath * 2;
    return { d: `M210 179 C${tipX - side} ${tipY + 35} ${tipX - side * 0.8} ${tipY + 10} ${tipX} ${tipY} C${tipX + side * 0.8} ${tipY + 10} ${tipX + side} ${tipY + 35} 210 179Z` };
  });
  return <AnimatedPath animatedProps={animatedProps} fill={fill} stroke={fill} strokeWidth={0.6}/>;
}

/** Original abstract motion; not an exercise demonstration, heart-rate reading or reward. */
export function AnimatedTrainingHero({ mode = 'neutral', active = true, height = 224 }: { mode?: TrainingHeroMode; active?: boolean; height?: number }) {
  const { colors, motionEnabled } = useAppTheme();
  const focused = useIsFocused();
  const viewport = useWindowDimensions();
  const surface = useRef<View>(null);
  const [visible, setVisible] = useState(false);
  const id = useId().replace(/:/g, '');
  const phase = useSharedValue(0);
  const moving = mode !== 'neutral' && motionEnabled && active && focused && visible;

  useEffect(() => {
    if (!active || !focused || !motionEnabled || mode === 'neutral') return;
    if (Platform.OS === 'web' && typeof IntersectionObserver !== 'undefined') {
      const observer = new IntersectionObserver(entries => setVisible(entries.some(entry => entry.isIntersecting && entry.intersectionRatio > 0)), { threshold: [0, 0.05] });
      if (surface.current) observer.observe(surface.current as unknown as Element);
      return () => observer.disconnect();
    }
    // Native scroll containers have no IntersectionObserver. A low-frequency bounds
    // check gates the UI-thread animation without rendering a JS frame loop.
    let mounted = true;
    const check = () => surface.current?.measureInWindow((x, y, width, measuredHeight) => {
      if (mounted) setVisible(width > 0 && measuredHeight > 0 && x < viewport.width && x + width > 0 && y < viewport.height && y + measuredHeight > 0);
    });
    check();
    const timer = setInterval(check, 400);
    return () => { mounted = false; clearInterval(timer); };
  }, [active, focused, mode, motionEnabled, viewport.height, viewport.width]);

  useEffect(() => { cancelAnimation(phase); phase.set(0); }, [mode, phase]);

  useEffect(() => {
    cancelAnimation(phase);
    // A settled, complete composition remains when reduced motion is enabled.
    if (!motionEnabled) phase.set(0);
    if (moving) phase.set(withRepeat(withTiming(phase.get() + 1, { duration: mode === 'rest' ? 9200 : mode === 'strength' ? 6200 : 7200, easing: Easing.linear }), -1, false));
    return () => cancelAnimation(phase);
  }, [mode, motionEnabled, moving, phase]);

  return <View ref={surface} collapsable={false} testID={`training-hero-${mode}`} style={{ height, backgroundColor: colors.hero }}>
    <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%" viewBox="0 0 420 248" preserveAspectRatio="xMidYMid slice" focusable={false}>
        <Defs>
          <LinearGradient id={`${id}sky`} x1="0" y1="0" x2="0.8" y2="1"><Stop offset="0" stopColor={colors.hero}/><Stop offset="1" stopColor={colors.card}/></LinearGradient>
          <LinearGradient id={`${id}porcelain`} x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor={colors.card}/><Stop offset="0.55" stopColor={colors.accentContainer}/><Stop offset="1" stopColor={colors.heroMuted}/></LinearGradient>
          <LinearGradient id={`${id}fold`} x1="0" y1="0" x2="1" y2="0"><Stop offset="0" stopColor={colors.accent}/><Stop offset="0.48" stopColor={colors.heroMuted}/><Stop offset="1" stopColor={colors.card}/></LinearGradient>
        </Defs>
        <Rect width={420} height={248} fill={`url(#${id}sky)`}/>
        {mode === 'cardio' && <G transform="rotate(-12 210 120)">
          <Ellipse cx={210} cy={120} rx={123} ry={63} fill="none" stroke={colors.heroMuted} strokeWidth={1} opacity={0.23}/>
          <Ellipse cx={210} cy={120} rx={107} ry={47} fill="none" stroke={colors.card} strokeWidth={19} opacity={0.8}/>
          <Ellipse cx={210} cy={120} rx={107} ry={47} fill="none" stroke={colors.heroMuted} strokeWidth={1} opacity={0.35}/>
          <Ellipse cx={210} cy={120} rx={90} ry={31} fill="none" stroke={colors.heroMuted} strokeWidth={1} opacity={0.23}/>
          {[0.09, 0.055, 0.026].map((offset, index) => <TrackLight key={offset} phase={phase} offset={offset} fill={colors.accentContainer} radius={3 + index * 2}/>)}
          <TrackLight phase={phase} offset={0} fill={colors.accent} radius={10}/>
        </G>}
        {mode === 'strength' && <>
          <Ellipse cx={210} cy={196} rx={92} ry={7} fill={colors.shadow} opacity={0.08}/>
          <Path d="M110 187H310" stroke={colors.heroMuted} opacity={0.2} strokeWidth={1}/>
          {Array.from({ length: 7 }, (_, index) => <StrengthFold key={index} phase={phase} index={index} fill={`url(#${id}fold)`}/>)}
        </>}
        {mode === 'rest' && <>
          <Ellipse cx={210} cy={195} rx={74} ry={5} fill={colors.shadow} opacity={0.07}/>
          {[0, 4, 1, 3, 2].map(index => <RestPetal key={index} phase={phase} index={index} fill={`url(#${id}porcelain)`}/>)}
          <Path d="M144 187Q210 197 276 187" fill="none" stroke={colors.heroMuted} opacity={0.3} strokeWidth={1}/>
        </>}
        {mode === 'neutral' && <G fill="none" stroke={colors.heroMuted} strokeWidth={1.4} opacity={0.5}>
          <Path d="M106 147C146 90 201 91 240 120S294 153 320 100"/>
          <Path d="M106 160C146 103 201 104 240 133S294 166 320 113"/>
          <Path d="M106 173C146 116 201 117 240 146S294 179 320 126"/>
        </G>}
      </Svg>
    </View>
  </View>;
}

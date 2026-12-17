import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, AppState, Easing, Platform, Text, View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { useChatTextSize } from '../lib/use-chat-text-size';
import { useAppTheme } from '../theme';
import { CoachAvatar } from './CoachAvatar';

export type CoachActivityMode = 'thinking' | 'planning' | 'strength' | 'food' | 'success';
/** Original companion poses indicate observable activity; modes are caller actions, never invented AI reasoning. */
export function CoachActivity({ label, active = true, mode = 'thinking', companion = true, compact = false }: { label: string; active?: boolean; mode?: CoachActivityMode; companion?: boolean; compact?: boolean }) {
  const { colors, motionPaused } = useAppTheme(); const { scale } = useChatTextSize();
  const [reduced, setReduced] = useState(true); const [foreground, setForeground] = useState(AppState.currentState === 'active');
  const [motion] = useState(() => new Animated.Value(0));
  useEffect(() => {
    let mounted = true, changed = false;
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', value => { changed = true; setReduced(value); });
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (mounted && !changed) setReduced(value); }).catch(() => {});
    const state = AppState.addEventListener('change', value => setForeground(value === 'active'));
    return () => { mounted = false; listener.remove(); state.remove(); };
  }, []);
  useEffect(() => {
    motion.setValue(0); if (!active || reduced || !foreground || motionPaused) return;
    const settings = { easing: Easing.inOut(Easing.sin), useNativeDriver: Platform.OS !== 'web', isInteraction: false };
    const sequence = Animated.sequence([Animated.timing(motion, { ...settings, toValue: 1, duration: mode === 'success' ? 400 : 850 }), Animated.timing(motion, { ...settings, toValue: 0, duration: mode === 'success' ? 500 : 1050 })]);
    const animation = mode === 'success' ? sequence : Animated.loop(sequence); animation.start(); return () => animation.stop();
  }, [active, foreground, reduced, mode, motion, motionPaused]);
  const badgeY = motion.interpolate({ inputRange: [0, 1], outputRange: [0, mode === 'strength' ? -14 : -4] });
  if (compact) return <View accessibilityLiveRegion="polite" accessible accessibilityLabel={label} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, alignSelf: 'flex-start', paddingVertical: 12, paddingHorizontal: 16, borderRadius: 22, backgroundColor: colors.soft }}>
    <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexDirection: 'row', gap: 5 }}>{[0, 1, 2].map(index => <Animated.View key={index} style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: colors.muted, opacity: motion.interpolate({ inputRange: [0, 1], outputRange: index === 1 ? [1, 0.35] : [0.35, 1] }) }}/>)}</View>
    <Text style={{ flexShrink: 1, fontSize: 13 * scale, lineHeight: 20 * scale, color: colors.muted }}>{label}</Text>
  </View>;
  return <View accessibilityLiveRegion="polite" accessibilityLabel={label} accessible style={{ flexDirection: 'row', gap: 10, alignItems: 'center', paddingVertical: 5 }}>
    <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: 70, height: 68 }}>
      <View style={{ position: 'absolute', bottom: 4, left: 11, width: 45, height: 6, borderRadius: 20, backgroundColor: colors.line, opacity: 0.55 }}/>
      <Animated.View style={{ position: 'absolute', left: 6, top: 10, transform: [{ translateY: motion.interpolate({ inputRange: [0, 1], outputRange: [0, mode === 'success' ? -10 : -3] }) }, { rotate: motion.interpolate({ inputRange: [0, 1], outputRange: [mode === 'thinking' ? '-4deg' : '0deg', mode === 'thinking' ? '5deg' : '0deg'] }) }] }}>{companion&&<CoachAvatar size={52} expression={mode === 'success' ? 'happy' : mode === 'strength' || mode === 'planning' ? 'focused' : 'calm'}/>}</Animated.View>
      <Animated.View style={{ position: 'absolute', right: mode === 'strength' ? 8 : 0, top: mode === 'strength' ? 40 : mode === 'food' ? 35 : 1, transform: [{ translateY: badgeY }, { rotate: motion.interpolate({ inputRange: [0, 1], outputRange: ['-5deg', '6deg'] }) }] }}>
        <Svg width={mode === 'strength' ? 48 : 30} height={30} viewBox={mode === 'strength' ? '0 0 48 30' : '0 0 30 30'}>
          {mode === 'strength' ? <><Path d="M7 15H41" stroke={colors.ink} strokeWidth="3" strokeLinecap="round"/><Rect x="3" y="6" width="6" height="18" rx="3" fill={colors.accent}/><Rect x="10" y="9" width="4" height="12" rx="2" fill={colors.accent}/><Rect x="39" y="6" width="6" height="18" rx="3" fill={colors.accent}/><Rect x="34" y="9" width="4" height="12" rx="2" fill={colors.accent}/></>
            : mode === 'food' ? <><Path d="M3 13H27Q26 27 15 27Q4 27 3 13Z" fill={colors.accent}/><Path d="M7 13C6 4 15 2 15 12C18 3 25 5 23 13" fill={colors.accentContainer} stroke={colors.accent} strokeWidth="1.5"/><Path d="M9 18Q15 23 21 18" stroke={colors.onAccent} strokeWidth="1.5" fill="none"/></>
            : mode === 'planning' ? <><Rect x="4" y="3" width="23" height="26" rx="5" fill={colors.accentContainer} stroke={colors.accent}/><Path d="M10 2V7M21 2V7M9 13H21M9 18H16M9 23H18" stroke={colors.accent} strokeWidth="2" strokeLinecap="round"/></>
            : mode === 'success' ? <><Circle cx="15" cy="15" r="13" fill={colors.accent}/><Path d="M8 15L13 20L22 10" stroke={colors.onAccent} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" fill="none"/></>
            : <><Path d="M15 2L18 10L26 13L18 16L15 24L12 16L4 13L12 10Z" fill={colors.accent}/><Circle cx="3" cy="25" r="2" fill={colors.accent}/><Circle cx="27" cy="4" r="1.5" fill={colors.accent}/></>}
        </Svg>
      </Animated.View>
    </View>
    <Text style={{ flex: 1, fontSize: 14 * scale, lineHeight: 22 * scale, color: colors.muted }}>{label}</Text>
  </View>;
}

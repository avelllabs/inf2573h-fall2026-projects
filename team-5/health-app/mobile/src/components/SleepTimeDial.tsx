import React, { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useI18n } from '../lib/i18n';
import { dialPoint, DIAL_START_ANGLE, DIAL_SWEEP_ANGLE, formatClockTime, LAST_DIAL_MINUTE, minuteToDialAngle, parseClockTime, pointToDialMinute, shiftClockTime, sunElevation, TIME_STEP } from '../lib/sleep-time';
import { useAppTheme, useThemeStyles, type AppColors } from '../theme';

type Props = {
  value: string;
  onChange: (value: string) => void;
  kind: 'bedtime' | 'wake';
  disabled?: boolean;
  onInteractionChange?: (active: boolean) => void;
};

const TRACK_SEGMENTS = 144;
const LABEL_MINUTES = [0, 6 * 60, 12 * 60, 18 * 60, LAST_DIAL_MINUTE];

const DialTrack = memo(function DialTrack({ size, minutes }: { size: number; minutes: number }) {
  const {colors}=useAppTheme(); const styles=useThemeStyles(createStylesStyles);
  const center = size / 2;
  const radius = center - 28;
  const pieces = useMemo(() => Array.from({ length: TRACK_SEGMENTS + 1 }, (_, index) => {
    const angle = DIAL_START_ANGLE + DIAL_SWEEP_ANGLE * index / TRACK_SEGMENTS;
    return { index, angle, ...dialPoint(angle, radius, center) };
  }), [radius, center]);
  // Overlap the rounded ends so the native shapes read as a continuous arc.
  const segmentLength = radius * DIAL_SWEEP_ANGLE * Math.PI / 180 / TRACK_SEGMENTS + 10;
  return <>
    {pieces.map(piece => <View key={piece.index} style={[
      styles.segment,
      { left: piece.x - segmentLength / 2, top: piece.y - 6, width: segmentLength, backgroundColor: piece.index / TRACK_SEGMENTS <= minutes / LAST_DIAL_MINUTE ? colors.accent : colors.line, transform: [{ rotate: `${piece.angle + 90}deg` }] },
    ]} />)}
    {LABEL_MINUTES.map(minute => {
      const point = dialPoint(minuteToDialAngle(minute), radius + 21, center);
      return <Text key={minute} maxFontSizeMultiplier={1.2} style={[styles.tickLabel, { left: point.x - 21, top: point.y - 7 }]}>{formatClockTime(minute)}</Text>;
    })}
    {Array.from({ length: 24 }, (_, index) => {
      const angle = minuteToDialAngle(index * 60);
      const point = dialPoint(angle, radius - 14, center);
      return <View key={`tick-${index}`} style={[styles.tick, { left: point.x - 0.5, top: point.y - 2.5, transform: [{ rotate: `${angle + 90}deg` }] }]} />;
    })}
  </>;
});

function SkyScene({ minutes, reducedMotion }: { minutes: number; reducedMotion: boolean }) {
 const styles = useThemeStyles(createStylesStyles);

  const [elevation] = useState(() => new Animated.Value(sunElevation(minutes)));
  useEffect(() => {
    if (reducedMotion) {
      elevation.stopAnimation();
      elevation.setValue(sunElevation(minutes));
      return;
    }
    const animation = Animated.timing(elevation, { toValue: sunElevation(minutes), duration: 180, useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [elevation, minutes, reducedMotion]);
  return <View style={styles.sky}>
    <Animated.View style={[styles.sun, { opacity: elevation.interpolate({ inputRange: [-1, -0.08, 0.12, 1], outputRange: [0, 0, 1, 1] }), transform: [{ translateY: elevation.interpolate({ inputRange: [-1, 1], outputRange: [42, 0] }) }] }]}>
      <View style={styles.sunCore} />
    </Animated.View>
    <Animated.View style={[styles.moon, { opacity: elevation.interpolate({ inputRange: [-1, -0.12, 0.08, 1], outputRange: [1, 1, 0, 0] }), transform: [{ translateY: elevation.interpolate({ inputRange: [-1, 1], outputRange: [0, 42] }) }] }]}>
      <View style={styles.moonCutout} />
    </Animated.View>
    <View style={styles.horizon} />
    <View style={styles.horizonGround} />
  </View>;
}

export function SleepTimeDial({ value, onChange, kind, disabled = false, onInteractionChange }: Props) {
 const styles = useThemeStyles(createStylesStyles);

  const { t } = useI18n();
  const suggested = kind === 'bedtime' ? '23:00' : '07:00';
  const parsed = parseClockTime(value);
  const minutes = parsed ?? parseClockTime(suggested)!;
  const displayTime = formatClockTime(minutes);
  const [size, setSize] = useState(260);
  const [dragging, setDragging] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(true);
  const latest = useRef({ disabled, minutes, value, onChange, onInteractionChange, size });
  useLayoutEffect(() => { latest.current = { disabled, minutes, value, onChange, onInteractionChange, size }; }, [disabled, minutes, value, onChange, onInteractionChange, size]);
  const gesture = useRef({ active: false, identifier: null as string | null, originX: 0, originY: 0, lastValue: '' });

  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(enabled => { if (active) setReducedMotion(enabled); }).catch(() => {});
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReducedMotion);
    return () => { active = false; subscription.remove(); };
  }, []);

  useEffect(() => () => {
    if (gesture.current.active) latest.current.onInteractionChange?.(false);
  }, []);

  useEffect(() => {
    if (disabled && gesture.current.active) {
      gesture.current.active = false;
      gesture.current.identifier = null;
      setDragging(false);
      latest.current.onInteractionChange?.(false);
    }
  }, [disabled]);

  const finish = useCallback(() => {
    if (!gesture.current.active) return;
    gesture.current.active = false;
    gesture.current.identifier = null;
    setDragging(false);
    latest.current.onInteractionChange?.(false);
  }, []);
  const selectPoint = useCallback((x: number, y: number) => {
    if (latest.current.disabled) return;
    const center = latest.current.size / 2;
    // Passing through the middle of the dial should not cause an arbitrary time jump.
    if (Math.hypot(x - center, y - center) < center * 0.3) return;
    const next = formatClockTime(pointToDialMinute(x, y, center));
    if (next !== gesture.current.lastValue) {
      gesture.current.lastValue = next;
      latest.current.onChange(next);
    }
  }, []);

  const shift = (delta: number) => { if (!disabled) onChange(shiftClockTime(value, delta, suggested)); };
  const center = size / 2;
  const handle = dialPoint(minuteToDialAngle(minutes), center - 28, center);

  return <View style={[styles.container, disabled && styles.disabled]} onLayout={event => setSize(Math.min(240, event.nativeEvent.layout.width))}>
    <View
      onStartShouldSetResponder={event => {
        if (disabled || event.nativeEvent.touches.length !== 1) return false;
        const distance = Math.hypot(event.nativeEvent.locationX - center, event.nativeEvent.locationY - center);
        return Math.abs(distance - (center - 28)) <= 25;
      }}
      onResponderGrant={event => {
        const { pageX, pageY, locationX, locationY, identifier } = event.nativeEvent;
        gesture.current = { active: true, identifier, originX: pageX - locationX, originY: pageY - locationY, lastValue: value };
        setDragging(true);
        onInteractionChange?.(true);
        selectPoint(locationX, locationY);
        // Match PanResponder's native-blocking grant behavior on Android.
        return true;
      }}
      onResponderMove={event => {
        if (!gesture.current.active) return;
        const touch = event.nativeEvent.touches.find(item => item.identifier === gesture.current.identifier);
        if (touch) selectPoint(touch.pageX - gesture.current.originX, touch.pageY - gesture.current.originY);
      }}
      onResponderRelease={finish}
      onResponderTerminate={finish}
      onResponderReject={finish}
      onResponderTerminationRequest={() => false}
      style={[styles.dial, { width: size, height: size }]}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={kind === 'bedtime' ? t('Usual bedtime', '通常睡觉时间') : t('Usual wake-up time', '通常起床时间')}
      accessibilityHint={t('Adjust by fifteen minutes, or use the earlier and later buttons.', '每次调整十五分钟，也可使用提前和推迟按钮。')}
      accessibilityState={{ disabled }}
      accessibilityValue={{ min: 0, max: LAST_DIAL_MINUTE, now: Math.min(minutes, LAST_DIAL_MINUTE), text: parsed === null ? t(`${displayTime}, suggested, not selected`, `${displayTime}，建议时间，尚未选择`) : displayTime }}
      aria-valuemin={0}
      aria-valuemax={LAST_DIAL_MINUTE}
      aria-valuenow={Math.min(minutes, LAST_DIAL_MINUTE)}
      aria-valuetext={parsed === null ? t(`${displayTime}, suggested, not selected`, `${displayTime}，建议时间，尚未选择`) : displayTime}
      accessibilityActions={[{ name: 'increment', label: t('Fifteen minutes later', '推迟十五分钟') }, { name: 'decrement', label: t('Fifteen minutes earlier', '提前十五分钟') }]}
      onAccessibilityAction={event => {
        if (event.nativeEvent.actionName === 'increment') shift(TIME_STEP);
        if (event.nativeEvent.actionName === 'decrement') shift(-TIME_STEP);
      }}
    >
      <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
        <DialTrack size={size} minutes={minutes} />
        <View style={[styles.center, { left: center - size * 0.3, top: center - 48, width: size * 0.6 }]}>
          <Text maxFontSizeMultiplier={1.15} style={[styles.time, { fontSize: size < 260 ? 34 : 42 }]}>{displayTime}</Text>
          <Text maxFontSizeMultiplier={1.2} style={styles.timeFormat}>{t('24-hour time', '24 小时制')}</Text>
          <SkyScene minutes={minutes} reducedMotion={reducedMotion} />
        </View>
        <View style={[styles.handle, dragging && styles.activeHandle, { left: handle.x - 15, top: handle.y - 15 }]}><View style={styles.handleDot} /></View>
      </View>
    </View>
    <View style={styles.adjustments}>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Fifteen minutes earlier', '提前十五分钟')} disabled={disabled} onPress={() => shift(-TIME_STEP)} style={({ pressed }) => [styles.adjustButton, pressed && styles.pressed]}><Text style={styles.adjustLabel}>−</Text></Pressable>
      <Text style={styles.dragHint}>{t('Drag · 15 min steps', '拖动圆点 · 每格 15 分钟')}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Fifteen minutes later', '推迟十五分钟')} disabled={disabled} onPress={() => shift(TIME_STEP)} style={({ pressed }) => [styles.adjustButton, pressed && styles.pressed]}><Text style={styles.adjustLabel}>+</Text></Pressable>
    </View>
    {parsed === null ? <Pressable accessibilityRole="button" disabled={disabled} onPress={() => onChange(suggested)} style={({ pressed }) => [styles.useSuggestion, pressed && styles.pressed]}>
      <Text style={styles.suggestionLabel}>{t(`Use ${suggested}`, `使用 ${suggested}`)}</Text>
      <Text style={styles.suggestionHint}>{t('Suggested · not selected', '建议时间 · 尚未选择')}</Text>
    </Pressable> : <Pressable accessibilityRole="button" disabled={disabled} onPress={() => onChange('')} style={styles.useSuggestion}><Text style={styles.suggestionLabel}>{t('Clear this answer', '清除此回答')}</Text><Text style={styles.suggestionHint}>{t('Your usual local time', '平常的当地时间')}</Text></Pressable>}
  </View>;
}

const createStylesStyles = (colors: AppColors) => StyleSheet.create({
  container: { width: '100%', alignItems: 'center', gap: 8 },
  disabled: { opacity: 0.5 },
  dial: { position: 'relative', alignSelf: 'center' },
  segment: { position: 'absolute', height: 12, borderRadius: 6 },
  tick: { position: 'absolute', width: 1, height: 5, backgroundColor: colors.line },
  tickLabel: { position: 'absolute', width: 42, color: colors.muted, fontSize: 10, lineHeight: 14, textAlign: 'center', fontVariant: ['tabular-nums'] },
  center: { position: 'absolute', alignItems: 'center', gap: 2 },
  time: { fontWeight: '600', color: colors.ink, letterSpacing: -1.2, fontVariant: ['tabular-nums'] },
  timeFormat: { color: colors.muted, fontSize: 10, lineHeight: 15 },
  sky: { height: 38, width: 76, overflow: 'hidden', marginTop: 5 },
  sun: { position: 'absolute', left: 24, top: 4, width: 28, height: 28, borderRadius: 14, backgroundColor: '#F5E1B6', alignItems: 'center', justifyContent: 'center' },
  sunCore: { width: 19, height: 19, borderRadius: 10, backgroundColor: '#D4A956' },
  moon: { position: 'absolute', left: 27, top: 5, width: 24, height: 24, borderRadius: 12, backgroundColor: '#839CB8', overflow: 'hidden' },
  moonCutout: { position: 'absolute', left: 8, top: -4, width: 24, height: 24, borderRadius: 12, backgroundColor: colors.card },
  horizon: { position: 'absolute', top: 32, left: 4, right: 4, height: 1, backgroundColor: colors.line },
  horizonGround: { position: 'absolute', top: 33, bottom: 0, left: 0, right: 0, backgroundColor: colors.card },
  handle: { position: 'absolute', width: 30, height: 30, borderRadius: 15, backgroundColor: colors.card, borderWidth: 4, borderColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  activeHandle: { borderColor: colors.accent, backgroundColor: colors.soft },
  handleDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.accent },
  adjustments: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', width: '100%', maxWidth: 292, gap: 8 },
  adjustButton: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center' },
  adjustLabel: { fontSize: 25, lineHeight: 30, color: colors.accent, fontWeight: '500' },
  dragHint: { flex: 1, textAlign: 'center', color: colors.muted, fontSize: 11, lineHeight: 16 },
  pressed: { opacity: 0.65 },
  useSuggestion: { minHeight: 48, paddingHorizontal: 16, paddingVertical: 5, alignItems: 'center', justifyContent: 'center', gap: 2 },
  suggestionLabel: { fontSize: 13, fontWeight: '600', color: colors.accent },
  suggestionHint: { fontSize: 10, color: colors.muted },
  selectedHint: { fontSize: 11, lineHeight: 17, color: colors.muted, textAlign: 'center', paddingVertical: 8 },
});

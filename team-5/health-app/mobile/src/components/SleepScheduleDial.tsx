import React, { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { useI18n } from '../lib/i18n';
import { advanceRingDrag, clockMinutes, clockRingAngle, clockSkyPosition, clockText, isNightMinute, minutesAtRingAngle, pointerRingAngle, PREVIEW_BEDTIME, PREVIEW_WAKE_TIME, ringPoint, schedulePreview, timeInBedMinutes, unwrapRingAngle, type SleepEndpoint } from '../lib/sleep-schedule';
import { useAppTheme, useThemeStyles, type AppColors } from '../theme';

type Props = {
  bedtime: string;
  wakeTime: string;
  onBedtimeChange: (value: string) => void;
  onWakeTimeChange: (value: string) => void;
  disabled?: boolean;
  onInteractionChange?: (active: boolean) => void;
};

const NIGHT = '#203654';
const DAY = '#E8A35B';
const SEGMENTS = 180;
const ENDPOINTS: SleepEndpoint[] = ['bedtime', 'wake'];

const ScheduleRing = memo(function ScheduleRing({ size, bed, wake, preview }: { size: number; bed: number; wake: number; preview: boolean }) {
  const {colors}=useAppTheme(); const styles=useThemeStyles(createStylesStyles);
  const center = size / 2;
  const radius = center - 32;
  const geometry = useMemo(() => Array.from({ length: SEGMENTS }, (_, index) => {
    const angle = index / SEGMENTS * 360;
    return { index, angle, minute: index / SEGMENTS * 1440, ...ringPoint(angle, radius, center) };
  }), [radius, center]);
  const length = radius * Math.PI * 2 / SEGMENTS + 12;
  const equal = bed === wake;
  return <>
    <View style={[StyleSheet.absoluteFill, { opacity: preview ? 0.6 : 1 }]}>
      {geometry.map(piece => <View key={piece.index} style={[styles.segment, {
        left: piece.x - length / 2, top: piece.y - 8, width: length,
        backgroundColor: equal ? colors.line : isNightMinute(piece.minute, bed, wake) ? NIGHT : DAY,
        transform: [{ rotate: `${piece.angle}deg` }],
      }]} />)}
    </View>
    {Array.from({ length: 24 }, (_, hour) => {
      const angle = hour / 24 * 360;
      const point = ringPoint(angle, radius - 16, center);
      return <View key={hour} style={[styles.tick, { left: point.x - 0.5, top: point.y - (hour % 6 === 0 ? 3 : 2), height: hour % 6 === 0 ? 6 : 4, transform: [{ rotate: `${angle}deg` }] }]} />;
    })}
    {[0, 6, 12, 18].map(hour => {
      const point = ringPoint(hour / 24 * 360, radius + 20, center);
      return <Text key={hour} maxFontSizeMultiplier={1.2} style={[styles.hour, { left: point.x - 12, top: point.y - 7 }]}>{String(hour).padStart(2, '0')}</Text>;
    })}
  </>;
});

function SunMoonScene({ minutes, dragging, reducedMotion }: { minutes: number; dragging: boolean; reducedMotion: boolean }) {
 const styles = useThemeStyles(createStylesStyles);

  const initial = clockSkyPosition(minutes);
  const [elevation] = useState(() => new Animated.Value(initial.elevation));
  const [horizontal] = useState(() => new Animated.Value(initial.horizontal));
  useEffect(() => {
    const next = clockSkyPosition(minutes);
    if (dragging || reducedMotion) {
      elevation.stopAnimation(); horizontal.stopAnimation();
      elevation.setValue(next.elevation); horizontal.setValue(next.horizontal);
      return;
    }
    const animation = Animated.parallel([
      Animated.timing(elevation, { toValue: next.elevation, duration: 180, useNativeDriver: true }),
      Animated.timing(horizontal, { toValue: next.horizontal, duration: 180, useNativeDriver: true }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [dragging, elevation, horizontal, minutes, reducedMotion]);
  return <View style={styles.sky}>
    <Animated.View style={[styles.skySun, {
      opacity: elevation.interpolate({ inputRange: [-1, -0.2, 0.1, 1], outputRange: [0, 0, 1, 1] }),
      transform: [
        { translateX: horizontal.interpolate({ inputRange: [-1, 1], outputRange: [-25, 25] }) },
        { translateY: elevation.interpolate({ inputRange: [-1, 1], outputRange: [40, 0] }) },
      ],
    }]}><View style={styles.skySunCore} /></Animated.View>
    <Animated.View style={[styles.skyMoon, {
      opacity: elevation.interpolate({ inputRange: [-1, -0.1, 0.2, 1], outputRange: [1, 1, 0, 0] }),
      transform: [
        { translateX: horizontal.interpolate({ inputRange: [-1, 1], outputRange: [25, -25] }) },
        { translateY: elevation.interpolate({ inputRange: [-1, 1], outputRange: [0, 40] }) },
      ],
    }]}><View style={styles.skyMoonCutout} /></Animated.View>
    <View style={styles.horizon} /><View style={styles.ground} />
  </View>;
}

function OrbitHandle({ endpoint, angle, size, active, label }: { endpoint: SleepEndpoint; angle: Animated.Value; size: number; active: boolean; label: string }) {
 const styles = useThemeStyles(createStylesStyles);

  const tone = endpoint === 'bedtime' ? NIGHT : '#B87635';
  return <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ rotate: angle.interpolate({ inputRange: [0, 360], outputRange: ['0deg', '360deg'] }) }] }]}>
    <Animated.View style={[styles.handle, {
      left: size / 2 - 21, top: 11, borderColor: tone, borderWidth: active ? 3 : 1.5,
      transform: [{ rotate: angle.interpolate({ inputRange: [0, 360], outputRange: ['0deg', '-360deg'] }) }],
    }]}>
      {endpoint === 'bedtime' ? <View style={styles.handleMoon}><View style={styles.handleMoonCutout} /></View> : <View style={styles.handleSun} />}
      <Text maxFontSizeMultiplier={1.1} style={[styles.handleLabel, { color: tone }]}>{label}</Text>
    </Animated.View>
  </Animated.View>;
}

export function SleepScheduleDial({ bedtime, wakeTime, onBedtimeChange, onWakeTimeChange, disabled = false, onInteractionChange }: Props) {
 const styles = useThemeStyles(createStylesStyles);

  const { t } = useI18n();
  const preview = schedulePreview(bedtime, wakeTime);
  const [size, setSize] = useState(248);
  const [active, setActive] = useState<SleepEndpoint>('bedtime');
  const [dragging, setDragging] = useState(false);
  const [live, setLive] = useState<{ endpoint: SleepEndpoint; minutes: number } | null>(null);
  const [reducedMotion, setReducedMotion] = useState(true);
  const [bedAngle] = useState(() => new Animated.Value(clockRingAngle(preview.bedtime)));
  const [wakeAngle] = useState(() => new Animated.Value(clockRingAngle(preview.wakeTime)));
  const angles = useRef({ bedtime: clockRingAngle(preview.bedtime), wake: clockRingAngle(preview.wakeTime) });
  const gesture = useRef({ active: false, endpoint: 'bedtime' as SleepEndpoint, identifier: null as string | null, originX: 0, originY: 0, pointerAngle: 0, pointerAnchored: true, handleAngle: 0, lastValue: '' });
  const latest = useRef({ disabled, size, active, bedtime, wakeTime, onBedtimeChange, onWakeTimeChange, onInteractionChange });
  useLayoutEffect(() => { latest.current = { disabled, size, active, bedtime, wakeTime, onBedtimeChange, onWakeTimeChange, onInteractionChange }; }, [disabled, size, active, bedtime, wakeTime, onBedtimeChange, onWakeTimeChange, onInteractionChange]);

  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (mounted) setReducedMotion(value); }).catch(() => {});
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReducedMotion);
    return () => { mounted = false; subscription.remove(); };
  }, []);

  useEffect(() => {
    const values = schedulePreview(bedtime, wakeTime);
    const animations: Animated.CompositeAnimation[] = [];
    for (const endpoint of ENDPOINTS) {
      if (gesture.current.active && gesture.current.endpoint === endpoint) continue;
      const next = unwrapRingAngle(angles.current[endpoint], clockRingAngle(endpoint === 'bedtime' ? values.bedtime : values.wakeTime));
      angles.current[endpoint] = next;
      const animated = endpoint === 'bedtime' ? bedAngle : wakeAngle;
      if (reducedMotion) { animated.stopAnimation(); animated.setValue(next); }
      else animations.push(Animated.timing(animated, { toValue: next, duration: 140, useNativeDriver: true }));
    }
    const animation = Animated.parallel(animations);
    animation.start();
    return () => animation.stop();
  }, [bedAngle, bedtime, dragging, reducedMotion, wakeAngle, wakeTime]);

  const finish = useCallback(() => {
    if (!gesture.current.active) return;
    gesture.current.active = false;
    gesture.current.identifier = null;
    setDragging(false);
    setLive(null);
    latest.current.onInteractionChange?.(false);
  }, []);

  useEffect(() => { if (disabled) finish(); }, [disabled, finish]);
  useEffect(() => () => {
    if (gesture.current.active) latest.current.onInteractionChange?.(false);
  }, []);

  const applyAngle = useCallback((angle: number) => {
    if (latest.current.disabled || !gesture.current.active) return;
    const endpoint = gesture.current.endpoint;
    angles.current[endpoint] = angle;
    gesture.current.handleAngle = angle;
    (endpoint === 'bedtime' ? bedAngle : wakeAngle).setValue(angle);
    const minutes = minutesAtRingAngle(angle);
    const value = clockText(minutes);
    if (value !== gesture.current.lastValue) {
      gesture.current.lastValue = value;
      setLive({ endpoint, minutes: clockMinutes(value)! });
      if (endpoint === 'bedtime') latest.current.onBedtimeChange(value);
      else latest.current.onWakeTimeChange(value);
    }
  }, [bedAngle, wakeAngle]);

  const bedMinute = live?.endpoint === 'bedtime' ? live.minutes : preview.bedtime;
  const wakeMinute = live?.endpoint === 'wake' ? live.minutes : preview.wakeTime;
  const bedIsSet = preview.bedtimeSet || live?.endpoint === 'bedtime';
  const wakeIsSet = preview.wakeTimeSet || live?.endpoint === 'wake';
  const activeMinute = active === 'bedtime' ? bedMinute : wakeMinute;
  const activeIsSet = active === 'bedtime' ? bedIsSet : wakeIsSet;
  const activeLabel = active === 'bedtime' ? t('Bedtime', '睡觉') : t('Wake-up', '起床');
  const duration = timeInBedMinutes(bedIsSet ? clockText(bedMinute) : '', wakeIsSet ? clockText(wakeMinute) : '');
  const durationLabel = duration === null ? '—' : t(`${Math.floor(duration / 60)}h ${String(duration % 60).padStart(2, '0')}m`, `${Math.floor(duration / 60)}时 ${String(duration % 60).padStart(2, '0')}分`);
  const intervalLabel = duration === null ? bedIsSet && wakeIsSet ? t('Choose different times', '请选择不同的时间') : t('Choose both times', '选好两个时间') : t(`Time in bed: ${durationLabel}`, `在床时间：${durationLabel}`);
  const valueText = `${activeLabel} ${clockText(activeMinute)}${activeIsSet ? '' : t(', preview, not set', '，预览，尚未设置')}. ${intervalLabel}`;
  const center = size / 2;
  const setEndpoint = (endpoint: SleepEndpoint, value: string) => {
    if (disabled) return;
    if (endpoint === 'bedtime') onBedtimeChange(value); else onWakeTimeChange(value);
  };
  const adjust = (amount: number) => setEndpoint(active, clockText(activeMinute + amount));

  return <View style={[styles.container, disabled && styles.disabled]} onLayout={event => { if (event.nativeEvent.layout.width > 0) setSize(Math.min(248, event.nativeEvent.layout.width)); }}>
    <View style={styles.endpoints}>
      {ENDPOINTS.map(endpoint => {
        const selected = active === endpoint;
        const isSet = endpoint === 'bedtime' ? bedIsSet : wakeIsSet;
        const minute = endpoint === 'bedtime' ? bedMinute : wakeMinute;
        const label = endpoint === 'bedtime' ? t('Bedtime', '睡觉') : t('Wake-up', '起床');
        return <Pressable key={endpoint} hitSlop={6} disabled={disabled} accessibilityRole="button" accessibilityState={{ selected, disabled }} aria-pressed={selected}
          accessibilityLabel={`${label} ${clockText(minute)}${isSet ? '' : t(', preview, not set', '，预览，尚未设置')}`}
          accessibilityHint={t('Select this handle to adjust its time.', '选中这个圆点来调整时间。')}
          onPress={() => setActive(endpoint)} style={[styles.endpoint, selected && styles.endpointSelected]}>
          <View style={styles.endpointHeading}><View style={[styles.legendDot, { backgroundColor: endpoint === 'bedtime' ? NIGHT : DAY }]} /><Text style={styles.endpointLabel}>{label}</Text></View>
          <Text maxFontSizeMultiplier={1.3} style={styles.endpointTime}>{clockText(minute)}</Text>
          <Text style={styles.endpointHint}>{isSet ? t('Local time', '当地时间') : t('Preview · not set', '预览 · 尚未设置')}</Text>
        </Pressable>;
      })}
    </View>
    <View style={[styles.dial, { width: size, height: size }]}
      onStartShouldSetResponder={event => {
        if (disabled || event.nativeEvent.touches.length !== 1) return false;
        return Math.abs(Math.hypot(event.nativeEvent.locationX - center, event.nativeEvent.locationY - center) - (center - 32)) <= 26;
      }}
      onResponderGrant={event => {
        const { pageX, pageY, locationX, locationY, identifier } = event.nativeEvent;
        const pointer = pointerRingAngle(locationX, locationY, center);
        const bedPoint = ringPoint(angles.current.bedtime, center - 32, center);
        const wakePoint = ringPoint(angles.current.wake, center - 32, center);
        const bedDistance = Math.hypot(locationX - bedPoint.x, locationY - bedPoint.y);
        const wakeDistance = Math.hypot(locationX - wakePoint.x, locationY - wakePoint.y);
        const bothClose = bedDistance <= 28 && wakeDistance <= 28;
        const endpoint: SleepEndpoint = bothClose ? active : bedDistance <= 28 ? 'bedtime' : wakeDistance <= 28 ? 'wake' : active;
        const nearHandle = (endpoint === 'bedtime' ? bedDistance : wakeDistance) <= 28;
        const angle = nearHandle ? angles.current[endpoint] : unwrapRingAngle(angles.current[endpoint], pointer);
        (endpoint === 'bedtime' ? bedAngle : wakeAngle).stopAnimation();
        gesture.current = { active: true, endpoint, identifier, originX: pageX - locationX, originY: pageY - locationY, pointerAngle: pointer, pointerAnchored: true, handleAngle: angle, lastValue: endpoint === 'bedtime' ? bedtime : wakeTime };
        setActive(endpoint);
        setDragging(true);
        onInteractionChange?.(true);
        applyAngle(angle);
        return true;
      }}
      onResponderMove={event => {
        const current = gesture.current;
        if (!current.active) return;
        const touch = event.nativeEvent.touches.find(item => item.identifier === current.identifier);
        if (!touch) return;
        const x = touch.pageX - current.originX;
        const y = touch.pageY - current.originY;
        // A path through the clock's center has no meaningful angle.
        if (Math.hypot(x - center, y - center) < center * 0.35) { current.pointerAnchored = false; return; }
        const pointer = pointerRingAngle(x, y, center);
        if (!current.pointerAnchored) { current.pointerAngle = pointer; current.pointerAnchored = true; return; }
        const angle = advanceRingDrag(current.handleAngle, current.pointerAngle, pointer);
        current.pointerAngle = pointer;
        applyAngle(angle);
      }}
      onResponderEnd={event => {
        if (gesture.current.active && !event.nativeEvent.touches.some(item => item.identifier === gesture.current.identifier)) finish();
      }}
      onResponderRelease={finish} onResponderTerminate={finish} onResponderReject={finish} onResponderTerminationRequest={() => false}
      accessible accessibilityRole="adjustable" accessibilityLabel={activeLabel}
      accessibilityHint={t('Drag around the full clock, or adjust by one minute with the buttons.', '沿完整圆环拖动，也可用按钮每次调整一分钟。')}
      accessibilityState={{ disabled }} accessibilityValue={{ min: 0, max: 1439, now: Math.round(activeMinute) % 1440, text: valueText }}
      aria-valuemin={0} aria-valuemax={1439} aria-valuenow={Math.round(activeMinute) % 1440} aria-valuetext={valueText}
      accessibilityActions={[{ name: 'increment', label: t('One minute later', '推迟一分钟') }, { name: 'decrement', label: t('One minute earlier', '提前一分钟') }]}
      onAccessibilityAction={event => { if (event.nativeEvent.actionName === 'increment') adjust(1); if (event.nativeEvent.actionName === 'decrement') adjust(-1); }}>
      <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
        <ScheduleRing size={size} bed={bedMinute} wake={wakeMinute} preview={!bedIsSet || !wakeIsSet} />
        <View style={[styles.center, { width: size * 0.58, left: size * 0.21, top: center - 44 }]}>
          <Text maxFontSizeMultiplier={1.1} style={[styles.duration, { fontSize: size < 240 ? 24 : 28 }]}>{durationLabel}</Text>
          <Text style={styles.centerHint}>{duration === null ? bedIsSet && wakeIsSet ? t('Choose different times', '请选择不同的时间') : t('Choose both times', '选好两个时间') : t('Time in bed', '在床时间')}</Text>
          <SunMoonScene minutes={activeMinute} dragging={dragging} reducedMotion={reducedMotion} />
          <Text style={styles.clockHint}>{t('24-hour clock', '24 小时制')}</Text>
        </View>
        {ENDPOINTS.filter(endpoint => endpoint !== active).concat(active).map(endpoint => <OrbitHandle key={endpoint} endpoint={endpoint} angle={endpoint === 'bedtime' ? bedAngle : wakeAngle} size={size} active={active === endpoint} label={endpoint === 'bedtime' ? t('BED', '睡觉') : t('WAKE', '起床')} />)}
      </View>
    </View>
    <View style={styles.controls}>
      <Pressable disabled={disabled} accessibilityRole="button" accessibilityLabel={t(`${activeLabel}, one minute earlier`, `${activeLabel}提前一分钟`)} onPress={() => adjust(-1)} style={({ pressed }) => [styles.adjustButton, pressed && styles.pressed]}><Text style={styles.adjustText}>−1</Text></Pressable>
      <Pressable disabled={disabled} accessibilityRole="button" onPress={() => setEndpoint(active, activeIsSet ? '' : active === 'bedtime' ? PREVIEW_BEDTIME : PREVIEW_WAKE_TIME)} style={({ pressed }) => [styles.confirm, pressed && styles.pressed]}>
        <Text style={styles.confirmText}>{activeIsSet ? t(`Clear ${activeLabel.toLowerCase()}`, `清除${activeLabel}时间`) : t(`Use ${clockText(activeMinute)}`, `使用 ${clockText(activeMinute)}`)}</Text>
        <Text style={styles.controlHint}>{t(`${activeLabel} · 1 min`, `${activeLabel} · 1 分钟`)}</Text>
      </Pressable>
      <Pressable disabled={disabled} accessibilityRole="button" accessibilityLabel={t(`${activeLabel}, one minute later`, `${activeLabel}推迟一分钟`)} onPress={() => adjust(1)} style={({ pressed }) => [styles.adjustButton, pressed && styles.pressed]}><Text style={styles.adjustText}>+1</Text></Pressable>
    </View>
    <View style={styles.legend}>
      <View style={styles.legendItem}><View style={[styles.legendDot, { backgroundColor: DAY }]} /><Text style={styles.legendText}>{t('Day / awake', '白天 / 清醒')}</Text></View>
      <View style={styles.legendItem}><View style={[styles.legendDot, { backgroundColor: NIGHT }]} /><Text style={styles.legendText}>{t('Night / in bed', '夜晚 / 在床')}</Text></View>
    </View>
  </View>;
}

const createStylesStyles = (colors: AppColors, target: number) => StyleSheet.create({
  container: { width: '100%', alignItems: 'center', gap: 5 },
  disabled: { opacity: 0.5 },
  endpoints: { flexDirection: 'row', width: '100%', gap: 10 },
  endpoint: { flex: 1, minHeight: 78, borderRadius: 17, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.paper, paddingVertical: 8, paddingHorizontal: 10, gap: 2, alignItems: 'center' },
  endpointSelected: { backgroundColor: colors.surfaceContainer, borderColor: colors.accent },
  endpointHeading: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  endpointLabel: { fontSize: 11, fontWeight: '600', color: colors.ink },
  endpointTime: { fontSize: 25, lineHeight: 29, fontWeight: '600', color: colors.ink, fontVariant: ['tabular-nums'] },
  endpointHint: { fontSize: 9, lineHeight: 13, color: colors.muted },
  dial: { position: 'relative', alignSelf: 'center' },
  segment: { position: 'absolute', height: 16, borderRadius: 8 },
  tick: { position: 'absolute', width: 1, backgroundColor: colors.line },
  hour: { position: 'absolute', width: 24, textAlign: 'center', fontSize: 10, lineHeight: 14, color: colors.muted, fontVariant: ['tabular-nums'] },
  center: { position: 'absolute', alignItems: 'center', gap: 1 },
  duration: { color: colors.ink, fontWeight: '600', letterSpacing: -0.9, fontVariant: ['tabular-nums'] },
  centerHint: { fontSize: 10, lineHeight: 15, color: colors.muted, textAlign: 'center' },
  clockHint: { fontSize: 9, lineHeight: 13, color: colors.muted },
  sky: { width: 94, height: 34, overflow: 'hidden', marginTop: 2 },
  skySun: { position: 'absolute', left: 35, top: 2, width: 24, height: 24, borderRadius: 12, backgroundColor: '#F8E6C9', alignItems: 'center', justifyContent: 'center' },
  skySunCore: { width: 16, height: 16, borderRadius: 8, backgroundColor: DAY },
  skyMoon: { position: 'absolute', left: 36, top: 2, width: 22, height: 22, borderRadius: 11, backgroundColor: NIGHT, overflow: 'hidden' },
  skyMoonCutout: { position: 'absolute', left: 7, top: -4, width: 22, height: 22, borderRadius: 11, backgroundColor: colors.card },
  horizon: { position: 'absolute', left: 6, right: 6, top: 29, height: 1, backgroundColor: colors.line },
  ground: { position: 'absolute', left: 0, right: 0, top: 30, bottom: 0, backgroundColor: colors.card },
  handle: { position: 'absolute', width: 42, height: 42, borderRadius: 21, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center', gap: 2 },
  handleMoon: { width: 13, height: 13, borderRadius: 7, backgroundColor: NIGHT, overflow: 'hidden' },
  handleMoonCutout: { position: 'absolute', width: 13, height: 13, borderRadius: 7, backgroundColor: colors.card, left: 4, top: -3 },
  handleSun: { width: 13, height: 13, borderRadius: 7, backgroundColor: DAY, borderWidth: 2, borderColor: '#F6DFC0' },
  handleLabel: { fontSize: 7.5, lineHeight: 9, fontWeight: '700', letterSpacing: 0.3 },
  controls: { width: '100%', maxWidth: 280, flexDirection: 'row', alignItems: 'center', gap: 10 },
  adjustButton: { width: target, height: target, borderRadius: 22, backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center' },
  adjustText: { fontSize: 17, fontWeight: '600', color: colors.accent },
  confirm: { flex: 1, minHeight: target, alignItems: 'center', justifyContent: 'center', gap: 2 },
  confirmText: { fontSize: 12, fontWeight: '600', color: colors.accent },
  controlHint: { fontSize: 9, color: colors.muted },
  pressed: { opacity: 0.65 },
  legend: { flexDirection: 'row', justifyContent: 'center', gap: 16, flexWrap: 'wrap' },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendDot: { width: 6, height: 6, borderRadius: 3 },
  legendText: { fontSize: 9, lineHeight: 14, color: colors.muted },
});

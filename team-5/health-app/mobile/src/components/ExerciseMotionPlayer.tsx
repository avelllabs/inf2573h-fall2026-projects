import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AccessibilityInfo, AppState, Platform, StyleSheet, Text, View } from 'react-native';
import { MotionPressable as Pressable } from './MotionPressable';
import { useIsFocused } from 'expo-router';
import Svg, { Path } from 'react-native-svg';
import type { Exercise } from '../../../shared/exercises';
import { getExerciseMotion } from '../lib/exerciseMotion';
import { motionPlayback } from '../lib/motion-playback';
import { ExerciseMotionFigure } from './ExerciseMotionFigure';
import { ExerciseThumbnail, hasExerciseThumbnail } from './ExerciseThumbnail';
import { useAppTheme, useThemeStyles, type AppColors } from '../theme';

/** Original illustrations are a visual companion to the catalog's written cues. */
export function ExerciseMotionPlayer({ exercise, zh, autoLoop = false, visible = true }: { exercise: Exercise; zh: boolean; autoLoop?: boolean; visible?: boolean }) {
 const { styles, colors } = useAppTheme();
 const ui = useThemeStyles(createUiStyles);

  const motion = getExerciseMotion(exercise.id);
  const [view, setView] = useState<'studio'|'motion'>(() => !autoLoop && hasExerciseThumbnail(exercise.id) ? 'studio' : 'motion');
  const [progress, setProgress] = useState(0);
  const [speed, setSpeed] = useState<0.5 | 1>(1);
  const position = useRef(0);
  const [requestedPlay, setRequestedPlay] = useState(true);
  const [manualPlay, setManualPlay] = useState(false);
  const [reduceMotion, setReduceMotion] = useState<boolean | null>(null);
  const [active, setActive] = useState(AppState.currentState === 'active');
  const focused = useIsFocused();
  const [owner] = useState(() => Symbol('movement player'));
  const autoplayHandled = useRef(false);
  const ownsPlayback = useSyncExternalStore(motionPlayback.subscribe, () => motionPlayback.isActive(owner), () => false);
  const running = Boolean(view === 'motion' && visible && motion && ownsPlayback && (autoLoop || requestedPlay) && active && focused && reduceMotion !== null && (!reduceMotion || (!autoLoop && manualPlay)));

  useEffect(() => {
    if (view !== 'motion' || reduceMotion === null || autoplayHandled.current) return;
    autoplayHandled.current = true;
    if (!reduceMotion) motionPlayback.claim(owner);
  }, [owner, reduceMotion, view]);
  useEffect(() => () => motionPlayback.release(owner), [owner]);
  useEffect(() => { if (autoLoop && visible && focused && active && reduceMotion === false) motionPlayback.claim(owner); }, [autoLoop, visible, focused, active, reduceMotion, owner]);

  useEffect(() => {
    let mounted = true;
    // Wait for the preference before autoplay, including the browser preview.
    const update = (value: boolean) => {
      if (!mounted) return;
      setReduceMotion(value);
      if (value) setManualPlay(false);
    };
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.matchMedia) {
      const media = window.matchMedia('(prefers-reduced-motion: reduce)');
      update(media.matches);
      const changed = () => update(media.matches);
      media.addEventListener('change', changed);
      return () => { mounted = false; media.removeEventListener('change', changed); };
    }
    void AccessibilityInfo.isReduceMotionEnabled().then(update).catch(() => update(true));
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', update);
    return () => { mounted = false; listener.remove(); };
  }, []);

  useEffect(() => {
    const listener = AppState.addEventListener('change', state => setActive(state === 'active'));
    const blur = Platform.OS === 'android' ? AppState.addEventListener('blur', () => setActive(false)) : null;
    const focus = Platform.OS === 'android' ? AppState.addEventListener('focus', () => setActive(AppState.currentState === 'active')) : null;
    return () => { listener.remove(); blur?.remove(); focus?.remove(); };
  }, []);

  useEffect(() => {
    if (!running || !motion) return;
    let request = 0;
    let previous: number | null = null;
    let rendered = 0;
    const frame = (now: number) => {
      if (previous !== null) position.current = (position.current + Math.min(now - previous, 100) * speed / motion.durationMs) % 1;
      previous = now;
      // One visible guide owns playback. Bound SVG rerenders while the session clock continues.
      if (now - rendered >= 1000 / 30 - 1) { rendered = now; setProgress(position.current); }
      request = requestAnimationFrame(frame);
    };
    request = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(request);
  }, [running, motion, speed]);

  if (!motion) return <Text style={styles.footnote}>{zh ? '此动作暂未提供图示，请查看动作要点。' : 'An illustration is not available for this movement. See the written guide.'}</Text>;
  const labels = zh ? motion.phaseLabelsZh : motion.phaseLabelsEn;
  const phase = progress < 0.25 || progress >= 0.75 ? 0 : 1;
  function still(value: number) { setRequestedPlay(false); position.current = value; setProgress(value); }
  return <View style={ui.player}>
    {!autoLoop && hasExerciseThumbnail(exercise.id) && <View style={{flexDirection:'row',gap:8}}>{(['studio','motion'] as const).map(mode=><Pressable key={mode} accessibilityRole="tab" accessibilityState={{selected:view===mode}} onPress={()=>setView(mode)} style={[ui.speed,{flex:1,backgroundColor:view===mode?colors.accentContainer:colors.soft,borderColor:'transparent'}]}><Text style={[ui.speedText,{color:view===mode?colors.onAccentContainer:colors.muted}]}>{mode==='studio'?'Studio view':'Motion guide'}</Text></Pressable>)}</View>}
    {view === 'studio' ? <View style={{alignItems:'center',gap:12}}><ExerciseThumbnail exerciseId={exercise.id} width={296} height={296}/><Text style={styles.footnote}>Illustrative key pose · see Guide for technique.</Text></View> : <><View style={ui.stage}>
      <View style={ui.stageHeading}><Text style={ui.stageTitle}>{motion.kind === 'hold' ? (zh ? '保持 · 呼吸' : 'Hold · breathe') : (zh ? '动作演示' : 'Movement demo')}</Text><Text style={ui.kind}>{autoLoop ? (reduceMotion ? (zh ? '静态姿势' : 'Still positions') : '') : running ? (zh ? '播放中' : 'Playing') : (zh ? '已暂停' : 'Paused')}</Text></View>
      <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none"><ExerciseMotionFigure exerciseId={exercise.id} progress={progress} height={235} /></View>
      <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={ui.timeline}><View style={[ui.elapsed, { width: `${progress * 100}%` }]}/><View style={[ui.timelineDot, { left: `${progress * 100}%` }]}/>{[0.25,0.5,0.75].map(point=><View key={point} style={[ui.tick,{left:`${point*100}%`}]}/>)}</View>
      <View style={ui.transport}>
        <Text style={ui.phase}>{labels[phase]}</Text>
        {(!autoLoop || !reduceMotion) && <Pressable accessibilityRole="button" accessibilityLabel={zh ? `演示速度 ${speed} 倍，点按切换` : `Animation speed ${speed} times, tap to change`} accessibilityState={{ selected: speed === 0.5 }} onPress={() => setSpeed(value => value === 1 ? 0.5 : 1)} style={[ui.speed, speed === 0.5 && ui.slow]}><Text style={ui.speedText}>{speed}×</Text></Pressable>}
        {!autoLoop && <Pressable accessibilityRole="button" accessibilityLabel={running ? (zh ? '暂停动作演示' : 'Pause movement animation') : (zh ? '播放动作演示' : 'Play movement animation')} onPress={() => { if (running) setRequestedPlay(false); else { motionPlayback.claim(owner); setManualPlay(true); setRequestedPlay(true); } }} style={ui.play}><View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={colors.onAccent} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" focusable={false}><Path d={running ? 'M8 5v14M16 5v14' : 'm8 4 12 8-12 8Z'}/></Svg></View><Text style={ui.playText}>{running ? (zh ? '暂停' : 'Pause') : (zh ? '播放' : 'Play')}</Text></Pressable>}
      </View>
    </View>
    {(!autoLoop || reduceMotion) && motion.kind !== 'hold' && <View style={ui.frames}>{labels.map((label, index) => <Pressable key={index} accessibilityRole="button" accessibilityLabel={zh ? `查看静态姿势：${label}` : `Show still position: ${label}`} accessibilityState={{ selected: !running && progress === index * 0.5 }} onPress={() => still(index * 0.5)} style={[ui.frame, !running && progress === index * 0.5 && ui.selected]}><Text style={ui.frameText}>{label}</Text></Pressable>)}</View>}
    <Text style={styles.footnote}>{zh ? '简化图示 · 姿势提示见「要点」。' : 'Simplified demo · form cues in Guide.'}</Text>
    {reduceMotion && !manualPlay && !autoLoop && <Text style={styles.footnote}>{zh ? '已按系统设置减少动态效果，可查看静态姿势或主动播放。' : 'Reduced motion is on. Explore still positions or choose Play.'}</Text>}
    </>}
  </View>;
}

const createUiStyles = (colors: AppColors, target: number) => StyleSheet.create({
  player: { gap: 12 },
  stage: { borderRadius: 24, overflow: 'hidden', backgroundColor: colors.card, padding: 16, gap: 12 },
  stageHeading: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 6 },
  stageTitle: { color: colors.ink, fontSize: 14, fontWeight: '500' },
  kind: { color: colors.muted, fontSize: 12 },
  timeline: { height: 3, marginHorizontal: 4, marginTop: 1, marginBottom: 8, backgroundColor: colors.line, borderRadius: 3 },
  elapsed: { position: 'absolute', left: 0, top: 0, height: 3, borderRadius: 3, backgroundColor: colors.accent },
  timelineDot: { position: 'absolute', top: -2, width: 7, height: 7, marginLeft: -3.5, borderRadius: 4, backgroundColor: colors.accent, borderWidth: 1.5, borderColor: colors.surfaceContainer },
  tick: { position: 'absolute', top: 0, width: 1, height: 3, backgroundColor: colors.surfaceContainer },
  transport: { flexDirection: 'row', alignItems: 'center', gap: 8, justifyContent: 'space-between', flexWrap: 'wrap' },
  phase: { flex: 1, color: colors.ink, fontSize: 14, fontWeight: '500', lineHeight: 20 },
  speed: { minHeight: target, minWidth: target, borderRadius: 12, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.line },
  slow: { backgroundColor: colors.card, borderColor: colors.ink },
  speedText: { fontSize: 13, fontWeight: '600', color: colors.ink },
  play: { minHeight: target, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 12, backgroundColor: colors.accent, justifyContent: 'center', flexDirection: 'row', alignItems: 'center', gap: 8 },
  playText: { fontSize: 13, fontWeight: '500', color: colors.onAccent },
  frames: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  frame: { flex: 1, minWidth: 100, minHeight: target, padding: 12, borderBottomWidth: 2, borderBottomColor: colors.line, justifyContent: 'center', alignItems: 'center' },
  selected: { borderBottomColor: colors.accent },
  frameText: { color: colors.ink, fontSize: 13, lineHeight: 19, textAlign: 'center' },
});

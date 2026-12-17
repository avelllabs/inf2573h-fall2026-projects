import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Modal, PanResponder, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { typography, useAppTheme } from '../theme';
import { useAppleDesign } from '../lib/apple-design';
import type { EarnedMilestone } from '../lib/workout-milestones';
import { milestoneSeries, milestoneUnit, milestoneValue } from '../lib/workout-milestones';
import type { MilestoneLoadState } from '../lib/use-workout-milestones';
import { MotionPressable } from './MotionPressable';
import { Button } from './ui';
import { BadgeArt, TreasureChest } from './MilestoneArt';

export function NextMilestoneCard({ progress, loading, error, retry, onOpen }: MilestoneLoadState & { onOpen?: () => void }) {
  const { colors, styles } = useAppTheme();
  const { reducedMotion } = useAppleDesign();
  const [collection, setCollection] = useState(false);
  const open = () => onOpen ? onOpen() : setCollection(true);
  const next = progress?.next ?? progress?.badges.filter(badge => badge.metric === 'squats').at(-1);
  const goal = next?.goal ?? 30, total = progress?.squatReps ?? 0;
  const ratio = Math.min(1, total / goal), circumference = 2 * Math.PI * 37;
  return <>
    <View style={[styles.card, { gap: 14, padding: 18 }]}>
      <Text accessibilityRole="header" style={[styles.title, { fontFamily: typography.display, fontWeight: '700', fontSize: 24, lineHeight: 29 }]}>Next small win</Text>
      {!progress ? <View style={{ gap: 8 }}><Text accessibilityLiveRegion="polite" style={styles.footnote}>{loading ? 'Loading saved progress…' : error ? 'Progress could not be loaded.' : 'Save a workout to start your collection.'}</Text>{error && <Button title="Retry progress" secondary onPress={retry}/>}</View> : <>
        <MotionPressable accessibilityRole="button" accessibilityLabel={`${total} saved squat repetitions. ${progress.next ? `${Math.max(0, goal - total)} to your next badge.` : 'All squat milestones earned.'} View milestone path`} onPress={open} style={ui.nextRow}>
          <View style={ui.ring}><Svg width={86} height={86} viewBox="0 0 86 86" aria-hidden={true} focusable={false}><Circle cx={43} cy={43} r={37} fill="none" stroke={colors.line} strokeWidth={7}/><Circle cx={43} cy={43} r={37} fill="none" stroke="#E9BC7F" strokeWidth={7} strokeDasharray={`${circumference} ${circumference}`} strokeDashoffset={circumference * (1 - ratio)} strokeLinecap="round" transform="rotate(-90 43 43)"/></Svg><Text style={[styles.label, ui.ringText]}>{progress.next ? `${total} / ${goal}` : total}</Text></View>
          <View style={{ flex: 1, gap: 5 }}><Text style={styles.label}>Squat reps</Text><Text style={styles.footnote}>{progress.next ? `${Math.max(0, goal - total)} to your next badge` : 'All squat milestones earned'}</Text></View>
          {next && <BadgeArt badge={next} size={44}/>}
        </MotionPressable>
        {error && <MotionPressable accessibilityRole="button" onPress={retry} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={[styles.footnote, { color: colors.error }]}>Could not refresh. Tap to retry.</Text></MotionPressable>}
      </>}
    </View>
    <Modal visible={collection} transparent animationType={reducedMotion ? 'none' : 'fade'} onRequestClose={() => setCollection(false)}>
      <View style={[ui.backdrop, { backgroundColor: colors.scrim }]}>
        <View accessibilityViewIsModal style={[ui.journeyModal, { backgroundColor: colors.card }]}>
          <MilestoneJourney progress={progress} loading={loading} error={error} retry={retry} onClose={() => setCollection(false)}/>
        </View>
      </View>
    </Modal>
  </>;
}

/** Read-only journey through the same saved-workout milestones as the collection. */
export function MilestoneJourney({ progress, loading, error, retry, onClose }: MilestoneLoadState & { onClose: () => void }) {
  const { colors, styles } = useAppTheme();
  const [selected, setSelected] = useState<string | null>(null);
  const [collection, setCollection] = useState(false);
  const [series, setSeries] = useState<keyof typeof milestoneSeries>('squats');
  // Re-resolve the selection after every receipt/history update, including revocation.
  const badge = selected ? progress?.badges.find(item => item.id === selected) : null;
  const path = progress?.badges.filter(item => item.metric === series) ?? [];
  const current = path.find(item => !item.earnedAt)?.id;
  const earned = progress?.badges.filter(item => !!item.earnedAt).length ?? 0;
  return <View style={{ flex: 1 }}>
    {!badge && <View style={[styles.row, { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 8, gap: 12 }]}>
      <Text accessibilityRole="header" style={[styles.title, { fontFamily: typography.display, fontWeight: '700', fontSize: 28, lineHeight: 34, flex: 1 }]}>{collection ? 'Your collection' : 'Your small wins'}</Text>
      <MotionPressable accessibilityRole="button" accessibilityLabel="Close milestone path" onPress={onClose} style={ui.close}><Svg width={22} height={22} viewBox="0 0 24 24" aria-hidden={true} focusable={false}><Path d="m6 6 12 12M6 18 18 6" stroke={colors.ink} strokeWidth={1.6} strokeLinecap="round"/></Svg></MotionPressable>
    </View>}
    {badge ? <View style={{ flex: 1, padding: 20 }}><BadgeInspector key={badge.id} badge={badge} inline progressValue={milestoneValue(badge, progress)} onClose={() => setSelected(null)}/></View> : collection ? <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 20, paddingTop: 8, gap: 16 }}><Button secondary title="Back to path" onPress={() => setCollection(false)}/><BadgeCollection progress={progress} loading={loading} error={error} retry={retry} inlineInspector/></ScrollView> : <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }}>
      {!progress ? <View style={{ padding: 8, gap: 12 }}><Text accessibilityLiveRegion="polite" style={styles.body}>{loading ? 'Loading your saved progress…' : error ? 'Your progress could not be loaded.' : 'Save a workout to start your path.'}</Text>{error && <Button secondary title="Retry progress" onPress={retry}/>}</View> : <>
        <View style={{ gap: 12, paddingHorizontal: 4, paddingTop: 2 }}>
          <Text style={styles.footnote}>One small win at a time. At your own pace.</Text>
          <View style={[styles.row, { flexWrap: 'wrap', gap: 8 }]}><View style={[ui.journeySummary, { backgroundColor: colors.surfaceContainer }]}><Text style={styles.label}>{earned} / {progress.badges.length} earned</Text></View><MotionPressable accessibilityRole="button" onPress={() => setCollection(true)} style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 }}><Text style={[styles.label, { color: colors.accent }]}>View collection</Text></MotionPressable></View>
          <Text accessibilityLiveRegion="polite" style={styles.footnote}>{progress.squatReps} saved squat reps · {progress.sessions} {progress.sessions === 1 ? 'session' : 'sessions'}</Text>
          <SeriesPicker value={series} onChange={setSeries}/>
        </View>
        <View style={{ paddingVertical: 8 }}>
          <Svg pointerEvents="none" width="100%" height={path.length * 164} viewBox={`0 0 320 ${path.length * 164}`} preserveAspectRatio="none" style={{ position: 'absolute', top: 8 }} aria-hidden={true} focusable={false}>
            {path.slice(0, -1).map((item, index) => {
              const left = index % 2 === 0, x = left ? 80 : 240, nextX = left ? 240 : 80, y = index * 164 + 80;
              return <Path key={item.id} d={`M${x} ${y}C${x} ${y + 125},${nextX} ${y + 40},${nextX} ${y + 164}`} fill="none" stroke={item.earnedAt ? colors.accentContainer : colors.line} strokeWidth={6} strokeLinecap="round" strokeDasharray="2 12"/>;
            })}
          </Svg>
          {path.map((item, index) => {
            const value = milestoneValue(item, progress);
            const remaining = Math.max(0, item.goal - value), isCurrent = item.id === current;
            const criteria = `${item.goal} ${milestoneUnit[item.metric]}`;
            const state = item.earnedAt ? 'Earned' : isCurrent ? 'Next small win' : 'Locked';
            return <View key={item.id} style={[ui.pathStep, { flexDirection: index % 2 === 0 ? 'row' : 'row-reverse' }]}>
              <View style={ui.pathHalf}><MotionPressable accessibilityRole="button" accessibilityLabel={`${item.name}. ${state}. ${criteria}. ${item.earnedAt ? 'Open your badge' : `${remaining} ${milestoneUnit[item.metric]} remaining. View unlock criteria`}`} onPress={() => setSelected(item.id)} style={[ui.chestNode, { backgroundColor: isCurrent ? colors.accentContainer : colors.surfaceContainer, borderColor: item.earnedAt ? colors.accentContainer : colors.line, borderWidth: isCurrent ? 0 : 1, shadowColor: colors.shadow }]}>
                <TreasureChest earned={!!item.earnedAt} current={isCurrent}/>
              </MotionPressable></View>
              <View style={[ui.pathHalf, { paddingHorizontal: 5, gap: 5 }]}><Text style={[styles.footnote, { color: item.earnedAt ? colors.success : colors.muted }]}>{state}</Text><Text style={[styles.title, { fontFamily: typography.display, fontWeight: '700', fontSize: 21, lineHeight: 25, textAlign: 'center' }]}>{item.name}</Text><Text style={[styles.footnote, { textAlign: 'center' }]}>{criteria}</Text>{isCurrent && <Text style={[styles.label, { fontSize: 13 }]}>{Math.min(value, item.goal)} / {item.goal}</Text>}</View>
            </View>;
          })}
        </View>
        <Text style={[styles.footnote, { textAlign: 'center', paddingHorizontal: 10 }]}>Tap a chest to explore its badge.{`\n`}Earned from saved, completed working sets. Warm-ups and unsaved workouts do not count.</Text>
        {error && <View style={{ paddingTop: 16 }}><Text accessibilityLiveRegion="polite" style={[styles.footnote, { color: colors.error }]}>Could not refresh your saved progress.</Text><Button secondary title="Retry progress" onPress={retry}/></View>}
      </>}
    </ScrollView>}
  </View>;
}

export function BadgeCollection({ progress, loading, error, retry, compact = false, inlineInspector = false }: MilestoneLoadState & { compact?: boolean; inlineInspector?: boolean }) {
  const { colors, styles } = useAppTheme();
  const [selected, setSelected] = useState<EarnedMilestone | null>(null);
  const [earnedOnly, setEarnedOnly] = useState(false);
  const [series, setSeries] = useState<keyof typeof milestoneSeries>('sessions');
  // The selected badge follows authoritative progress if a save arrives while it is open.
  const current = selected ? progress?.badges.find(badge => badge.id === selected.id) ?? null : null;
  const earned = progress?.badges.filter(badge => !!badge.earnedAt) ?? [];
  if (compact) return <CompactBadges progress={progress} loading={loading} error={error} retry={retry}/>;
  if (current && inlineInspector) return <BadgeInspector key={current.id} badge={current} inline progressValue={milestoneValue(current, progress)} onClose={() => setSelected(null)}/>;
  return <View style={{ gap: 18 }}>
    <Text accessibilityRole="header" style={[styles.heroTitle, { fontSize: 29, lineHeight: 36, fontWeight: '700' }]}>Your badges</Text>
    {!progress ? <><Text accessibilityLiveRegion="polite" style={styles.footnote}>{loading ? 'Loading saved workouts…' : error ? 'Your badges could not be loaded.' : 'Save a workout to start your collection.'}</Text>{error && <Button secondary title="Retry badges" onPress={retry}/>}</> : <>
      <View style={{ flexDirection: 'row', gap: 8 }}><CollectionFilter label="All badges" selected={!earnedOnly} onPress={() => setEarnedOnly(false)}/><CollectionFilter label={`Earned · ${earned.length}`} selected={earnedOnly} onPress={() => setEarnedOnly(true)}/></View>
      {!earnedOnly && <SeriesPicker value={series} onChange={setSeries}/>}
      {earnedOnly && !earned.length && <Text style={styles.footnote}>Your first saved workout is the first small win.</Text>}
      {earnedOnly ? <ScrollView horizontal showsHorizontalScrollIndicator snapToInterval={224} decelerationRate="fast" contentContainerStyle={{ gap: 16, paddingBottom: 10 }} accessibilityLabel="Earned badges. Swipe left or right to explore">{earned.map(badge => <MotionPressable key={badge.id} accessibilityRole="button" accessibilityLabel={`${badge.name}. Earned. Open to flip and explore`} onPress={() => setSelected(badge)} style={[ui.badgeTile, { width: 208, flexGrow: 0, flexBasis: 'auto', backgroundColor: colors.surfaceContainer }]}><BadgeArt badge={badge} size={140}/><Text style={[styles.label, { textAlign: 'center' }]}>{badge.name}</Text><Text style={styles.footnote}>Tap to turn it over</Text></MotionPressable>)}</ScrollView> : <View style={ui.badges}>{progress.badges.filter(badge => badge.metric === series).map(badge => <MotionPressable key={badge.id} accessibilityRole="button" accessibilityLabel={`${badge.name}. ${badge.earnedAt ? 'Earned' : 'Locked'}. View criteria and explore badge`} onPress={() => setSelected(badge)} style={[ui.badgeTile, { backgroundColor: colors.surfaceContainer }]}><BadgeArt badge={badge} size={88}/><Text style={[styles.label, { textAlign: 'center' }]}>{badge.name}</Text><Text style={[styles.footnote, { textAlign: 'center' }]}>{badge.earnedAt ? 'Earned' : `${badge.goal} ${milestoneUnit[badge.metric]}`}</Text></MotionPressable>)}</View>}

      <Text style={styles.footnote}>From saved, completed working sets. Warm-ups, drafts and unsaved workouts do not count. Go at your own pace.</Text>
      {error && <Button secondary title="Refresh saved progress" onPress={retry}/>}
    </>}
    {current && <BadgeInspector key={current.id} badge={current} progressValue={milestoneValue(current, progress)} onClose={() => setSelected(null)}/>}
  </View>;
}

function CompactBadges(state: MilestoneLoadState) {
  const { colors, styles } = useAppTheme(); const { reducedMotion } = useAppleDesign();
  const [open, setOpen] = useState(false);
  const { progress, loading, error, retry } = state;
  const earned = progress?.badges.filter(badge => !!badge.earnedAt).length ?? 0;
  return <>
    <MotionPressable accessibilityRole="button" accessibilityLabel={progress ? `Your badges. ${earned} earned. View all badges` : 'Your badges. Saved progress not yet available. View collection'} onPress={() => setOpen(true)} style={[styles.card, { padding: 20, gap: 16, overflow: 'hidden' }]}>
      <View style={styles.row}><View style={{ gap: 3 }}><Text accessibilityRole="header" style={[styles.title, { fontFamily: typography.display, fontWeight: '700', fontSize: 25, lineHeight: 31 }]}>Your badges</Text><Text style={styles.footnote}>{progress ? `${earned} of ${progress.badges.length} earned` : 'Small wins, made to keep.'}</Text></View><Svg width={21} height={21} viewBox="0 0 24 24" aria-hidden={true} focusable={false}><Path d="m9 5 7 7-7 7" fill="none" stroke={colors.ink} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round"/></Svg></View>
      {progress ? <View style={[ui.displayTray, { backgroundColor: colors.surfaceContainer }]}>{[...progress.badges.filter(badge => badge.earnedAt), ...progress.badges.filter(badge => !badge.earnedAt)].slice(0, 3).map(badge => <View key={badge.id} style={ui.displaySlot}><BadgeArt badge={badge} size={68}/><View style={[ui.displayPlinth, { backgroundColor: badge.earnedAt ? colors.accentContainer : colors.line }]}/></View>)}</View> : <Text style={styles.footnote}>{loading ? 'Loading saved progress…' : error ? 'Progress unavailable · open to retry' : 'Your collection starts with a saved workout.'}</Text>}
      <View style={styles.row}><Text style={[styles.footnote, { flex: 1 }]}>{earned ? 'A little proof of showing up.' : 'Your first small win is ahead.'}</Text><Text style={styles.label}>Explore</Text></View>
    </MotionPressable>
    <Modal visible={open} transparent animationType={reducedMotion ? 'none' : 'fade'} onRequestClose={() => setOpen(false)}><View style={[ui.backdrop, { backgroundColor: colors.scrim }]}><View accessibilityViewIsModal style={[ui.collectionModal, { backgroundColor: colors.card }]}><View style={{ alignItems: 'flex-end', paddingTop: 12, paddingHorizontal: 20 }}><Button secondary title="Close collection" onPress={() => setOpen(false)}/></View><ScrollView contentContainerStyle={{ padding: 20 }}><BadgeCollection progress={progress} loading={loading} error={error} retry={retry} inlineInspector/></ScrollView></View></View></Modal>
  </>;
}

function CollectionFilter({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const { colors, styles } = useAppTheme();
  return <MotionPressable accessibilityRole="button" accessibilityState={{ selected }} onPress={onPress} style={{ flex: 1, minHeight: 48, padding: 12, alignItems: 'center', justifyContent: 'center', borderRadius: 24, backgroundColor: selected ? colors.accentContainer : colors.soft }}><Text style={[styles.label, { color: selected ? colors.onAccentContainer : colors.ink }]}>{label}</Text></MotionPressable>;
}

function SeriesPicker({ value, onChange }: { value: keyof typeof milestoneSeries; onChange: (value: keyof typeof milestoneSeries) => void }) {
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} accessibilityLabel="Badge series">{(Object.keys(milestoneSeries) as (keyof typeof milestoneSeries)[]).map(key => <CollectionFilter key={key} label={milestoneSeries[key]} selected={key === value} onPress={() => onChange(key)}/>)}</ScrollView>;
}

function BadgeInspector({ badge, onClose, inline = false, progressValue }: { badge: EarnedMilestone; onClose: () => void; inline?: boolean; progressValue?: number }) {
  const { colors, styles } = useAppTheme(); const { reducedMotion } = useAppleDesign();
  const x = useSharedValue(0), y = useSharedValue(0), face = useSharedValue(0);
  const [back, setBack] = useState(false);
  const backRef = useRef(false);
  const reset = () => { cancelAnimation(x); cancelAnimation(y); cancelAnimation(face); x.set(0); y.set(0); face.set(0); backRef.current = false; setBack(false); };
  useEffect(() => {
    if (reducedMotion) { cancelAnimation(x); cancelAnimation(y); cancelAnimation(face); x.set(0); y.set(0); face.set(backRef.current ? 180 : 0); }
    const subscription = AppState.addEventListener('change', state => { if (state !== 'active') { cancelAnimation(x); cancelAnimation(y); cancelAnimation(face); x.set(0); y.set(0); face.set(backRef.current ? 180 : 0); } });
    return () => { subscription.remove(); cancelAnimation(x); cancelAnimation(y); cancelAnimation(face); };
  }, [reducedMotion, x, y, face]);
  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_event, gesture) => !reducedMotion && gesture.numberActiveTouches === 1 && Math.abs(gesture.dx) + Math.abs(gesture.dy) > 5,
    onPanResponderGrant: () => { cancelAnimation(x); cancelAnimation(y); },
    onPanResponderMove: (_event, gesture) => { if (gesture.numberActiveTouches !== 1 || reducedMotion) { x.set(0); y.set(0); return; } x.set(Math.max(-18, Math.min(18, -gesture.dy / 5))); y.set(Math.max(-28, Math.min(28, gesture.dx / 5))); },
    onPanResponderTerminate: () => { x.set(0); y.set(0); },
    onPanResponderTerminationRequest: () => true,
  }), [reducedMotion, x, y]);
  // Each face owns its complete transform. Nested rotated faces can flatten on
  // web and show a mirrored front even with backfaceVisibility: hidden.
  const frontStyle = useAnimatedStyle(() => {
    const angle = face.get() + y.get();
    return { opacity: Math.cos(angle * Math.PI / 180) >= 0 ? 1 : 0,
      transform: [{ perspective: 850 }, { rotateX: `${x.get()}deg` }, { rotateY: `${angle}deg` }] };
  });
  const backStyle = useAnimatedStyle(() => {
    const angle = face.get() + y.get();
    return { opacity: Math.cos(angle * Math.PI / 180) < 0 ? 1 : 0,
      transform: [{ perspective: 850 }, { rotateX: `${x.get()}deg` }, { rotateY: `${angle + 180}deg` }] };
  });
  const earnedDate = badge.earnedAt ? new Date(badge.earnedAt).toLocaleDateString('en-CA', { year: 'numeric', month: 'short', day: 'numeric' }) : null;
  const criteria = `${badge.goal} ${milestoneUnit[badge.metric]}`;
  const content = <View accessibilityViewIsModal style={[ui.inspector, { backgroundColor: colors.card }, inline && { maxHeight: undefined, padding: 0, flexShrink: 1 }]}>
      <View style={styles.row}><Text accessibilityRole="header" style={[styles.title, { fontFamily: typography.display, fontWeight: '700', fontSize: 25, flex: 1 }]}>{badge.name}</Text><MotionPressable accessibilityRole="button" accessibilityLabel="Close badge" onPress={onClose} style={ui.close}><Svg width={22} height={22} viewBox="0 0 24 24" aria-hidden={true} focusable={false}><Path d="m6 6 12 12M6 18 18 6" stroke={colors.ink} strokeWidth={1.6} strokeLinecap="round"/></Svg></MotionPressable></View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ alignItems: 'center', gap: 16, paddingBottom: 8 }}>
        <View {...pan.panHandlers} style={ui.badgeStage} accessible accessibilityRole="image" accessibilityLabel={`${badge.name}, ${back ? 'reverse' : 'front'}. ${badge.earnedAt ? 'Earned' : 'Locked'}`}>
          <View style={ui.rotatingBadge}>
            <Animated.View testID="badge-front-face" style={[ui.face, frontStyle]}><BadgeArt badge={badge} size={190}/></Animated.View>
            <Animated.View testID="badge-back-face" style={[ui.face, backStyle]}><BadgeArt badge={badge} size={190} reverse/></Animated.View>
          </View>
        </View>
        <Text style={[styles.title, { textAlign: 'center' }]}>{criteria}</Text><Text style={[styles.footnote, { textAlign: 'center' }]}>{earnedDate ? `Earned ${earnedDate}` : 'Not yet unlocked'}{`\n`}From saved workouts</Text>
        {!earnedDate && progressValue !== undefined && <Text accessibilityLiveRegion="polite" style={[styles.label, { textAlign: 'center' }]}>{Math.max(0, badge.goal - progressValue)} {milestoneUnit[badge.metric]} to go</Text>}
        <View style={ui.controls}><Button secondary title="Rotate" disabled={reducedMotion} onPress={() => { if (!reducedMotion) y.set(withTiming(y.get() >= 25 ? -25 : 25, { duration: 180 })); }}/><Button secondary title={back ? 'Front' : 'Flip'} onPress={() => { const next = !back; backRef.current = next; setBack(next); face.set(reducedMotion ? (next ? 180 : 0) : withTiming(next ? 180 : 0, { duration: 280 })); }}/><Button secondary title="Reset" onPress={reset}/></View>
        <Text style={[styles.footnote, { textAlign: 'center' }]}>{reducedMotion ? 'Reduced motion is on. Use Flip to inspect both sides.' : 'Drag to tilt. Flip to explore the reverse.'}</Text>
      </ScrollView>
    </View>;
  return inline ? content : <Modal visible transparent animationType={reducedMotion ? 'none' : 'fade'} onRequestClose={onClose}><View style={[ui.backdrop, { backgroundColor: colors.scrim }]}>{content}</View></Modal>;
}
const ui = StyleSheet.create({
  journeyModal: { width: '100%', maxWidth: 520, height: '94%', borderRadius: 28, overflow: 'hidden' },
  journeySummary: { borderRadius: 16, paddingVertical: 9, paddingHorizontal: 13 },
  pathStep: { height: 164, alignItems: 'center' }, pathHalf: { width: '50%', alignItems: 'center' },
  chestNode: { width: 114, height: 108, borderRadius: 36, alignItems: 'center', justifyContent: 'center', shadowOffset: { width: 0, height: 6 }, shadowOpacity: .12, shadowRadius: 10, elevation: 3 },
  displayTray: { flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center', borderRadius: 20, paddingVertical: 16, paddingHorizontal: 4 },
  displaySlot: { alignItems: 'center', flex: 1 }, displayPlinth: { width: 38, height: 3, borderRadius: 3, marginTop: 3, opacity: .65 },
  nextRow: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 90 },
  ring: { width: 86, height: 86, alignItems: 'center', justifyContent: 'center' }, ringText: { position: 'absolute', fontVariant: ['tabular-nums'], fontSize: 13 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 }, badgeTile: { flexGrow: 1, flexBasis: '44%', minWidth: 110, borderRadius: 22, padding: 16, gap: 10, alignItems: 'center' },
  backdrop: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 16 }, collectionModal: { width: '100%', maxWidth: 600, maxHeight: '92%', borderRadius: 28, overflow: 'hidden' },
  inspector: { width: '100%', maxWidth: 460, maxHeight: '92%', borderRadius: 28, padding: 20, gap: 12 }, close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  badgeStage: { width: 240, height: 255, alignItems: 'center', justifyContent: 'center' }, rotatingBadge: { width: 190, height: 221 },
  face: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backfaceVisibility: 'hidden', alignItems: 'center', justifyContent: 'center', gap: 12 },
  controls: { flexDirection: 'row', justifyContent: 'center', gap: 8, flexWrap: 'wrap' },
});

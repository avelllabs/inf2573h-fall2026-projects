import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, AppState, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { MotionPressable as Pressable } from './MotionPressable';
import { useFocusEffect } from 'expo-router';
import { MOVE_BREAK, MOVE_BREAK_TOTAL_MS, MOVE_PROMPTS, canSaveMoveBreak, clockText, movePhase, movedMinutes } from '../lib/today-deck';
import { useAppleDesign } from '../lib/apple-design';
import { useI18n } from '../lib/i18n';
import { useThemeStyles, type AppColors } from '../theme';
import { Button } from './ui';

type Status = 'ready' | 'running' | 'paused' | 'summary';
type Props = {
  onClose: () => void;
  /** Logs a "Move break" activity. Called only from the explicit Save tap; leaving without saving writes nothing. */
  onSave: (minutes: number) => Promise<boolean>;
};

/** No-camera move break: five 1-minute rounds with 10-second rests, rotating prompts, no score. */
export function MoveBreak({ onClose, onSave }: Props) {
  const { t } = useI18n(); const { reducedMotion } = useAppleDesign(); const ui = useThemeStyles(createStyles);
  const [status, setStatus] = useState<Status>('ready');
  const [elapsed, setElapsed] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [fade] = useState(() => new Animated.Value(1));
  const base = useRef(0);
  const resumedAt = useRef<number | null>(null);
  const savingRef = useRef(false);
  const statusRef = useRef<Status>('ready');
  const phase = movePhase(elapsed);
  const minutes = movedMinutes(phase.activeMs);
  const promptKey = status === 'running' || status === 'paused' ? `${phase.kind}:${phase.round}:${phase.prompt}` : status;
  const changeStatus = useCallback((next: Status) => { statusRef.current = next; setStatus(next); }, []);
  const freeze = useCallback(() => {
    if (resumedAt.current !== null) {
      base.current = Math.min(MOVE_BREAK_TOTAL_MS, base.current + Math.max(0, Date.now() - resumedAt.current));
      resumedAt.current = null;
    }
    return base.current;
  }, []);
  const pause = useCallback(() => {
    if (statusRef.current !== 'running') return;
    const value = freeze(); setElapsed(value); changeStatus(value >= MOVE_BREAK_TOTAL_MS ? 'summary' : 'paused');
  }, [changeStatus, freeze]);

  // Running time is measured from the clock, so a slow interval never adds or loses seconds.
  useEffect(() => {
    if (status !== 'running') return;
    const timer = setInterval(() => {
      if (statusRef.current !== 'running') return;
      const value = Math.min(MOVE_BREAK_TOTAL_MS, base.current + (resumedAt.current === null ? 0 : Math.max(0, Date.now() - resumedAt.current)));
      if (value >= MOVE_BREAK_TOTAL_MS) { base.current = MOVE_BREAK_TOTAL_MS; resumedAt.current = null; changeStatus('summary'); }
      setElapsed(value);
    }, 250);
    // Leaving the app pauses the break, so time away is never counted as movement.
    const subscription = AppState.addEventListener('change', state => { if (state !== 'active') pause(); });
    // Android's notification shade blurs interaction without changing AppState to background.
    const blur = Platform.OS === 'android' ? AppState.addEventListener('blur', pause) : undefined;
    return () => { clearInterval(timer); subscription.remove(); blur?.remove(); };
  }, [status, changeStatus, pause]);
  useFocusEffect(useCallback(() => () => pause(), [pause]));
  useEffect(() => {
    if (reducedMotion) { fade.setValue(1); return; }
    fade.setValue(0.25);
    Animated.timing(fade, { toValue: 1, duration: 260, useNativeDriver: true }).start();
    return () => fade.stopAnimation();
  }, [promptKey, reducedMotion, fade]);

  function start() {
    if (statusRef.current !== 'ready' && statusRef.current !== 'summary') return;
    base.current = 0; resumedAt.current = Date.now(); setElapsed(0); setSaved(false); setSaveFailed(false); changeStatus('running');
  }
  function resume() { if (statusRef.current !== 'paused') return; resumedAt.current = Date.now(); changeStatus('running'); }
  function end() { setElapsed(freeze()); changeStatus('summary'); }
  async function save() {
    if (savingRef.current || saved || !canSaveMoveBreak(phase.activeMs)) return;
    savingRef.current = true; setSaving(true); setSaveFailed(false);
    try { const ok = await onSave(minutes); setSaved(ok); setSaveFailed(!ok); }
    catch { setSaveFailed(true); }
    finally { savingRef.current = false; setSaving(false); }
  }

  const safety = <View style={ui.safety}><Text style={ui.safetyText}>{t('Stop if anything hurts.', '有任何疼痛就停下。')}</Text></View>;
  const header = <View style={ui.header}>
    <Text style={ui.eyebrow}>{t('MOVE BREAK · 5 MIN', '活动休息 · 5 分钟')}</Text>
    <Pressable accessibilityRole="button" accessibilityLabel={status === 'summary' && !saved ? t('Close without saving', '不保存并关闭') : t('Close move break', '关闭活动休息')} disabled={saving} onPress={onClose} style={ui.close}><Text style={ui.closeText}>×</Text></Pressable>
  </View>;

  if (status === 'ready') return <ScrollView contentContainerStyle={ui.page}>
    {header}
    <Text accessibilityRole="header" style={ui.title}>{t('Time to stand up and move.', '站起来，动一动。')}</Text>
    <Text style={ui.body}>{t('Five 1-minute rounds with 10-second rests. Follow the prompts at your own pace. There is no score.', '一共 5 轮，每轮 1 分钟，中间休息 10 秒。按提示用自己的节奏动起来，不计分。')}</Text>
    <View style={ui.promptList}>{MOVE_PROMPTS.map((prompt, index) => <View key={prompt[0]} style={ui.promptRow}><View style={ui.number}><Text style={ui.numberText}>{index + 1}</Text></View><Text style={ui.promptName}>{t(...prompt)}</Text></View>)}</View>
    <Text style={ui.note}>{t('This version uses no camera. Nothing is saved unless you choose Save at the end.', '这个版本不使用摄像头。结束时选择保存才会记录。')}</Text>
    {safety}
    <Button title={t('Start', '开始')} onPress={start} />
    <Button title={t('Not now', '以后再说')} secondary onPress={onClose} />
  </ScrollView>;

  if (status === 'summary') {
    const full = phase.kind === 'finished';
    const moved = Math.floor(Math.min(phase.activeMs, MOVE_BREAK.rounds * MOVE_BREAK.roundMs) / 1000);
    const movedText = t(`${Math.floor(moved / 60)} min ${moved % 60} s`, `${Math.floor(moved / 60)} 分 ${moved % 60} 秒`);
    return <ScrollView contentContainerStyle={ui.page}>
      {header}
      <Text accessibilityRole="header" style={ui.title}>{full ? t('Move break done.', '活动休息完成。') : t('Move break ended.', '活动休息已结束。')}</Text>
      <View style={ui.stat}><Text style={ui.statLabel}>{t('TIME MOVING', '活动时间')}</Text><Text style={ui.statValue}>{movedText}</Text><Text style={ui.note}>{t('Rests are not counted.', '休息时间不计入。')}</Text></View>
      {saved ? <>
        <Text accessibilityRole="alert" style={ui.body}>{t(`Saved as a ${minutes}-minute “Move break” activity.`, `已保存为 ${minutes} 分钟的“活动休息”记录。`)}</Text>
        <Button title={t('Back to Today', '回到今天')} onPress={onClose} />
      </> : canSaveMoveBreak(phase.activeMs) ? <>
        <Text style={ui.body}>{t(`Save it as a ${minutes}-minute activity? A move break counts as activity, and the first activity today earns +10 gems.`, `要保存为 ${minutes} 分钟的活动记录吗？活动休息算一次运动，今天的第一次运动可获得 +10 宝石。`)}</Text>
        {saveFailed && <Text accessibilityRole="alert" style={ui.error}>{t('It was not saved. Try again, or close without saving.', '没有保存成功。可以再试一次，或不保存直接关闭。')}</Text>}
        <Button title={saving ? t('Saving…', '保存中…') : t('Save as activity', '保存为活动记录')} disabled={saving} onPress={() => void save()} />
        <Button title={t('Close without saving', '不保存并关闭')} secondary disabled={saving} onPress={onClose} />
      </> : <>
        <Text style={ui.body}>{t('Under a minute of movement, so there is nothing to save. You can start again any time.', '活动不到 1 分钟，没有可保存的记录。随时可以重新开始。')}</Text>
        <Button title={t('Start again', '重新开始')} onPress={start} />
        <Button title={t('Close', '关闭')} secondary onPress={onClose} />
      </>}
      {safety}
    </ScrollView>;
  }

  const moving = phase.kind === 'move';
  const left = MOVE_BREAK_TOTAL_MS - Math.min(elapsed, MOVE_BREAK_TOTAL_MS);
  return <ScrollView contentContainerStyle={ui.page}>
    {header}
    <Text style={ui.phase}>{moving ? t(`ROUND ${phase.round} OF ${MOVE_BREAK.rounds}`, `第 ${phase.round} 轮，共 ${MOVE_BREAK.rounds} 轮`) : t(`REST · ROUND ${phase.round} NEXT`, `休息 · 接下来第 ${phase.round} 轮`)}{status === 'paused' ? t(' · PAUSED', ' · 已暂停') : ''}</Text>
    <View style={[ui.stage, !moving && ui.stageRest]}>
      <Animated.Text accessibilityLiveRegion="polite" style={[ui.prompt, { opacity: fade }]}>{moving ? t(...MOVE_PROMPTS[phase.prompt]) : t('Breathe and shake it out', '深呼吸，放松一下')}</Animated.Text>
      {!moving && <Text style={ui.next}>{t(`Next: ${MOVE_PROMPTS[phase.prompt][0]}`, `下一个：${MOVE_PROMPTS[phase.prompt][1]}`)}</Text>}
      <Text accessibilityRole="timer" accessibilityLabel={t(`${Math.ceil(phase.remainingMs / 1000)} seconds left in this ${moving ? 'round' : 'rest'}`, `本${moving ? '轮' : '次休息'}还剩 ${Math.ceil(phase.remainingMs / 1000)} 秒`)} style={ui.timer}>{clockText(phase.remainingMs)}</Text>
    </View>
    <View style={ui.rounds} accessible accessibilityLabel={t(`Round ${phase.round} of ${MOVE_BREAK.rounds}`, `第 ${phase.round} 轮，共 ${MOVE_BREAK.rounds} 轮`)}>
      {Array.from({ length: MOVE_BREAK.rounds }, (_, index) => <View key={index} style={[ui.roundBar, (index + 1 < phase.round || (index + 1 === phase.round && !moving)) && ui.roundDone, index + 1 === phase.round && moving && ui.roundCurrent]} />)}
    </View>
    <Text style={ui.note}>{t(`${clockText(left)} left in the break`, `本次活动还剩 ${clockText(left)}`)}</Text>
    {safety}
    <View style={ui.actions}>
      <View style={ui.grow}><Button title={status === 'paused' ? t('Resume', '继续') : t('Pause', '暂停')} secondary onPress={status === 'paused' ? resume : pause} /></View>
      <View style={ui.grow}><Button title={t('End early', '提前结束')} secondary onPress={end} /></View>
    </View>
  </ScrollView>;
}

const createStyles = (colors: AppColors, target: number) => StyleSheet.create({
  page: { flexGrow: 1, padding: 20, paddingBottom: 30, gap: 14, maxWidth: 560, width: '100%', alignSelf: 'center', backgroundColor: colors.paper },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: target },
  eyebrow: { fontSize: 11, letterSpacing: 1.3, fontWeight: '700', color: colors.accent },
  close: { minWidth: target, minHeight: target, alignItems: 'center', justifyContent: 'center', borderRadius: 14, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card }, closeText: { fontSize: 24, lineHeight: 28, color: colors.ink },
  title: { fontSize: 28, lineHeight: 35, fontWeight: '700', letterSpacing: -0.6, color: colors.ink },
  body: { fontSize: 15, lineHeight: 23, color: colors.muted }, note: { fontSize: 12, lineHeight: 18, color: colors.muted }, error: { fontSize: 13, lineHeight: 20, color: colors.error },
  promptList: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, borderRadius: 22, padding: 14, gap: 10 },
  promptRow: { flexDirection: 'row', alignItems: 'center', gap: 12 }, promptName: { fontSize: 15, fontWeight: '600', color: colors.ink },
  number: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.accentContainer, alignItems: 'center', justifyContent: 'center' }, numberText: { fontSize: 12, fontWeight: '700', color: colors.onAccentContainer },
  safety: { borderRadius: 14, backgroundColor: colors.warningSoft, paddingHorizontal: 14, paddingVertical: 10 }, safetyText: { fontSize: 13, lineHeight: 19, fontWeight: '600', color: colors.warning },
  phase: { fontSize: 12, letterSpacing: 1.2, fontWeight: '700', color: colors.muted, textAlign: 'center' },
  stage: { borderRadius: 28, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card, paddingVertical: 34, paddingHorizontal: 18, alignItems: 'center', gap: 12, minHeight: 300, justifyContent: 'center' },
  stageRest: { backgroundColor: colors.surfaceContainer },
  prompt: { fontSize: 34, lineHeight: 42, fontWeight: '700', letterSpacing: -0.6, color: colors.ink, textAlign: 'center' },
  next: { fontSize: 14, color: colors.muted, fontWeight: '600' },
  timer: { fontSize: 64, lineHeight: 74, fontWeight: '700', letterSpacing: -2, color: colors.accent, fontVariant: ['tabular-nums'] },
  rounds: { flexDirection: 'row', gap: 6 }, roundBar: { flex: 1, height: 6, borderRadius: 3, backgroundColor: colors.line }, roundDone: { backgroundColor: colors.success }, roundCurrent: { backgroundColor: colors.accent },
  stat: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, borderRadius: 18, padding: 14, gap: 4 }, statLabel: { fontSize: 11, letterSpacing: 0.8, fontWeight: '700', color: colors.muted }, statValue: { fontSize: 24, fontWeight: '700', color: colors.ink },
  actions: { flexDirection: 'row', gap: 10 }, grow: { flex: 1 },
});

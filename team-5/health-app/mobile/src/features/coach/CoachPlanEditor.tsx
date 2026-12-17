import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Crypto from 'expo-crypto';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import type { CoachProposal, CoachResult, EditablePlanChange } from '../../../../shared/coach';
import { exerciseCatalog, findExercise, type Exercise } from '../../../../shared/exercises';
import { Button, Field, Message, errorText } from '../../components/ui';
import { MotionPressable } from '../../components/MotionPressable';
import { LiquidGlassSurface } from '../../components/LiquidGlassSurface';
import { ExerciseCatalog } from '../../components/ExerciseCatalog';
import { ExerciseThumbnail } from '../../components/ExerciseThumbnail';
import { WorkoutLoadField } from '../../components/WorkoutLoadField';
import { WorkoutLoadSetup } from '../../components/WorkoutLoadSetup';
import { PlanOverview } from '../../components/PlanOverview';
import { useI18n } from '../../lib/i18n';
import { useAppleDesign } from '../../lib/apple-design';
import { useSession } from '../../lib/session';
import { localDate } from '../../lib/journal-data';
import { itemToDraft, moveWorkoutItem, type WorkoutItemDraft } from '../../lib/workout-editor';
import { loadBasisLabel } from '../../lib/workout-load-presentation';
import type { LoadUnit } from '../../lib/workout-defaults';
import { typography, useAppTheme, useThemeStyles, type AppColors } from '../../theme';
import { draftChanged, editorMotionGeometry, finishDraft, patchDraftItem, proposalDraft, stableDraft, type EditablePlanDraft, type PlanCardAnchor } from './plan-editor-draft';

export type EditorSnapshot = { proposal: CoachProposal; draft: EditablePlanDraft[]; message: string };
type Props = {
  proposal: CoachProposal; retained?: EditorSnapshot; origin?: PlanCardAnchor;
  onClose: (retained?: EditorSnapshot) => void;
  onAsk: (proposal: CoachProposal, changes: EditablePlanChange[], message: string, requestId: string, signal: AbortSignal) => Promise<CoachResult>;
  onReply: (result: CoachResult) => void;
  onSave: (proposal: CoachProposal, changes: EditablePlanChange[]) => Promise<CoachProposal>;
  onSaved: (proposal: CoachProposal) => void;
};

export default function CoachPlanEditor({ proposal: initial, retained, origin, onClose, onAsk, onReply, onSave, onSaved }: Props) {
  const { t, language } = useI18n(); const { colors, styles, motionEnabled } = useAppTheme(); const ui = useThemeStyles(createStyles);
  const { reducedMotion, reducedTransparency, highContrast } = useAppleDesign(); const insets = useSafeAreaInsets();
  const { height, width } = useWindowDimensions(); const { session } = useSession();
  const [proposal, setProposal] = useState(retained?.proposal ?? initial);
  const [draft, setDraft] = useState(() => retained?.draft ?? proposalDraft(initial));
  const [message, setMessage] = useState(retained?.message ?? '');
  const [phase, setPhase] = useState<'editing' | 'asking' | 'saving' | 'returning'>('editing');
  const [notice, setNotice] = useState(''); const [failure, setFailure] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [closing, setClosing] = useState(false); const [unit, setUnit] = useState<LoadUnit>('kg');
  const [expanded, setExpanded] = useState<string | null>(null); const [catalog, setCatalog] = useState<string | null>(null);
  const [undo, setUndo] = useState<EditablePlanDraft[] | null>(null);
  const [changed, setChanged] = useState(false); const epoch = useRef(0); const request = useRef<AbortController | null>(null);
  const retry = useRef<{ key: string; id: string } | null>(null); const active = useRef(true); const operation = useRef(false); const field = useRef<TextInput>(null);
  const frame = useRef<View>(null); const entered = useRef(false); const exiting = useRef(false); const afterExit = useRef<(() => void) | null>(null);
  const animate = !reducedMotion && motionEnabled !== false;
  const progress = useSharedValue(animate ? 0 : 1);
  const geometry = useSharedValue({ x: 0, y: 32, scaleX: .92, scaleY: .92 });
  const cardMotion = useAnimatedStyle(() => ({ opacity: .15 + progress.value * .85, transform: [
    { translateX: geometry.value.x * (1 - progress.value) }, { translateY: geometry.value.y * (1 - progress.value) },
    { scaleX: geometry.value.scaleX + (1 - geometry.value.scaleX) * progress.value }, { scaleY: geometry.value.scaleY + (1 - geometry.value.scaleY) * progress.value },
  ] }));
  const backdropMotion = useAnimatedStyle(() => ({ opacity: progress.value }));
  const busy = phase !== 'editing';
  const dirty = draftChanged(draft, proposalDraft(initial)) || Boolean(message.trim());
  useEffect(() => {
    const lifecycle = { active, epoch, request }; lifecycle.active.current = true;
    return () => { lifecycle.active.current = false; lifecycle.epoch.current++; lifecycle.request.current?.abort(); };
  }, []);
  useEffect(() => () => cancelAnimation(progress), [progress]);
  function positionCard() {
    const show = (x: number, y: number, cardWidth: number, cardHeight: number) => {
      if (!active.current || exiting.current) return;
      geometry.set(editorMotionGeometry(origin, { x, y, width: cardWidth, height: cardHeight }, { width, height }));
      if (!entered.current) { entered.current = true; progress.set(animate ? withTiming(1, { duration: 320, easing: Easing.out(Easing.cubic) }) : 1); }
    };
    if (frame.current?.measureInWindow) frame.current.measureInWindow(show);
    else show(16, 80, width - 32, height - 160);
  }
  function completeExit() { const action = afterExit.current; afterExit.current = null; if (active.current) action?.(); }
  function exitCard(action: () => void) {
    if (exiting.current) return;
    exiting.current = true; operation.current = true; afterExit.current = action; setPhase('returning');
    if (!animate) { completeExit(); return; }
    progress.set(withTiming(0, { duration: 260, easing: Easing.inOut(Easing.cubic) }, finished => { if (finished) scheduleOnRN(completeExit); }));
  }
  function dismiss(snapshot?: EditorSnapshot) { exitCard(() => onClose(snapshot)); }
  function patchPlan(id: string, update: (plan: EditablePlanDraft) => EditablePlanDraft) {
    setDraft(current => current.map(plan => plan.source.plan_id === id ? update(plan) : plan)); setChanged(false);
  }
  function patchItem(id: string, key: string, update: Partial<WorkoutItemDraft>) {
    patchPlan(id, plan => ({ ...plan, workout: { ...plan.workout, items: plan.workout.items.map(item => item.key === key ? patchDraftItem(item, update) : item) } }));
  }
  function cancelRequest() {
    epoch.current++; request.current?.abort(); request.current = null; operation.current = false; setPhase('editing');
    setNotice(t('Editing cancelled. Your changes are kept. If the server already finished, ask AI to review this draft before saving.', '已取消修改，你的草稿已保留。如果服务器已完成，请先让 AI 重新核对当前草稿再保存。')); setFailure(false);
  }
  function close() { if (phase === 'saving' || exiting.current) return; if (phase === 'asking') cancelRequest(); if (dirty) setClosing(true); else dismiss(); }
  async function ask() {
    if (operation.current || busy || !message.trim()) return;
    let changes: EditablePlanChange[];
    try { changes = finishDraft(draft, language); } catch (error) { setNotice(errorText(error)); setFailure(true); return; }
    const text = message.trim(); const key = stableDraft({ proposal: proposal.id, changes, text });
    const id = retry.current?.key === key ? retry.current.id : Crypto.randomUUID(); retry.current = { key, id };
    const current = ++epoch.current; const controller = new AbortController(); request.current = controller; operation.current = true;
    setPhase('asking'); setNotice(''); setFailure(false); const before = draft;
    try {
      const result = await onAsk(proposal, changes, text, id, controller.signal);
      if (!active.current || current !== epoch.current || controller.signal.aborted) return;
      onReply(result); retry.current = null;
      if (result.proposal) {
        const compatible=before.length===result.proposal.changes.length&&before.every((plan,index)=>{
          const next=result.proposal!.changes[index];
          return plan.source.kind===next.kind&&(plan.source.expected_version===0?next.expected_version===0:next.expected_version>0&&plan.source.plan_id===next.plan_id);
        });
        setUndo(compatible?before:null); setProposal(result.proposal); setDraft(proposalDraft(result.proposal)); setChanged(true); setMessage('');
        setNotice(t('Changes ready to review · not saved.', '修改已完成，请核对 · 尚未保存。'));
      } else { setNotice(result.turn.assistant_message ?? t('Your draft is kept. Add the missing details and ask again.', '草稿已保留，请补充信息后重试。')); }
    } catch (error) {
      if (active.current && current === epoch.current) {
        if(error&&typeof error==='object'&&'code' in error&&!['connection_unknown','TURN_IN_PROGRESS'].includes(String(error.code)))retry.current=null;
        setNotice(errorText(error)); setFailure(true);
      }
    } finally { if (active.current && current === epoch.current) { request.current = null; operation.current = false; setPhase('editing'); } }
  }
  async function save() {
    if (operation.current || busy) return;
    let changes: EditablePlanChange[];
    try { changes = finishDraft(draft, language); } catch (error) { setNotice(errorText(error)); setFailure(true); return; }
    const current = ++epoch.current; operation.current = true; setPhase('saving'); setNotice(''); setFailure(false);
    try {
      const saved = await onSave(proposal, changes);
      if (!active.current || current !== epoch.current) return;
      // The animation follows a verified receipt; elapsed motion time never decides persistence.
      setConfirmed(true);
      setNotice(t('Saved. Returning to your conversation…', '已保存，正在回到对话…'));
      exitCard(() => onSaved(saved));
    } catch (error) { if (active.current && current === epoch.current) { setNotice(errorText(error)); setFailure(true); } }
    finally { if (active.current && current === epoch.current && !exiting.current) { operation.current = false; setPhase('editing'); } }
  }
  function add(plan: EditablePlanDraft, exercise: Exercise) {
    const item = itemToDraft({ label: language === 'zh' ? exercise.nameZh : exercise.nameEn,
      day: plan.workout.items[0]?.day ?? localDate(), details: exercise.techniqueCues.map(cue => language === 'zh' ? cue.zh : cue.en).join('\n'), minutes: null,
      exercise: { exercise_id: exercise.id, catalog_version: exerciseCatalog.catalogVersion, sets: null, reps: null, rest_seconds: null, load_kg: null, side: null },
    }, Crypto.randomUUID());
    setUndo(draft); patchPlan(plan.source.plan_id, value => ({ ...value, workout: { ...value.workout, items: [...value.workout.items, item] } }));
    setCatalog(null); setExpanded(item.key);
  }
  const frosted = Platform.OS === 'web' && !reducedTransparency && !highContrast ? { backdropFilter: 'blur(14px)', WebkitBackdropFilter: 'blur(14px)' } as ViewStyle : undefined;
  return <Modal transparent visible animationType="none" presentationStyle="overFullScreen" onRequestClose={close}>
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={[ui.viewport, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12 }]}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }, frosted, backdropMotion]} />
      <MotionPressable accessibilityRole="button" accessibilityLabel={t('Close plan editor', '关闭计划编辑器')} onPress={close} disabled={phase === 'saving'} style={StyleSheet.absoluteFill} />
      <View ref={frame} collapsable={false} onLayout={positionCard} testID="coach-plan-motion-frame" style={{ width: '100%', maxWidth: 620, maxHeight: Math.max(240, height - insets.top - insets.bottom - 24) }}>
      <Animated.View accessibilityViewIsModal onAccessibilityEscape={close} style={[ui.card, { maxHeight: Math.max(240, height - insets.top - insets.bottom - 24) }, cardMotion]} testID="coach-centered-plan-editor">
        <View style={ui.header}><View style={{ flex: 1, gap: 4 }}><Text accessibilityRole="header" style={ui.title}>{t('Make it yours.', '调整到适合你。')}</Text><Text style={ui.state}>{confirmed ? t('Saved', '已保存') : phase === 'saving' ? t('Saving…', '正在保存…') : t('Draft · Not saved', '草稿 · 尚未保存')}</Text></View><MotionPressable accessibilityRole="button" accessibilityLabel={t('Close plan editor', '关闭计划编辑器')} disabled={phase === 'saving'} onPress={close} style={ui.icon}><Text style={ui.close}>×</Text></MotionPressable></View>
        {closing ? <View style={ui.confirm}>
          <Text style={styles.label}>{t('Keep your changes?', '保留修改吗？')}</Text><Text style={styles.body}>{t('This draft has not been saved to your plans.', '此草稿尚未保存到你的计划。')}</Text>
          <Button title={t('Continue editing', '继续编辑')} onPress={() => setClosing(false)} />
          <Button title={t('Keep draft & close', '保留草稿并关闭')} secondary disabled={busy} onPress={() => dismiss({ proposal, draft, message })} />
          <Button title={t('Discard my edits', '放弃本地修改')} secondary disabled={busy} onPress={() => dismiss()} />
        </View> : <>
          <View style={ui.content}>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={ui.fields} showsVerticalScrollIndicator={false} pointerEvents={busy ? 'none' : 'auto'} accessibilityElementsHidden={busy} importantForAccessibility={busy ? 'no-hide-descendants' : 'auto'}>
              {changed && <Text accessibilityLiveRegion="polite" style={ui.changed}>{t('Updated · Review before saving', '已修改 · 请核对后保存')}</Text>}
              {draft.map(plan => <View key={plan.source.plan_id} style={{ gap: 12 }}>
                {plan.source.kind === 'meal' ? <PlanOverview plan={plan.source} /> : <>
                  <TextInput ref={draft.indexOf(plan) === 0 ? field : undefined} accessibilityLabel={t('Plan title', '计划名称')} value={plan.title} editable={!busy} maxLength={120} onChangeText={title => patchPlan(plan.source.plan_id, p => ({ ...p, title }))} style={ui.planTitle} />
                  <Text style={styles.footnote}>{plan.workout.period} · {plan.workout.items.length} {t('movements', '个动作')}</Text>
                  {plan.workout.items.map((item, index) => {
                    const exercise = item.exercise ? findExercise(item.exercise.exercise_id, item.exercise.catalog_version) : undefined;
                    const isExpanded = expanded === item.key;
                    const set = (update: Partial<WorkoutItemDraft>) => patchItem(plan.source.plan_id, item.key, update);
                    const noKg = exercise?.trainingMode === 'cardio' || exercise?.equipmentIds.includes('resistance_band');
                    const weight = /^\d+(?:\.\d+)?$/.test(item.load_kg) ? Number(item.load_kg) : null;
                    return <View key={item.key} style={[ui.item, changed && { borderColor: colors.accent }]}>
                      <View style={ui.itemHead}>
                        {item.exercise ? <ExerciseThumbnail exerciseId={item.exercise.exercise_id} width={52} height={52} /> : <Text style={ui.number}>{index + 1}</Text>}
                        <MotionPressable accessibilityRole="button" accessibilityState={{ expanded: isExpanded }} onPress={() => setExpanded(isExpanded ? null : item.key)} style={{ flex: 1, minHeight: 44, justifyContent: 'center' }}><Text style={ui.itemName}>{item.label}</Text><Text style={styles.footnote}>{item.day} {isExpanded ? '−' : '+'}</Text></MotionPressable>
                        <MotionPressable accessibilityRole="button" accessibilityLabel={t(`Remove ${item.label}`, `移除${item.label}`)} disabled={busy} onPress={() => { setUndo(draft); patchPlan(plan.source.plan_id, p => ({ ...p, workout: { ...p.workout, items: p.workout.items.filter(row => row.key !== item.key) } })); }} style={ui.icon}><Text style={ui.close}>−</Text></MotionPressable>
                      </View>
                      {item.exercise && <View style={ui.metrics}>
                        <View style={ui.metric}><Field label={t('Sets', '组数')} numeric value={item.sets} disabled={busy} onChangeText={sets => set({ sets })} /></View>
                        <View style={ui.metric}><Field label={t('Reps', '次数')} numeric value={item.reps} disabled={busy} onChangeText={reps => set({ reps })} /></View>
                        {!noKg && <WorkoutLoadField label={item.exercise.load ? loadBasisLabel(item.exercise.load.basis, language) + ` (${unit})` : t(`Load (${unit})`, `负重（${unit}）`)} unit={unit} value={item.load_kg} disabled={busy} onChange={load_kg => set({ load_kg })} />}
                      </View>}
                      {isExpanded && <View style={{ gap: 12 }}>
                        <Field label={t('Movement name', '动作名称')} value={item.label} disabled={busy} onChangeText={label => set({ label })} />
                        <Field label={t('Date / session', '日期／场次')} value={item.day} disabled={busy} onChangeText={day => set({ day })} />
                        {item.exercise && <Field label={t('Rest (seconds)', '休息（秒）')} numeric value={item.rest_seconds} disabled={busy} onChangeText={rest_seconds => set({ rest_seconds })} />}
                        <Field label={t('Minutes · optional', '分钟 · 可选')} numeric value={item.minutes} disabled={busy} onChangeText={minutes => set({ minutes })} />
                        <Field label={t('Notes', '备注')} multiline value={item.details} disabled={busy} onChangeText={details => set({ details })} />
                        {item.exercise && !noKg && <WorkoutLoadSetup weightKg={weight} load={item.exercise.load} equipmentIds={exercise?.equipmentIds ?? []} entry={exercise} unit={unit} disabled={busy} userId={session?.user.id ?? ''} history={[]} exerciseId={item.exercise.exercise_id} catalogVersion={item.exercise.catalog_version} onConfirm={load => set({ exercise: { ...item.exercise!, load } })} onUseHistory={() => {}} />}
                        <View style={ui.metrics}><Button secondary title={t('Move up', '上移')} disabled={busy || index === 0} onPress={() => patchPlan(plan.source.plan_id, p => ({ ...p, workout: { ...p.workout, items: moveWorkoutItem(p.workout.items, index, -1) } }))} /><Button secondary title={t('Move down', '下移')} disabled={busy || index === plan.workout.items.length - 1} onPress={() => patchPlan(plan.source.plan_id, p => ({ ...p, workout: { ...p.workout, items: moveWorkoutItem(p.workout.items, index, 1) } }))} /></View>
                      </View>}
                    </View>;
                  })}
                  {catalog === plan.source.plan_id ? <ExerciseCatalog busy={busy || plan.workout.items.length >= 30} onAdd={exercise => add(plan, exercise)} onClose={() => setCatalog(null)} /> : <Button title={t('+ Add movement', '+ 添加动作')} secondary disabled={busy || plan.workout.items.length >= 30} onPress={() => setCatalog(plan.source.plan_id)} />}
                </>}
              </View>)}
              <View style={ui.metrics}>{(['kg', 'lbs'] as const).map(value => <MotionPressable key={value} accessibilityRole="radio" accessibilityState={{ checked: unit === value }} onPress={() => setUnit(value)} style={[ui.unit, unit === value && { backgroundColor: colors.soft }]}><Text style={styles.label}>{value}</Text></MotionPressable>)}</View>
            </ScrollView>
            {phase === 'asking' && <View style={[StyleSheet.absoluteFill, ui.working]} testID="coach-plan-updating">
              <LiquidGlassSurface pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: reducedTransparency || highContrast ? colors.card : undefined }, frosted]} contentStyle={{ flex: 1 }} />
              <View style={ui.progress}><ActivityIndicator color={colors.ink} accessibilityLabel={t('Updating your plan', '正在修改计划')} /><Text accessibilityLiveRegion="polite" style={styles.label}>{t('Updating your plan…', '正在修改计划…')}</Text><Button secondary title={t('Cancel', '取消')} onPress={cancelRequest} /></View>
            </View>}
          </View>
          <View style={ui.footer}>
            {notice ? <ScrollView style={{maxHeight:110}}><Message text={notice} error={failure} /></ScrollView> : null}
            <View style={ui.composer}><TextInput accessibilityLabel={t('Ask AI to adjust this draft', '让 AI 修改此草稿')} placeholder={t('Ask AI to adjust…', '让 AI 帮你调整…')} placeholderTextColor={colors.muted} value={message} onChangeText={setMessage} editable={!busy} maxLength={4000} multiline style={ui.prompt} /><MotionPressable accessibilityRole="button" accessibilityLabel={t('Send plan adjustment', '发送计划修改')} accessibilityState={{ disabled: busy || !message.trim() }} disabled={busy || !message.trim()} onPress={() => void ask()} style={ui.send}><Text style={ui.sendText}>↑</Text></MotionPressable></View>
            <View style={ui.actions}><View style={{ flex: 1 }}><Button title={phase === 'saving' ? t('Saving…', '保存中…') : t('Confirm & save', '确认并保存')} disabled={busy} onPress={() => void save()} /></View><Button secondary title={t('Undo', '撤销')} disabled={busy || !undo} onPress={() => { if (undo) { setDraft(undo.map((plan, index) => ({ ...plan, source: proposal.changes[index] ?? plan.source }))); setUndo(null); setChanged(false); setNotice(t('Previous edits restored · not saved.', '已恢复之前的草稿 · 尚未保存。')); } }} /></View>
          </View>
        </>}
      </Animated.View></View>
    </KeyboardAvoidingView>
  </Modal>;
}

const createStyles = (colors: AppColors, target: number) => StyleSheet.create({
  viewport: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 16 },
  card: { width: '100%', maxWidth: 620, backgroundColor: colors.card, borderRadius: 28, overflow: 'hidden', borderWidth: 1, borderColor: colors.line, shadowColor: colors.shadow, shadowOpacity: .2, shadowRadius: 28, shadowOffset: { width: 0, height: 14 }, elevation: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 20, paddingTop: 18, paddingBottom: 12 }, title: { fontFamily: typography.display, color: colors.ink, fontSize: 27, lineHeight: 34 }, state: { color: colors.muted, fontSize: 12 },
  icon: { minWidth: target, minHeight: target, alignItems: 'center', justifyContent: 'center' }, close: { fontSize: 27, color: colors.ink }, content: { flexShrink: 1, minHeight: 100 }, fields: { paddingHorizontal: 16, paddingVertical: 10, gap: 16 },
  planTitle: { color: colors.ink, fontFamily: typography.display, fontSize: 24, minHeight: target, paddingVertical: 4 }, item: { gap: 10, padding: 12, borderRadius: 19, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.paper },
  itemHead: { flexDirection: 'row', alignItems: 'center', gap: 10 }, itemName: { fontSize: 16, fontWeight: '600', color: colors.ink }, number: { color: colors.muted, fontSize: 20, width: 36, textAlign: 'center' }, metrics: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: 8 }, metric: { flex: 1, minWidth: 70 },
  footer: { padding: 16, paddingTop: 12, gap: 12, borderTopWidth: 1, borderColor: colors.line }, actions: { flexDirection: 'row', alignItems: 'center', gap: 10 }, composer: { flexDirection: 'row', alignItems: 'center', gap: 8 }, prompt: { flex: 1, minHeight: target, maxHeight: 100, borderRadius: 20, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 14, paddingVertical: 10, fontSize: 15, color: colors.ink, backgroundColor: colors.paper },
  send: { width: target, height: target, borderRadius: target / 2, backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center' }, sendText: { fontSize: 27, color: colors.ink }, unit: { minWidth: target, minHeight: target, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  working: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }, progress: { gap: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card, borderRadius: 24, padding: 24 }, changed: { color: colors.accent, backgroundColor: colors.soft, padding: 10, borderRadius: 12, fontSize: 13 }, confirm: { padding: 20, gap: 14 },
});

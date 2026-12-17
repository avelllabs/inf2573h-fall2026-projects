import React, { useCallback, useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { MotionPressable as Pressable } from './MotionPressable';
import Svg, { Path } from 'react-native-svg';
import * as Crypto from 'expo-crypto';
import { exerciseCatalog, findExercise, type Exercise } from '../../../shared/exercises';
import { workoutEnergyReferences, type WorkoutExercise, type WorkoutSet } from '../../../shared/workout';
import { nextWorkoutLoadTarget, proposeWorkoutLoadAdjustment, workoutSetSnapshot, restoreWorkoutSet, swapWorkoutExercise, timedByDefault, type WorkoutLoadAdjustment, type WorkoutSessionDraft } from '../lib/workout-engine';
import type { WorkoutFeedback, WorkoutFeedbackInput } from '../../../shared/workout-feedback';
import { useOptionalWorkout } from '../lib/workout-context';
import { energyRange, exerciseMets, noteFeel, noteWithFeel, workoutFeelLabel, workoutFeels } from '../lib/training-types';
import { useAppleDesign } from '../lib/apple-design';
import { useI18n } from '../lib/i18n';
import { useAppTheme, useThemeStyles, type AppColors } from '../theme';
import { ExerciseCatalog, kcalRangeText } from './ExerciseCatalog';
import { ExerciseThumbnail } from './ExerciseThumbnail';
import { MovementGuideModal } from './MovementGuideModal';
import { Button, Message } from './ui';
import { displayLoad, storedLoad, maximumLoad, type LoadUnit } from '../lib/workout-defaults';
import { WorkoutLoadSetup } from './WorkoutLoadSetup';
import { exerciseLoadDescription, loadBasisLabel } from '../lib/workout-load-presentation';

export type WorkoutSessionScreenProps = {
  session: WorkoutSessionDraft;
  elapsedSeconds: number;
  restRemainingSeconds: number;
  estimatedKcal: number | null;
  busy?: boolean;
  preview?: boolean;
  /** Confirmed owner preference; preview is synthetic and never uploads body data. */
  healthStorageAllowed?: boolean;
  error?: string | null;
  onUpdateSet: (exerciseId: string, setId: string, patch: Partial<WorkoutSet>) => void;
  onFeedback?: (exerciseRowId: string, setId: string, feedback: WorkoutFeedback) => Promise<boolean>;
  onConfirmLoadAdjustment?: (proposal: WorkoutLoadAdjustment) => boolean;
  pendingFeedback?: { input: WorkoutFeedbackInput }[];
  feedbackBusy?: boolean;
  feedbackReady?: boolean;
  onToggleSet: (exerciseId: string, setId: string) => void;
  onAddSet: (exerciseId: string, kind: WorkoutSet['kind']) => void;
  onRemoveSet: (exerciseId: string, setId: string) => void;
  /** Undo for a deleted set. Defaults to the workout context when the host does not pass it. */
  onRestoreSet?: (exerciseId: string, set: WorkoutSet, index: number, energyReferenceId: string | null) => void;
  /** Swap move for this session only. Defaults to the workout context when the host does not pass it. */
  onSwapExercise?: (exerciseId: string, replacement: Exercise) => void;
  onCompleteExercise: (exerciseId: string) => void;
  onSelectExercise: (exerciseId: string) => void;
  onExerciseNoteChange: (exerciseId: string, note: string) => void;
  onBodyMassChange: (value: number | null) => void;
  onEnergyReferenceChange: (exerciseId: string, referenceId: string | null) => void;
  onEnergyReferenceConfirmedChange: (value: boolean) => void;
  onSessionNoteChange: (note: string) => void;
  onAdjustRest: (seconds: number) => void;
  onSkipRest: () => void;
  onPauseResume: () => void;
  onReview: () => void;
  onResume: () => void;
  onSave: () => void;
  onDiscard: () => void;
  onMinimize: () => void;
};

function clock(seconds: number) {
  const whole = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(whole / 60);
  return `${minutes.toString().padStart(2, '0')}:${(whole % 60).toString().padStart(2, '0')}`;
}

function category(mode: WorkoutExercise['trainingMode'], zh: boolean) {
  const labels = {
    strength: ['Strength', '力量'],
    cardio: ['Cardio', '有氧'],
    mixed: ['Conditioning', '综合训练'],
    mobility: ['Mobility', '柔韧恢复'],
  };
  return labels[mode][zh ? 1 : 0];
}

function SmallButton({ title, label, onPress, disabled = false, selected, danger = false }: {
  title: string; label?: string; onPress: () => void; disabled?: boolean; selected?: boolean; danger?: boolean;
}) {
  const { colors } = useAppTheme();
  const ui = useThemeStyles(createUiStyles);
  return <Pressable accessibilityRole="button" accessibilityLabel={label ?? title} accessibilityState={{ disabled, ...(selected !== undefined ? { selected } : {}) }}
    aria-disabled={disabled} {...(Platform.OS === 'web' && selected !== undefined ? { 'aria-pressed': selected } : {})} disabled={disabled} onPress={onPress}
    android_ripple={{ color: colors.line }} style={[ui.smallButton, selected && ui.selectedButton, disabled && ui.disabled]}>
    <Text style={[ui.smallButtonText, selected && ui.selectedText, danger && { color: colors.error }]}>{title}</Text>
  </Pressable>;
}

/** Keeps harmless intermediate decimal text local; only numbers/null enter the saved draft. */
type FieldValidation = { invalidKeys: Record<string, true>; report: (key: string, valid: boolean) => void };

function NumberInput({ label, value, onChange, disabled, integer = false, compact = false, min, max, validationKey, report, placeholder = '—' }: {
  label: string; value: number | null; onChange: (value: number | null) => void; disabled?: boolean; integer?: boolean; compact?: boolean;
  min: number; max: number; validationKey: string; report: FieldValidation['report']; placeholder?: string;
}) {
  const ui = useThemeStyles(createUiStyles);
  const [buffer, setBuffer] = useState({ sourceValue: value, text: value === null ? '' : String(value), invalid: false });
  const text = buffer.sourceValue === value ? buffer.text : value === null ? '' : String(value);
  const invalid = buffer.sourceValue === value && buffer.invalid;
  useEffect(() => () => report(validationKey, true), [report, validationKey]);
  return <View style={ui.numberField}>
    {!compact && <Text style={ui.inputLabel}>{label}</Text>}
    <TextInput accessibilityLabel={label} value={text} editable={!disabled} aria-disabled={disabled} aria-invalid={invalid}
      selectTextOnFocus keyboardType={integer ? 'number-pad' : 'decimal-pad'} inputMode={integer ? 'numeric' : 'decimal'}
      maxLength={integer ? 6 : 7} placeholder={placeholder} placeholderTextColor={ui.placeholder.color}
      onChangeText={next => {
        const normalized = next.replace(',', '.');
        if (!(integer ? /^\d*$/ : /^\d*(?:\.\d{0,2})?$/).test(normalized)) return;
        const number = normalized === '' || normalized === '.' ? null : Number(normalized);
        const invalid = number !== null && (number < min || number > max);
        setBuffer({ sourceValue: invalid ? value : number, text: normalized, invalid });
        report(validationKey, !invalid);
        if (!invalid) onChange(number);
      }}
      style={[ui.numberInput, disabled && ui.disabled]} />
    {invalid && <Text style={ui.inputError} accessibilityLiveRegion="polite">{min}–{max}</Text>}
  </View>;
}

function TrashIcon({ color }: { color: string }) {
  return <Svg width={18} height={18} viewBox="0 0 24 24" fill="none"><Path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" /></Svg>;
}

function SetRow({ exercise, set, unit, userId, number, timedDefault, busy, onUpdate, onToggle, onRemove, validation, feedbackProps }: {
  exercise: WorkoutExercise; set: WorkoutSet; unit: LoadUnit; userId: string; number: number; timedDefault: boolean; busy: boolean;
  onUpdate: (patch: Partial<WorkoutSet>) => void; onToggle: () => void; onRemove: () => void;
  validation: FieldValidation;
  feedbackProps: WorkoutSessionScreenProps;
}) {
  const { t, language } = useI18n();
  const workout = useOptionalWorkout();
  const { colors, styles } = useAppTheme();
  const ui = useThemeStyles(createUiStyles);
  const [options, setOptions] = useState(false);
  const [timedFallback, setTimed] = useState(set.durationSeconds !== null || (set.reps === null && timedDefault));
  const timed = set.durationSeconds !== null ? true : set.reps !== null ? false : timedFallback;
  const entry = exercise.exerciseId && exercise.catalogVersion ? findExercise(exercise.exerciseId, exercise.catalogVersion) : undefined;
  const nonKg = set.weightKg === null && !set.load && (entry?.trainingMode === 'cardio' || entry?.equipmentIds.includes('resistance_band'));
  // Warm-ups show W; working sets are numbered on their own, so numbers re-flow after a delete.
  const label = set.kind === 'warmup' ? t(`Warm-up set ${number}`, `第 ${number} 组热身`) : t(`Set ${number}`, `第 ${number} 组`);
  const deleteBlocked = busy || set.completed || exercise.sets.length <= 1;
  const fieldPrefix = `${exercise.id}:${set.id}:`;
  const invalidSet = Object.keys(validation.invalidKeys).some(key => key.startsWith(fieldPrefix));
  return <View style={[ui.setBlock, set.completed && ui.completedBlock]}>
    <View style={ui.setRow}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${set.kind === 'warmup' ? t('Warm-up', '热身组') : t('Working', '正式组')}. ${t('Set options', '组设置')}`}
        accessibilityState={{ expanded: options, disabled: busy }} aria-expanded={options} disabled={busy}
        onPress={() => setOptions(value => !value)} style={[ui.setBadge, set.kind === 'warmup' && ui.warmupBadge]}>
        <Text style={[ui.setBadgeText, set.kind === 'warmup' && { color: colors.warning }]}>{set.kind === 'warmup' ? 'W' : number}</Text>
        <Text style={ui.badgeChevron}>⌄</Text>
      </Pressable>
      {timed ? <><NumberInput compact label={`${label} · ${t('seconds', '秒')}`} value={set.durationSeconds} integer disabled={busy || set.completed} min={1} max={14400} validationKey={`${fieldPrefix}duration`} report={validation.report}
        onChange={durationSeconds => onUpdate({ durationSeconds, reps: null, weightKg: null })} /><Text style={styles.footnote}>{t('sec', '秒')}</Text></> : <>
        {nonKg ? <Text style={[styles.footnote, { flex: 1 }]}>{t('See guidance', '见阻力说明')}</Text> : <NumberInput key={unit} compact placeholder={t('Not set', '未设置')} label={`${label} · ${unit}${set.load ? ' ' + loadBasisLabel(set.load.basis, language) : t('; confirm weight meaning', '；请确认重量口径')}`} value={displayLoad(set.weightKg, unit)} disabled={busy || set.completed} min={0} max={maximumLoad(unit)} validationKey={`${fieldPrefix}weight`} report={validation.report} onChange={value => onUpdate({ weightKg: storedLoad(value, unit) })} />}
        <NumberInput compact label={`${label} · ${t('reps', '次数')}`} value={set.reps} integer disabled={busy || set.completed} min={1} max={100} validationKey={`${fieldPrefix}reps`} report={validation.report} onChange={reps => onUpdate({ reps, durationSeconds: null })} />
      </>}
      <Pressable accessibilityRole="checkbox" accessibilityLabel={`${label} · ${t('completed', '已完成')}`}
        accessibilityState={{ checked: set.completed, disabled: busy || invalidSet }} aria-checked={set.completed} aria-disabled={busy || invalidSet}
        disabled={busy || invalidSet} onPress={onToggle} android_ripple={{ color: colors.line }} style={[ui.check, set.completed && ui.checkDone, invalidSet && ui.disabled]}>
        <Text style={[ui.checkText, set.completed && ui.checkTextDone]}>{set.completed ? '✓' : '○'}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={t(`Delete ${label}`, `删除${label}`)}
        accessibilityHint={set.completed ? t('Uncheck this set before deleting it.', '取消完成标记后才能删除。') : exercise.sets.length <= 1 ? t('Each exercise keeps at least one set.', '每个动作至少保留一组。') : t('You can undo for 5 seconds.', '5 秒内可以撤销。')}
        accessibilityState={{ disabled: deleteBlocked }} aria-disabled={deleteBlocked} disabled={deleteBlocked} onPress={onRemove}
        android_ripple={{ color: colors.line, borderless: true }} style={[ui.trash, deleteBlocked && ui.disabled]}>
        <TrashIcon color={colors.error} />
      </Pressable>
    </View>
    {!timed && (nonKg ? <Text style={styles.footnote}>{exerciseLoadDescription(null, null, entry, language)}</Text> : <WorkoutLoadSetup weightKg={set.weightKg} load={set.load} equipmentIds={entry?.equipmentIds ?? []} entry={entry} unit={unit} disabled={busy || set.completed}
      userId={userId} history={set.kind === 'working' ? workout?.loadHistory ?? [] : []} exerciseId={exercise.exerciseId} catalogVersion={exercise.catalogVersion}
      onConfirm={load => onUpdate({ load })} onUseHistory={(weightKg, load) => onUpdate({ weightKg, load })} />)}
    {feedbackProps.onFeedback && <SetFeedbackControls exercise={exercise} set={set} unit={unit} props={feedbackProps} validation={validation} />}
    {options && <View style={ui.setOptions}>
      <View style={ui.wrap}>
        <SmallButton title={t('Working', '正式组')} selected={set.kind === 'working'} disabled={busy || set.completed} onPress={() => onUpdate({ kind: 'working' })} />
        <SmallButton title={t('Warm-up', '热身组')} selected={set.kind === 'warmup'} disabled={busy || set.completed} onPress={() => onUpdate({ kind: 'warmup' })} />
      </View>
      <View style={ui.wrap}>
        <SmallButton title={t(`Reps + ${unit}`, `次数 + ${unit}`)} selected={!timed} disabled={busy || set.completed} onPress={() => { setTimed(false); onUpdate({ reps: 8, weightKg: null, durationSeconds: null }); }} />
        <SmallButton title={t('Timed set', '计时组')} selected={timed} disabled={busy || set.completed} onPress={() => { setTimed(true); onUpdate({ reps: null, weightKg: null, durationSeconds: 30 }); }} />
      </View>
      <NumberInput label={t('Rest after this set (seconds)', '本组后休息（秒）')} value={set.restSeconds} integer disabled={busy || set.completed} min={0} max={600} validationKey={`${fieldPrefix}rest`} report={validation.report} onChange={restSeconds => onUpdate({ restSeconds: restSeconds ?? 0 })} />
      <Text style={styles.footnote}>{set.completed ? t('Uncheck this set to edit or delete it.', '取消本组完成标记后可修改或删除。') : t('Rest: 0–600 seconds. Timed sets: 1–14,400 seconds. External load: 0–500 kg.', '休息 0–600 秒，计时组 1–14,400 秒，外部负重 0–500 kg。')}</Text>
    </View>}
  </View>;
}

const feedbackLabels: Record<WorkoutFeedback, string> = { too_light: 'Too easy', about_right: 'About right', too_heavy: 'Too intense', pain: 'Pain' };
function SetFeedbackControls({ exercise, set, unit, props, validation }: { exercise: WorkoutExercise; set: WorkoutSet; unit: LoadUnit; props: WorkoutSessionScreenProps; validation: FieldValidation }) {
  const { styles } = useAppTheme(), ui = useThemeStyles(createUiStyles);
  const [open, setOpen] = useState(false), [sending, setSending] = useState(false);
  const [choice, setChoice] = useState<WorkoutFeedback | null>(null), [message, setMessage] = useState('');
  const [weight, setWeight] = useState<number | null>(null), [offered, setProposal] = useState<WorkoutLoadAdjustment | null>(null);
  const pending = props.pendingFeedback?.find(row => row.input.sessionId === props.session.id && row.input.exerciseRowId === exercise.id && row.input.setId === set.id);
  const pain = choice === 'pain' || exercise.sets.some(row => row.feedback === 'pain') || props.pendingFeedback?.some(row => row.input.sessionId === props.session.id && row.input.exerciseRowId === exercise.id && row.input.feedback === 'pain');
  const target = nextWorkoutLoadTarget(props.session, exercise.id, set.id);
  const sourceSnapshot = workoutSetSnapshot(set), targetSnapshot = target ? workoutSetSnapshot(target) : null;
  const proposal = offered && offered.sessionId === props.session.id && offered.userId === props.session.userId && offered.sourceSnapshot === sourceSnapshot && offered.targetSnapshot === targetSnapshot && offered.targetSetId === target?.id && props.session.status !== 'review' && !props.session.submissionPending ? offered : null;
  const disabled = Boolean(props.busy || props.feedbackBusy || props.feedbackReady === false || sending || props.session.status === 'review' || props.session.submissionPending);
  async function saveFeedback(value: WorkoutFeedback) {
    if (disabled || !props.onFeedback) return;
    setChoice(value); setSending(true); setMessage(''); setProposal(null);
    try { const saved = await props.onFeedback(exercise.id, set.id, value); setMessage(saved ? props.preview ? 'Sample feedback kept in this preview only.' : 'Feedback saved.' : 'Feedback is not confirmed saved. Retry the waiting feedback below.'); }
    catch { setMessage('Feedback is not confirmed saved. Retry before relying on it in a future plan.'); }
    finally { setSending(false); }
  }
  const canAdjust = target && !pain && !pending && !disabled && (!choice || choice === set.feedback) && props.onConfirmLoadAdjustment;
  return <View style={{ gap: 8 }}>
    <SmallButton title={open ? 'Hide set feedback' : set.feedback ? `Set feedback: ${feedbackLabels[set.feedback]}` : 'Set feedback'} selected={open} disabled={props.busy} onPress={() => setOpen(value => !value)} />
    {(open || pain) && <View style={{ gap: 8 }}>
      <Text style={styles.label}>How did this set feel?</Text>
      <View style={ui.wrap}>{(Object.keys(feedbackLabels) as WorkoutFeedback[]).map(value => <SmallButton key={value} title={feedbackLabels[value]} selected={(set.feedback ?? choice) === value}
        disabled={disabled || Boolean(pending) || (!set.completed && value !== 'pain')} onPress={() => void saveFeedback(value)} />)}</View>
      {!set.completed && <Text style={styles.footnote}>Complete a set before rating its load. You can report pain without completing it.</Text>}
      {pain && <Text accessibilityLiveRegion="polite" style={styles.body}>Stop this movement. Do not use a weight adjustment to work through pain.</Text>}
      {pending && <Text style={styles.footnote}>Feedback is waiting for sync confirmation. Use Retry feedback; future plans may not include it yet.</Text>}
      {!!message && <Text accessibilityLiveRegion="polite" style={styles.footnote}>{message}</Text>}
      {canAdjust && <View style={{ gap: 8 }}>
        <Text style={styles.label}>Choose an available weight for the next working set</Text>
        <Text style={styles.footnote}>This changes one unfinished set only. Completed sets stay unchanged.</Text>
        <NumberInput key={unit} label={`Available next weight (${unit} ${loadBasisLabel(target.load!.basis)})`} value={displayLoad(weight, unit)} min={0} max={maximumLoad(unit)}
          validationKey={`${exercise.id}:${set.id}:next-weight`} report={validation.report} onChange={value => { setWeight(storedLoad(value, unit)); setProposal(null); }} />
        <SmallButton title="Review next weight" disabled={weight === null || disabled} onPress={() => {
          try { setProposal(proposeWorkoutLoadAdjustment(props.session, exercise.id, set.id, weight!)); setMessage(''); }
          catch (reason) { setProposal(null); setMessage(reason instanceof Error ? reason.message : 'Check the next weight.'); }
        }} />
        {proposal && <View style={ui.confirmBox}>
          <Text style={styles.label}>Next working set: {displayLoad(target.weightKg, unit)} → {displayLoad(proposal.weightKg, unit)} {unit} {loadBasisLabel(target.load!.basis)}</Text>
          <Text style={styles.footnote}>{target.load!.basis === 'machine_stack' ? `Confirm this setting is available on the same machine and setup: ${target.load!.equipmentInstance}.` : target.load!.basis === 'per_dumbbell' ? 'Confirm this weight is available for each dumbbell you will use; it is not the pair total.' : 'Confirm this total external weight is available, including the bar when using a barbell.'} This does not mark the set completed.</Text>
          <Button title="Confirm available weight" disabled={disabled} onPress={() => {
            const applied = props.onConfirmLoadAdjustment?.(proposal) ?? false;
            setMessage(applied ? 'Next working set updated. Record completion after performing it.' : 'Adjustment was not applied. Check the workout message before trying again.'); setProposal(null);
          }} />
          <SmallButton title="Keep current weight" onPress={() => { setProposal(null); setWeight(null); }} />
        </View>}
      </View>}
    </View>}
  </View>;
}

type SwapNote = { index: number; exerciseId: string; text: string };
function ExerciseCard({ exercise, unit, index, props, validation, onRemoveSet, onSwap, swapNote }: {
  exercise: WorkoutExercise; unit: LoadUnit; index: number; props: WorkoutSessionScreenProps; validation: FieldValidation;
  onRemoveSet: (set: WorkoutSet, index: number) => void; onSwap?: (replacement: Exercise) => void; swapNote?: string;
}) {
  const { session, busy = false } = props;
  const { language, t } = useI18n();
  const zh = language === 'zh';
  const { styles, colors } = useAppTheme();
  const ui = useThemeStyles(createUiStyles);
  const active = session.selectedExerciseId === exercise.id;
  const [expanded, setExpanded] = useState(active || index === 0 || Boolean(swapNote));
  const [guide, setGuide] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const { reducedMotion } = useAppleDesign();
  const [note, setNote] = useState(false);
  const [completePrompt, setCompletePrompt] = useState(false);
  const completed = exercise.sets.filter(set => set.completed).length;
  const allDone = completed === exercise.sets.length && completed > 0;
  const invalidExercise = Object.keys(validation.invalidKeys).some(key => key.startsWith(`${exercise.id}:`));
  const catalog = exercise.exerciseId && exercise.catalogVersion ? findExercise(exercise.exerciseId, exercise.catalogVersion) : undefined;
  const name = catalog ? (zh ? catalog.nameZh : catalog.nameEn) : exercise.name;
  const refs = workoutEnergyReferences(exercise);
  const [energyOpen, setEnergyOpen] = useState(false);
  const mixedMetrics = exercise.sets.some(set => set.durationSeconds !== null) && exercise.sets.some(set => set.reps !== null);
  const timedDefault = catalog ? timedByDefault(catalog) : exercise.trainingMode !== 'strength';
  const onlyTimed = exercise.sets.every(set => set.durationSeconds !== null || (set.reps === null && timedDefault));
  // MET only from the catalog move or the scenario the user picked; strength and mobility moves usually have none.
  const selectedReference = refs.find(ref => ref.id === exercise.energyReferenceId);
  const mets = selectedReference ? [selectedReference.met] : catalog ? exerciseMets(catalog) : [];
  const energy = energyRange(mets, 10, session.bodyMassKg);
  const lastUnfinished = exercise.sets.map((set, setIndex) => ({ set, setIndex })).filter(row => !row.set.completed).at(-1);
  const swapBlocked = completed > 0 && session.exercises.length >= 30;
  let warmups = 0, workings = 0;
  const numbers = exercise.sets.map(set => set.kind === 'warmup' ? ++warmups : ++workings);
  return <View style={[ui.exerciseCard, active && ui.activeCard]}>
    <View style={ui.exerciseHeading}><Pressable accessibilityRole="button" accessibilityLabel={catalog ? t(`View demo for ${name}`, `查看${name}动作示范`) : name} onPress={() => catalog ? setGuide(true) : setExpanded(value => !value)} style={[ui.exerciseHeading, ui.flex]}>
      {catalog ? <View style={ui.figure} accessible={false} importantForAccessibility="no-hide-descendants"><ExerciseThumbnail exerciseId={catalog.id} width={58} height={64} /></View>
        : <View style={ui.figure}><Text style={ui.exerciseNumber}>{String(index + 1).padStart(2, '0')}</Text></View>}
      <View style={ui.flex}><Text style={ui.exerciseTitle}>{name}</Text><Text style={styles.footnote}>{catalog ? t('View demo', '查看动作示范') : category(exercise.trainingMode, zh)}</Text>
        <Text style={[ui.progressText, allDone && { color: colors.success }]}>{completed}/{exercise.sets.length} {t('sets', '组')}{allDone ? '  ✓' : ''}</Text></View>
    </Pressable><Pressable accessibilityRole="button" accessibilityLabel={expanded ? t(`Collapse ${name}`, `收起${name}`) : t(`Show sets for ${name}`, `查看${name}组数`)} accessibilityState={{ expanded }} onPress={() => setExpanded(value => !value)} style={ui.smallButton}><Text style={ui.expander}>{expanded ? '−' : '+'}</Text></Pressable></View>
    {expanded && <View style={ui.exerciseContent}>
      <View style={ui.wrap}>
        {active ? <Text style={ui.progressText}>{session.status === 'paused' ? t('Movement paused', '动作已暂停') : props.restRemainingSeconds > 0 ? t('Resting', '组间休息中') : t('Current movement', '正在进行')}</Text>
          : <SmallButton title={t('Start exercise', '开始此动作')} disabled={busy} onPress={() => props.onSelectExercise(exercise.id)} />}
        <Text style={styles.footnote}>{t('Movement time', '动作计时')} {clock(exercise.activeSeconds)}</Text>
      </View>
      <View style={ui.wrap}>
        {catalog && <SmallButton title={t('View demo', '查看动作示范')} onPress={() => setGuide(true)} />}
        <SmallButton title={t('Note', '备注')} onPress={() => setNote(value => !value)} selected={note} />
      </View>
      {onSwap && <View style={ui.swapBox}>
        <SmallButton title={t('Change movement', '更换动作')} disabled={busy || swapBlocked} onPress={() => setChoosing(true)} />
        <Text style={[styles.footnote, ui.flex]}>{swapBlocked ? t('Session limit reached.', '已达本次训练动作上限。') : t('This session only. Completed sets stay.', '仅限本次，已完成组保留。')}</Text>
      </View>}
      {swapNote && <Text accessibilityLiveRegion="polite" style={ui.swapNote}>{swapNote}</Text>}
      {!catalog && <Text style={styles.footnote}>{t('This custom movement has no linked demonstration or muscle map.', '此自定义动作未关联演示或肌群图。')}</Text>}
      {Boolean(exercise.note) && !note && <Text style={styles.footnote}>{exercise.note}</Text>}
      {note && <TextInput accessibilityLabel={t('Exercise note', '动作备注')} value={exercise.note} onChangeText={text => props.onExerciseNoteChange(exercise.id, text)}
        editable={!busy} multiline maxLength={1000} placeholder={t('Equipment setup, cues…', '器械设置、动作提醒…')} placeholderTextColor={colors.muted} style={ui.noteInput} />}
      <View style={ui.tableHeader}>
        <Text style={[ui.columnLabel, ui.setColumn]}>{t('Set', '组')}</Text>
        {onlyTimed ? <Text style={[ui.columnLabel, ui.flex]}>{t('Seconds', '秒')}</Text> : <><Text style={[ui.columnLabel, ui.flex]}>{mixedMetrics ? `${unit} / ${t('sec', '秒')}` : unit}</Text><Text style={[ui.columnLabel, ui.flex]}>{t('Reps', '次数')}</Text></>}
        <Text style={[ui.columnLabel, ui.checkColumn]}>{t('Done', '完成')}</Text>
        <View style={ui.trashColumn} />
      </View>
      <View style={ui.setList}>{exercise.sets.map((set, setIndex) => <SetRow key={set.id} exercise={exercise} unit={unit} userId={session.userId} set={set} number={numbers[setIndex]} timedDefault={timedDefault} busy={busy} validation={validation}
        feedbackProps={props}
        onUpdate={patch => props.onUpdateSet(exercise.id, set.id, patch)} onToggle={() => props.onToggleSet(exercise.id, set.id)} onRemove={() => onRemoveSet(set, setIndex)} />)}</View>
      <Text style={styles.footnote}>{t(`W = warm-up · ${unit} = external load · 0 = no external load · Not set = unknown`, `W = 热身组 · ${unit} = 外部负重 · 0 = 无外部负重 · 未设置 = 未知`)}</Text>
      <View style={ui.wrap}>
        <SmallButton title={t('− Set', '− 一组')} label={t('Remove last unfinished set', '减少最后一组未完成组')} disabled={busy || exercise.sets.length <= 1 || !lastUnfinished} onPress={() => lastUnfinished && onRemoveSet(lastUnfinished.set, lastUnfinished.setIndex)} />
        <SmallButton title={t('+ Working set', '+ 正式组')} disabled={busy || exercise.sets.length >= 20} onPress={() => props.onAddSet(exercise.id, 'working')} />
        <SmallButton title={t('+ Warm-up', '+ 热身组')} disabled={busy || exercise.sets.length >= 20} onPress={() => props.onAddSet(exercise.id, 'warmup')} />
      </View>
      {!allDone && <SmallButton title={completePrompt ? t('Cancel', '取消') : t('Mark remaining sets done', '标记剩余组已完成')} disabled={busy || invalidExercise} onPress={() => setCompletePrompt(value => !value)} />}
      {completePrompt && !allDone && <View style={ui.confirmBox}>
        <Text style={styles.label}>{t(`Did you perform all ${exercise.sets.length - completed} remaining sets?`, `已实际完成剩余 ${exercise.sets.length - completed} 组吗？`)}</Text>
        <Text style={styles.footnote}>{t('Only confirm work you actually did. You can leave other sets unfinished.', '只确认实际完成的训练，也可以保留未完成组。')}</Text>
        <Button title={t('Yes, mark them done', '已完成，确认标记')} disabled={busy || invalidExercise} onPress={() => { props.onCompleteExercise(exercise.id); setCompletePrompt(false); }} />
      </View>}
      {refs.length > 0 && <>
        <SmallButton title={selectedReference ? t(`Estimate: ${selectedReference.descriptionEn}`, `估算：${selectedReference.descriptionZh ?? selectedReference.descriptionEn}`) : t('Choose calorie estimate', '选择热量估算')} selected={energyOpen} onPress={() => setEnergyOpen(value => !value)} />
        {energyOpen && <View style={ui.energyChoices}>
          {energy && <Text style={styles.footnote}>{kcalRangeText(energy, t)}</Text>}
          <Text style={styles.footnote}>{t('Choose only if the pace and effort match. The estimate uses movement time, excluding set rests and pauses.', '仅选择符合实际速度和强度的场景。估算使用动作计时，排除组间休息和暂停。')}</Text>
          {refs.map(ref => <Pressable key={ref.id} accessibilityRole="radio" accessibilityLabel={zh ? ref.descriptionZh ?? ref.descriptionEn : ref.descriptionEn}
            accessibilityState={{ checked: exercise.energyReferenceId === ref.id, disabled: busy }} aria-checked={exercise.energyReferenceId === ref.id} disabled={busy}
            onPress={() => props.onEnergyReferenceChange(exercise.id, exercise.energyReferenceId === ref.id ? null : ref.id)} style={[ui.scenario, exercise.energyReferenceId === ref.id && ui.selectedButton]}>
            <Text style={[styles.label, exercise.energyReferenceId === ref.id && ui.selectedText]}>{zh ? ref.descriptionZh ?? ref.descriptionEn : ref.descriptionEn} · {ref.met} MET</Text>
            <Text style={[styles.footnote, exercise.energyReferenceId === ref.id && ui.selectedText]}>{zh ? ref.conditionsZh ?? ref.conditionsEn : ref.conditionsEn}</Text>
          </Pressable>)}
        </View>}
      </>}
    </View>}
    {guide && catalog && <MovementGuideModal key={catalog.id} exercise={catalog} onClose={() => setGuide(false)}/>}
    <Modal visible={choosing} transparent animationType={reducedMotion ? 'none' : 'fade'} onRequestClose={() => setChoosing(false)}>
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 16, backgroundColor: colors.scrim }}>
        <View accessibilityViewIsModal onAccessibilityEscape={() => setChoosing(false)} style={{ width: '100%', maxWidth: 580, maxHeight: '90%', backgroundColor: colors.card, borderRadius: 28, overflow: 'hidden' }}>
          <View style={{ padding: 20, paddingBottom: 8, gap: 8 }}><Text accessibilityRole="header" style={styles.title}>{t('Change movement', '更换动作')}</Text><Text style={styles.footnote}>{t('Completed sets keep their original movement. New weights start blank.', '已完成组保留原动作，新动作的重量需重新填写。')}</Text></View>
          {choosing && <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingTop: 8 }}><ExerciseCatalog busy={busy} excludeIds={session.exercises.map(row => row.exerciseId)} addLabel={t('Use this movement', '使用这个动作')} onAdd={replacement => { onSwap?.(replacement); setChoosing(false); }}/></ScrollView>}
          <View style={{ padding: 20, paddingTop: 8 }}><Button title={t('Keep current movement', '保留当前动作')} secondary onPress={() => setChoosing(false)}/></View>
        </View>
      </View>
    </Modal>
  </View>;
}

export function WorkoutSessionScreen(props: WorkoutSessionScreenProps) {
  const { session, elapsedSeconds, restRemainingSeconds, estimatedKcal, busy = false, error } = props;
  const { t, language } = useI18n();
  const zh = language === 'zh';
  const { colors, styles } = useAppTheme();
  const ui = useThemeStyles(createUiStyles);
  const { reducedMotion } = useAppleDesign();
  const workout = useOptionalWorkout();
  const [energyOpen, setEnergyOpen] = useState(false);
  const [discard, setDiscard] = useState(false);
  const [unit, setUnit] = useState<LoadUnit>('kg');
  const restoreSet = props.onRestoreSet ?? (workout ? (exerciseId: string, set: WorkoutSet, index: number, energyReferenceId: string | null) => workout.update((draft, now) => restoreWorkoutSet(draft, exerciseId, set, index, now, energyReferenceId)) : undefined);
  const swapExercise = props.onSwapExercise ?? (workout ? (exerciseId: string, replacement: Exercise) => workout.update((draft, now) => swapWorkoutExercise(draft, exerciseId, replacement, exerciseCatalog.catalogVersion, zh ? replacement.nameZh : replacement.nameEn, now, Crypto.randomUUID)) : undefined);
  // A deleted set stays recoverable for 5 seconds; after that it is simply absent from the saved session.
  const [removed, setRemoved] = useState<{ exerciseId: string; set: WorkoutSet; index: number; energyReferenceId: string | null } | null>(null);
  const [swapNote, setSwapNote] = useState<SwapNote | null>(null);
  const [undoOpacity] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (!removed) return;
    // A newer delete replaces this one and restarts the 5 seconds through the cleanup.
    const timer = setTimeout(() => setRemoved(null), 5000);
    return () => clearTimeout(timer);
  }, [removed]);
  const undoVisible = Boolean(removed && restoreSet && session.status !== 'review' && session.exercises.some(row => row.id === removed.exerciseId && !row.sets.some(set => set.id === removed.set.id)));
  useEffect(() => {
    if (!undoVisible) return;
    if (reducedMotion) undoOpacity.setValue(1);
    else { undoOpacity.setValue(0); Animated.timing(undoOpacity, { toValue: 1, duration: 200, useNativeDriver: Platform.OS !== 'web' }).start(); }
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(t('Set deleted. Undo is available for 5 seconds.', '已删除一组，5 秒内可撤销。'));
  }, [undoVisible, reducedMotion, undoOpacity, t]);
  const removeSet = (exercise: WorkoutExercise, set: WorkoutSet, index: number) => {
    if (set.completed || exercise.sets.length <= 1) return;
    props.onRemoveSet(exercise.id, set.id);
    setRemoved({ exerciseId: exercise.id, set, index, energyReferenceId: exercise.energyReferenceId });
  };
  const undoRemove = () => { if (!removed || !restoreSet) return; restoreSet(removed.exerciseId, removed.set, removed.index, removed.energyReferenceId); setRemoved(null); };
  const swap = (exercise: WorkoutExercise, index: number, replacement: Exercise) => {
    if (!swapExercise) return;
    const before = findExercise(exercise.exerciseId ?? '', exercise.catalogVersion ?? '');
    const from = before ? (zh ? before.nameZh : before.nameEn) : exercise.name;
    swapExercise(exercise.id, replacement);
    if (removed?.exerciseId === exercise.id) setRemoved(null);
    setSwapNote({ index: index + (exercise.sets.some(set => set.completed) ? 1 : 0), exerciseId: replacement.id,
      text: t(`Changed ${from} to ${replacement.nameEn} for this session. Completed sets stay with ${from}.`, `本次更换为${replacement.nameZh}，已完成组仍记录在${from}下。`) });
  };
  const [invalidKeys, setInvalidKeys] = useState<Record<string, true>>({});
  const report = useCallback((key: string, valid: boolean) => setInvalidKeys(current => {
    if (valid && !current[key] || !valid && current[key]) return current;
    if (!valid) return { ...current, [key]: true };
    const next = { ...current }; delete next[key]; return next;
  }), []);
  const invalidInput = Object.keys(invalidKeys).length > 0;
  const sets = session.exercises.flatMap(exercise => exercise.sets);
  const completed = sets.filter(set => set.completed);
  const working = completed.filter(set => set.kind === 'working');
  const volume = working.reduce((total, set) => total + (set.reps ?? 0) * (set.weightKg ?? 0), 0);
  const review = session.status === 'review';
  const currentExercise = session.exercises.find(row => row.id === session.selectedExerciseId)
    ?? session.exercises.find(row => row.sets.some(set => !set.completed)) ?? session.exercises[0];
  return <KeyboardAvoidingView style={ui.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <View style={ui.header}>
      <View style={ui.flex}><Text style={ui.title} numberOfLines={2}>{review ? t('Workout review', '训练回顾') : session.title}</Text></View>
      <SmallButton title="⌄" label={t('Minimize workout; keep session', '收起训练并保留进度')} onPress={props.onMinimize} disabled={busy} />
    </View>
    <View style={ui.summary}>
      <View style={ui.metric}><Text style={ui.metricValue}>{clock(elapsedSeconds)}</Text><Text style={ui.metricLabel}>{session.status === 'paused' ? t('Paused', '已暂停') : t('Workout time', '训练时长')}</Text></View>
      <View style={ui.metric}><Text style={ui.metricValue}>{completed.length}<Text style={ui.metricTotal}>/{sets.length}</Text></Text><Text style={ui.metricLabel}>{t('Sets done', '已完成组数')}</Text></View>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Calorie estimate settings', '热量估算设置')} accessibilityState={{ expanded: energyOpen, disabled: review }} aria-expanded={energyOpen} disabled={review} onPress={() => setEnergyOpen(value => !value)} style={ui.metric}><Text style={ui.metricValue}>{estimatedKcal === null ? '—' : `~${Math.round(estimatedKcal)}`}</Text><Text style={ui.metricLabel}>{t('kcal estimate ⓘ', '千卡估算 ⓘ')}</Text></Pressable>
    </View>
    {!review && restRemainingSeconds > 0 && <View style={ui.restBar}>
      <View style={ui.restHeading}><Text style={ui.restTitle}>{t('Rest', '组间休息')} {clock(restRemainingSeconds)}</Text><Text style={styles.footnote}>{session.status === 'paused' ? t('Paused with workout', '随训练暂停') : t('Next set, at your pace', '按自己的节奏准备下一组')}</Text></View>
      <View style={ui.wrap}><SmallButton title="−15 s" label={t('Shorten rest by 15 seconds', '休息减少 15 秒')} disabled={busy} onPress={() => props.onAdjustRest(-15)} /><SmallButton title="+15 s" label={t('Extend rest by 15 seconds', '休息增加 15 秒')} disabled={busy} onPress={() => props.onAdjustRest(15)} /><SmallButton title={t('Skip rest', '跳过休息')} disabled={busy} onPress={props.onSkipRest} /></View>
    </View>}
    <ScrollView contentContainerStyle={ui.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
      <View style={ui.wrap} accessibilityRole="radiogroup" accessibilityLabel={t('Weight unit', '重量单位')}><View style={ui.flex}><Text style={styles.label}>{review ? session.title : t('Your movements', '本次动作')}</Text></View>{(['kg', 'lbs'] as const).map(value => <SmallButton key={value} title={value} selected={unit === value} disabled={busy || invalidInput} onPress={() => setUnit(value)} />)}</View>
      {Boolean(error) && <View style={ui.errorBox}><Message text={error ?? ''} error /></View>}
      {review ? <>
        <View style={ui.reviewCard}>
          <Text style={styles.title}>{t('Your work, recorded honestly', '记录实际完成的训练')}</Text>
          <Text style={styles.body}>{t(`${working.length} working sets · ${completed.length - working.length} warm-up sets`, `${working.length} 组正式训练 · ${completed.length - working.length} 组热身`)}</Text>
          <Text style={ui.reviewVolume}>{displayLoad(volume, unit)!.toLocaleString(language === 'zh' ? 'zh-CN' : 'en-CA', { maximumFractionDigits: 1 })} <Text style={styles.label}>{t(`${unit}·reps · recorded load × reps`, `${unit}·次 · 实记负重 × 次数`)}</Text></Text>
          <Text style={styles.footnote}>{t('Completed working repetitions with recorded load only; bodyweight and timed work are excluded. Mixed or unknown weight meanings are not directly comparable. No per-hand multiplier; this is not total weight lifted.', '仅统计已完成正式组的实记负重 × 次数，不计自重与计时训练。混合或未知重量口径不能直接比较。不按每手加倍；此值不代表实际举起的总重量。')}</Text>
          {sets.length > completed.length && <Text style={styles.footnote}>{t(`${sets.length - completed.length} unfinished sets stay unfinished.`, `${sets.length - completed.length} 组保留为未完成。`)}</Text>}
        </View>
        {session.exercises.map(exercise => {
          const catalog = exercise.exerciseId && exercise.catalogVersion ? findExercise(exercise.exerciseId, exercise.catalogVersion) : undefined;
          return <View key={exercise.id} style={ui.reviewExercise}><View style={ui.flex}><Text style={styles.label}>{catalog ? (language === 'zh' ? catalog.nameZh : catalog.nameEn) : exercise.name}</Text><Text style={styles.footnote}>{exercise.sets.filter(set => set.completed).length}/{exercise.sets.length} {t('sets', '组')} · {clock(exercise.activeSeconds)} {t('movement time', '动作时间')}</Text></View><Text style={ui.progressText}>{exercise.sets.every(set => set.completed) ? '✓' : '—'}</Text></View>;
        })}
        <Text style={styles.label}>{t('How did it feel?', '这次感觉怎么样？')}</Text>
        <View accessibilityRole="radiogroup" accessibilityLabel={t('How did it feel?', '这次感觉怎么样？')} style={ui.wrap}>{workoutFeels.map(feel => {
          const selected = noteFeel(session.note) === feel;
          return <SmallButton key={feel} title={workoutFeelLabel(feel, zh)} selected={selected} disabled={busy} onPress={() => props.onSessionNoteChange(noteWithFeel(session.note, selected ? null : feel, zh))} />;
        })}</View>
        <Text style={styles.footnote}>{t('Optional. Saved in your session note for you to review. Share it with your coach when asking to adjust a plan.', '可选。保存在训练备注中，供你回顾。需要调整计划时，请把这份反馈告诉教练。')}</Text>
        <Text style={styles.label}>{t('Session note', '本次训练备注')}</Text>
        <TextInput accessibilityLabel={t('Session note', '本次训练备注')} value={session.note} onChangeText={props.onSessionNoteChange} editable={!busy} multiline maxLength={2000} placeholder={t('Anything to remember about this session?', '这次训练有什么想记下的？')} placeholderTextColor={colors.muted} style={ui.noteInput} />
        <Text style={styles.footnote}>{props.preview ? 'Save updates this sample only. Return to the workout to change sets.' : t('Save adds this session to Journal. Returning to the workout lets you change sets before saving.', '保存后加入 Journal。也可以返回训练，修改后再保存。')}</Text>
      </> : <>
        {energyOpen && <View style={ui.energySetup}>
          <Text style={styles.label}>{t('How this estimate works', '热量估算依据')}</Text>
          {props.preview || props.healthStorageAllowed ? <>
          <Text style={styles.footnote}>{session.bodyMassKg !== null ? t(`Using ${session.bodyMassKg} kg. Saved weight and age are used only with optional health storage enabled.`, `当前使用 ${session.bodyMassKg} kg。仅在开启可选健康数据保存后带入已存体重和年龄。`) : t('Weight is optional. It is saved with this workout when you confirm Save.', '体重可选，确认保存训练时会随训练记录保存。')}</Text>
          <NumberInput label={t('Body mass (kg, optional)', '体重（kg，可选）')} value={session.bodyMassKg} disabled={busy} min={20} max={400} validationKey="body-mass" report={report} onChange={props.onBodyMassChange} />
          <Pressable accessibilityRole="checkbox" accessibilityLabel={t('I am in the 19–59 reference age range', '我的年龄在 19–59 岁参考范围内')}
            accessibilityState={{ checked: session.energyReferenceConfirmed, disabled: busy }} aria-checked={session.energyReferenceConfirmed} disabled={busy}
            onPress={() => props.onEnergyReferenceConfirmedChange(!session.energyReferenceConfirmed)} style={ui.agreement}>
            <Text style={[styles.footnote, ui.flex]}>{t('I am in the 19–59 reference age range', '我的年龄在 19–59 岁参考范围内')}</Text><Text style={styles.label}>{session.energyReferenceConfirmed ? '☑' : '□'}</Text>
          </Pressable>
          </> : <><Text style={styles.footnote}>{t('Optional health storage is off. Enable it in Me → App & account → Privacy to enter weight or age-range details. You can train without these details.', '可选健康数据保存已关闭。可在“我 → 设置 → 隐私”开启后填写体重或年龄范围；无需这些信息也能训练。')}</Text>{(session.bodyMassKg !== null || session.energyReferenceConfirmed) && <Button title={t('Remove body details from this workout', '移除本次训练的身体信息')} secondary disabled={busy} onPress={() => { props.onBodyMassChange(null); props.onEnergyReferenceConfirmedChange(false); }}/>}</>}
          <Text style={styles.footnote}>{t('A supported reference is selected automatically where available. Check each movement’s named pace or effort and change it if needed. Missing references stay unestimated; this is a rough movement-time estimate, excluding rests.', '有可用参考时自动选择。请检查各动作标注的速度或强度，按实际情况调整；缺少参考时不显示虚构数值。这是动作时段的粗略估算，不含休息。')}</Text>
        </View>}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} keyboardShouldPersistTaps="handled">
          {session.exercises.map((exercise, index) => <SmallButton key={exercise.id} title={`${index + 1}${exercise.sets.every(set => set.completed) ? ' ✓' : ''}`} label={t(`Open ${exercise.name}`, `打开${exercise.name}`)} selected={currentExercise?.id === exercise.id} disabled={busy || invalidInput} onPress={() => props.onSelectExercise(exercise.id)}/>)}
        </ScrollView>
        {session.exercises.map((exercise, index) => exercise.id === currentExercise?.id && <ExerciseCard key={exercise.id} unit={unit} exercise={exercise} index={index} props={props} validation={{ invalidKeys, report }}
          onRemoveSet={(set, setIndex) => removeSet(exercise, set, setIndex)} onSwap={swapExercise ? replacement => swap(exercise, index, replacement) : undefined}
          swapNote={swapNote?.index === index && swapNote.exerciseId === exercise.exerciseId ? swapNote.text : undefined} />)}
        <Text style={styles.footnote}>{t('Tap a set checkmark after you finish it. Select the movement you are doing to track its time; pause if you step away.', '实际完成一组后再勾选。选择当前动作记录时长，离开训练时请暂停。')}</Text>
      </>}
      <SmallButton title={discard ? t('Keep this workout', '保留本次训练') : t('Discard workout', '放弃本次训练')} danger={!discard} disabled={busy} onPress={() => setDiscard(value => !value)} />
      {discard && <View style={ui.discardBox}><Text style={styles.label}>{t('Discard this session and its set progress?', '放弃本次训练和已标记的组？')}</Text><Text style={styles.footnote}>{t('Your saved routine stays available.', '已保存的训练模板仍然保留。')}</Text><SmallButton title={t('Yes, discard session', '确认放弃本次训练')} danger disabled={busy} onPress={props.onDiscard} /></View>}
    </ScrollView>
    {undoVisible && <Animated.View accessibilityLiveRegion="polite" style={[ui.undoBar, { opacity: undoOpacity }]}>
      <Text style={ui.undoText}>{t('Set deleted', '已删除一组')}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Undo delete set', '撤销删除这一组')} disabled={busy} onPress={undoRemove} style={ui.undoButton}><Text style={ui.undoButtonText}>{t('Undo', '撤销')}</Text></Pressable>
    </Animated.View>}
    <View style={ui.footer}>
      <View style={ui.footerButton}><Button title={review ? t('Back to workout', '返回训练') : session.status === 'paused' ? t('Resume', '继续') : t('Pause', '暂停')} secondary disabled={busy} onPress={review ? props.onResume : props.onPauseResume} /></View>
      <View style={ui.footerButton}><Button title={busy ? t('Saving…', '保存中…') : invalidInput ? t('Check values', '检查数值') : review ? t('Save workout', '保存训练') : t('Finish', '结束训练')} disabled={busy || invalidInput || (review && completed.length === 0)} onPress={review ? props.onSave : props.onReview} /></View>
    </View>
  </KeyboardAvoidingView>;
}

const createUiStyles = (colors: AppColors, target: number) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper }, flex: { flex: 1, minWidth: 0 }, disabled: { opacity: 0.45 },
  header: { paddingHorizontal: 18, paddingTop: 10, paddingBottom: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
  eyebrow: { color: colors.muted, fontSize: 13, lineHeight: 19, fontWeight: '400', marginBottom: 4 }, title: { color: colors.ink, fontSize: 21, lineHeight: 27, fontWeight: '700' },
  summary: { flexDirection: 'row', marginHorizontal: 18, borderRadius: 20, backgroundColor: colors.surfaceContainer, paddingVertical: 18, marginBottom: 16 },
  metric: { flex: 1, alignItems: 'center', paddingHorizontal: 4 }, metricValue: { fontSize: 28, fontWeight: '500', color: colors.ink, fontVariant: ['tabular-nums'] }, metricTotal: { fontSize: 14, fontWeight: '500' }, metricLabel: { color: colors.muted, fontSize: 12, lineHeight: 17, textAlign: 'center', marginTop: 5 },
  content: { padding: 18, paddingTop: 0, gap: 14, width: '100%', maxWidth: 720, alignSelf: 'center', paddingBottom: 26 },
  smallButton: { minHeight: target, minWidth: target, paddingHorizontal: 12, paddingVertical: 10, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: colors.soft }, smallButtonText: { color: colors.ink, fontSize: 12, fontWeight: '600', textAlign: 'center', lineHeight: 17 }, selectedButton: { backgroundColor: colors.accentContainer, borderColor: colors.accent }, selectedText: { color: colors.onAccentContainer },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, alignItems: 'center' },
  restBar: { marginHorizontal: 18, marginBottom: 12, borderRadius: 18, padding: 12, gap: 9, backgroundColor: colors.warningSoft }, restHeading: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 6 }, restTitle: { fontSize: 17, fontWeight: '700', color: colors.warning, fontVariant: ['tabular-nums'] },
  exerciseCard: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, borderRadius: 22, padding: 14 }, activeCard: { borderColor: colors.accent, borderWidth: 2, padding: 13 }, exerciseHeading: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: target }, exerciseTitle: { color: colors.ink, fontSize: 16, lineHeight: 22, fontWeight: '700' }, exerciseNumber: { color: colors.accent, fontSize: 18, fontWeight: '600' }, expander: { color: colors.muted, fontSize: 20, paddingHorizontal: 3 }, figure: { width: 52, height: 56, borderRadius: 12, overflow: 'hidden', backgroundColor: colors.soft, justifyContent: 'center', alignItems: 'center' }, progressText: { color: colors.accent, fontSize: 12, fontWeight: '700', marginTop: 2 }, exerciseContent: { gap: 12, marginTop: 14 },
  tableHeader: { flexDirection: 'row', alignItems: 'center', gap: 7 }, columnLabel: { color: colors.muted, textAlign: 'center', fontSize: 11, fontWeight: '600' }, setColumn: { width: target }, checkColumn: { width: target }, trashColumn: { width: target },
  trash: { width: target, minHeight: target, alignItems: 'center', justifyContent: 'center', borderRadius: 12 },
  energyLine: { color: colors.muted, fontSize: 11, lineHeight: 16, fontWeight: '600', marginTop: 2 },
  swapBox: { flexDirection: 'row', alignItems: 'center', gap: 10 }, swapNote: { color: colors.success, backgroundColor: colors.successSoft, fontSize: 13, lineHeight: 19, fontWeight: '600', padding: 10, borderRadius: 12, overflow: 'hidden' },
  undoBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginHorizontal: 18, marginBottom: 10, paddingLeft: 16, paddingRight: 6, minHeight: 52, borderRadius: 14, backgroundColor: colors.ink },
  undoText: { color: colors.paper, fontSize: 14, fontWeight: '600', flex: 1 }, undoButton: { minHeight: target, minWidth: target, paddingHorizontal: 14, borderRadius: 10, backgroundColor: colors.paper, alignItems: 'center', justifyContent: 'center' }, undoButtonText: { color: colors.accent, fontSize: 14, fontWeight: '700' },
  setList: { gap: 6 }, setBlock: { gap: 8, padding: 0, borderRadius: 12 }, completedBlock: { backgroundColor: colors.successSoft }, setRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  setBadge: { width: target, minHeight: target, borderRadius: 12, backgroundColor: colors.soft, justifyContent: 'center', alignItems: 'center', flexDirection: 'row', gap: 4 }, warmupBadge: { backgroundColor: colors.warningSoft }, setBadgeText: { color: colors.ink, fontSize: 13, fontWeight: '700' }, badgeChevron: { color: colors.muted, fontSize: 11 },
  numberField: { flex: 1, gap: 6, minWidth: 0 }, inputLabel: { color: colors.ink, fontSize: 12, lineHeight: 18, fontWeight: '600' }, numberInput: { width: '100%', minHeight: target, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.paper, borderRadius: 12, color: colors.ink, fontSize: 16, textAlign: 'center', paddingHorizontal: 5, paddingVertical: 8, fontVariant: ['tabular-nums'] }, placeholder: { color: colors.muted },
  inputError: { color: colors.error, fontSize: 11, textAlign: 'center', lineHeight: 15 },
  check: { width: target, minHeight: target, borderRadius: 12, backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center' }, checkDone: { backgroundColor: colors.success }, checkText: { color: colors.muted, fontSize: 23, fontWeight: '600' }, checkTextDone: { color: colors.card }, setOptions: { gap: 10, padding: 10, borderWidth: 1, borderColor: colors.line, borderRadius: 14, backgroundColor: colors.paper },
  noteInput: { minHeight: 88, color: colors.ink, fontSize: 15, lineHeight: 21, backgroundColor: colors.paper, borderColor: colors.line, borderWidth: 1, borderRadius: 14, padding: 12, textAlignVertical: 'top' },
  energyHeader: { minHeight: target, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 3 }, energySetup: { gap: 12, padding: 14, borderRadius: 18, backgroundColor: colors.surfaceContainer }, agreement: { minHeight: target, flexDirection: 'row', alignItems: 'center', gap: 12 }, energyChoices: { gap: 10 }, scenario: { minHeight: target, padding: 12, gap: 5, borderRadius: 14, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.paper },
  confirmBox: { padding: 12, gap: 10, borderRadius: 15, backgroundColor: colors.soft }, discardBox: { padding: 14, gap: 10, borderRadius: 16, backgroundColor: colors.errorSoft }, errorBox: { padding: 12, borderRadius: 14, backgroundColor: colors.errorSoft },
  reviewCard: { padding: 18, gap: 14, borderRadius: 22, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line }, reviewVolume: { fontSize: 29, fontWeight: '700', color: colors.ink }, reviewExercise: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16, backgroundColor: colors.card },
  footer: { flexDirection: 'row', gap: 10, padding: 14, paddingHorizontal: 18, backgroundColor: colors.card, borderTopWidth: 1, borderTopColor: colors.line }, footerButton: { flex: 1 },
});

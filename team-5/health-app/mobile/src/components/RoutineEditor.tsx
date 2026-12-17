import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { MotionPressable as Pressable } from './MotionPressable';
import { randomUUID } from 'expo-crypto';
import { exerciseCatalog, findExercise, type Exercise, type TrainingMode } from '../../../shared/exercises';
import { validateWorkoutRoutineDraft, type WorkoutRoutine, type FinishedWorkoutSession } from '../../../shared/workout';
import { useI18n } from '../lib/i18n';
import { editorDraftToRoutine, exerciseToRoutineDraft, moveRoutineRow, newRoutineSetDraft, RoutineEditorError, routineToEditorDraft, type RoutineExerciseDraft, type RoutineSetDraft } from '../lib/routine-editor';
import { useAppTheme, useThemeStyles, type AppColors } from '../theme';
import { ExerciseCatalog, ExerciseReferenceDetails, modeLabel } from './ExerciseCatalog';
import { ExerciseMotionFigure } from './ExerciseMotionFigure';
import { Button, Card, Field } from './ui';
import { WorkoutLoadField } from './WorkoutLoadField';
import { WorkoutLoadSetup } from './WorkoutLoadSetup';
import { exerciseLoadDescription } from '../lib/workout-load-presentation';
import { loadWorkoutHistory } from '../lib/workouts-api';
import { type LoadUnit } from '../lib/workout-defaults';
import { useSession } from '../lib/session';

type Props = { initial: WorkoutRoutine; busy: boolean; onSave: (routine: WorkoutRoutine) => void; onCancel: () => void; submitLabel?: string; mode?: 'routine' | 'session' };
/** The parent keys this editor by routine ID/version; no actual session is modified here. */
export function RoutineEditor({ initial, busy, onSave, onCancel, submitLabel, mode = 'routine' }: Props) {
  const { styles } = useAppTheme();
  const ui = useThemeStyles(createUiStyles);
  const { t, language } = useI18n();
  const { session } = useSession();
  const userId = session?.user.id;
  const [draft, setDraft] = useState(() => routineToEditorDraft(initial));
  const [expanded, setExpanded] = useState<string | null>(initial.exercises[0]?.id ?? null);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [unit, setUnit] = useState<LoadUnit>('kg');
  const [history, setHistory] = useState<FinishedWorkoutSession[]>([]);
  useEffect(() => {
    if (!userId || userId !== initial.user_id) return;
    let active = true;
    void loadWorkoutHistory().then(rows => {
      if (!active) return;
      setHistory(rows.filter(row => row.user_id === userId));
    }).catch(() => { /* Manual and prescribed targets stay available offline. */ });
    return () => { active = false; };
  }, [initial.user_id, userId]);
  const saving = useRef(false);
  // An asynchronous parent owns save/retry status. Local locking prevents a same-frame double tap.
  useEffect(() => { if (!busy) saving.current = false; }, [busy]);
  function patch(id: string, update: Partial<RoutineExerciseDraft>) {
    setDraft(current => ({ ...current, exercises: current.exercises.map(exercise => exercise.id === id ? { ...exercise, ...update } : exercise) }));
    setError('');
  }
  function add(exercise?: Exercise) {
    if (draft.exercises.length >= 30 || busy) return;
    const item: RoutineExerciseDraft = exercise ? exerciseToRoutineDraft(exercise, exerciseCatalog.catalogVersion, language, randomUUID) : {
      id: randomUUID(), exerciseId: null, catalogVersion: null, name: t('Custom movement', '自定义运动'), trainingMode: 'cardio', note: '', activeSeconds: 0, energyReferenceId: null,
      sets: [newRoutineSetDraft(randomUUID(), 'duration')],
    };
    setDraft(current => ({ ...current, exercises: [...current.exercises, item] }));
    setExpanded(item.id); setCatalogOpen(false); setError('');
    setNotice(t(`${item.name} added. Set your targets below.`, `已加入${item.name}，请填写每组目标。`));
  }
  function save() {
    if (busy || saving.current) return;
    try {
      const result = editorDraftToRoutine(draft, initial);
      if (!validateWorkoutRoutineDraft({ id: result.id, title: result.title, note: result.note, exercises: result.exercises, expectedVersion: result.version })) {
        setError(t('This routine cannot be saved. Check each movement and its catalog reference, then try again.', '这份训练模板暂时无法保存，请检查各个动作及其资料引用后重试。'));
        return;
      }
      saving.current = true; onSave(result);
    } catch (cause) {
      saving.current = false;
      if (cause instanceof RoutineEditorError) {
        const where = cause.exerciseIndex === undefined ? '' : t(`Movement ${cause.exerciseIndex + 1}${cause.setIndex === undefined ? '' : `, set ${cause.setIndex + 1}`}: `, `动作 ${cause.exerciseIndex + 1}${cause.setIndex === undefined ? '' : `，第 ${cause.setIndex + 1} 组`}：`);
        const messages = {
          title: t('Give your routine a title (1–120 characters).', '请填写训练模板名称（1–120 字符）。'),
          note: t('Keep routine notes within 2,000 characters.', '训练模板备注最多 2,000 字符。'),
          exercise: t('Add 1–30 movements, each with a name and notes within 1,000 characters.', '请添加 1–30 个有名称的动作，每个动作备注不超过 1,000 字符。'),
          sets: t('Add 1–20 sets for each movement.', '每个动作需要 1–20 组。'),
          tracking: t('Choose reps or time for this set.', '请选择此组按次数还是时长记录。'),
          reps: t('Enter a whole number of reps from 1 to 100.', '次数需为 1–100 的整数。'),
          weight: t('Use 0–500 kg with up to two decimals, or leave weight blank.', '重量可留空，或填写 0–500 kg，最多两位小数。'),
          duration: t('Use minutes or m:ss, from 0:01 to 240:00.', '请输入分钟数或“分:秒”，范围 0:01 至 240:00。'),
          rest: t('Rest must be 0–600 whole seconds; 0 turns the timer off.', '休息需为 0–600 整秒；0 表示不启用计时。'),
          template: t('This contains session progress. Reopen the routine template to edit it.', '这里包含实际训练进度，请重新打开训练模板进行编辑。'),
        };
        setError(where + messages[cause.code]);
        if (cause.exerciseIndex !== undefined) setExpanded(draft.exercises[cause.exerciseIndex]?.id ?? null);
      } else setError(t('Could not prepare this routine. Your edits are still here.', '暂时无法整理这份训练模板，你的修改仍保留。'));
    }
  }
  const setCount = draft.exercises.reduce((count, exercise) => count + exercise.sets.length, 0);
  return <Card>
    <View style={{ gap: 6 }}><Text style={styles.title}>{mode === 'session' ? t('Review your workout', '检查本次训练') : initial.version ? t('Edit your routine', '编辑训练模板') : t('Build a routine', '创建训练模板')}</Text><Text style={styles.footnote}>{mode === 'session' ? t('Check the movements and targets for this session. Fill in any missing reps or time.', '检查本次训练的动作和目标，补全未设置的次数或时长。') : t('Save the setup once. Record what you actually do when you start a workout.', '保存常用安排，每次开始训练时再记录实际完成的内容。')}</Text></View>
    <Field label={mode === 'session' ? t('Workout name', '本次训练名称') : t('Routine name', '训练模板名称')} value={draft.title} onChangeText={title => { setDraft(current => ({ ...current, title })); setError(''); }} disabled={busy} />
    <View style={ui.summary}><Text style={styles.label}>{t(`${draft.exercises.length} movements · ${setCount} sets`, `${draft.exercises.length} 个动作 · ${setCount} 组`)}</Text><Text style={styles.footnote}>{t('Warm-ups included', '含热身组')}</Text></View>
    {notice ? <Text accessibilityLiveRegion="polite" style={styles.footnote}>{notice}</Text> : null}
    {!draft.exercises.length && <View style={ui.empty}><Text style={styles.label}>{t('Start with a movement', '从一个动作开始')}</Text><Text style={styles.footnote}>{t('Choose from the library for demonstrations, muscle maps and technique cues.', '从动作库选择，训练时即可查看演示、肌群图和动作要点。')}</Text></View>}
    <View style={ui.wrap} accessibilityRole="radiogroup" accessibilityLabel={t('Weight unit', '重量单位')}>{(['kg', 'lbs'] as const).map(value => <Choice key={value} title={value} selected={unit === value} disabled={busy} onPress={() => setUnit(value)} />)}<Text style={styles.footnote}>{t('Previous completed loads are optional suggestions. Targets change only when you choose.', '上次实际完成重量仅供选择，目标只在你明确选择时更改。')}</Text></View>
    {draft.exercises.map((exercise, index) => <RoutineMovement key={exercise.id} unit={unit} history={history} userId={userId ?? ''} exercise={exercise} index={index} total={draft.exercises.length} busy={busy} expanded={expanded === exercise.id} onToggle={() => setExpanded(current => current === exercise.id ? null : exercise.id)} onChange={update => patch(exercise.id, update)} onMove={direction => setDraft(current => ({ ...current, exercises: moveRoutineRow(current.exercises, index, direction) }))} onRemove={() => {
      setDraft(current => ({ ...current, exercises: current.exercises.filter(item => item.id !== exercise.id) }));
      setNotice(t(`${exercise.name} removed from this draft.`, `已从草稿移除${exercise.name}。`)); setError('');
    }} />)}
    {!catalogOpen && <Button title={t('+ Add movement', '+ 添加动作')} secondary disabled={busy || draft.exercises.length >= 30} onPress={() => { setCatalogOpen(true); setExpanded(null); }} />}
    {catalogOpen && <ExerciseCatalog addLabel={t('Add movement', '添加动作')} busy={busy || draft.exercises.length >= 30} onAdd={add} onClose={() => setCatalogOpen(false)} />}
    <TextAction title={t('+ Custom movement', '+ 自定义运动')} disabled={busy || draft.exercises.length >= 30} onPress={() => add()} />
    <Field label={mode === 'session' ? t('Workout notes (optional)', '本次训练备注（可选）') : t('Routine notes (optional)', '训练模板备注（可选）')} value={draft.note} onChangeText={note => { setDraft(current => ({ ...current, note })); setError(''); }} multiline disabled={busy} />
    {error ? <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={ui.error}>{error}</Text> : null}
    <Text style={styles.footnote}>{mode === 'session' ? t('Start opens a live workout with these targets. Mark your sets complete as you go.', '开始后会按这些目标进入实时训练，运动过程中再逐组标记完成。') : t('Saving updates this reusable template. It does not mark any exercise or set complete.', '保存只更新可重复使用的训练模板，不会把动作或组标记为实际完成。')}</Text>
    <Button title={busy ? mode === 'session' ? t('Starting…', '开始中…') : t('Saving…', '保存中…') : submitLabel ?? (mode === 'session' ? t('Start workout', '开始训练') : t('Save routine', '保存训练模板'))} disabled={busy} onPress={save} />
    <Button title={t('Cancel', '取消')} secondary disabled={busy} onPress={onCancel} />
  </Card>;
}

function RoutineMovement({ exercise, unit, history, userId, index, total, busy, expanded, onToggle, onChange, onMove, onRemove }: {
  exercise: RoutineExerciseDraft; unit: LoadUnit; history: FinishedWorkoutSession[]; userId: string; index: number; total: number; busy: boolean; expanded: boolean; onToggle: () => void;
  onChange: (update: Partial<RoutineExerciseDraft>) => void; onMove: (direction: -1 | 1) => void; onRemove: () => void;
}) {
  const { styles } = useAppTheme();
  const ui = useThemeStyles(createUiStyles);
  const { t, language } = useI18n();
  const [guideOpen, setGuideOpen] = useState(false);
  const [rest, setRest] = useState(exercise.sets[0]?.restSeconds ?? '0');
  const [restError, setRestError] = useState(false);
  const entry = exercise.exerciseId && exercise.catalogVersion ? findExercise(exercise.exerciseId, exercise.catalogVersion) : undefined;
  const warmups = exercise.sets.filter(set => set.kind === 'warmup').length;
  const working = exercise.sets.length - warmups;
  function setPatch(id: string, update: Partial<RoutineSetDraft>) { onChange({ sets: exercise.sets.map(set => set.id === id ? { ...set, ...update,
    ...(update.weightKg !== undefined && update.load === undefined && set.load !== undefined ? { load: null } : {}) } : set) }); }
  function addSet(tracking: 'reps' | 'duration') {
    if (exercise.sets.length >= 20) return;
    const previousRest = exercise.sets[exercise.sets.length - 1]?.restSeconds ?? '0';
    onChange({ sets: [...exercise.sets, newRoutineSetDraft(randomUUID(), tracking, previousRest)] });
  }
  function applyRest() {
    if (!/^\d+$/.test(rest.trim()) || Number(rest) > 600) { setRestError(true); return; }
    onChange({ sets: exercise.sets.map(set => ({ ...set, restSeconds: rest.trim() })) }); setRestError(false);
  }
  return <View style={ui.movement}>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded, disabled: busy }} aria-expanded={expanded} disabled={busy} onPress={onToggle} style={ui.movementHeading}>
      {entry ? <View style={ui.thumbnail} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><ExerciseMotionFigure exerciseId={entry.id} progress={0.5} height={54} /></View> : <View style={ui.thumbnail}><Text style={ui.movementNumber}>{String(index + 1).padStart(2, '0')}</Text></View>}
      <View style={{ flex: 1, gap: 4 }}><Text style={ui.movementTitle}>{exercise.name}</Text><Text style={styles.footnote}>{modeLabel(exercise.trainingMode, language === 'zh')} · {t(`${working} working`, `${working} 正式`)}{warmups ? t(` + ${warmups} warm-up`, ` + ${warmups} 热身`) : ''}</Text></View><Text style={styles.title}>{expanded ? '−' : '+'}</Text>
    </Pressable>
    {expanded && <View style={{ gap: 14 }}>
      {!exercise.exerciseId && <><Field label={t('Movement name', '运动名称')} value={exercise.name} onChangeText={name => onChange({ name })} disabled={busy} /><View style={ui.wrap} accessibilityRole="radiogroup" accessibilityLabel={t('Movement type', '运动类型')}>{(['strength', 'cardio', 'mobility', 'mixed'] as TrainingMode[]).map(mode => <Choice key={mode} title={modeLabel(mode, language === 'zh')} selected={exercise.trainingMode === mode} disabled={busy} onPress={() => onChange({ trainingMode: mode })} />)}</View></>}
      <Text style={styles.footnote}>{exercise.trainingMode === 'strength' ? t('Strength · anaerobic emphasis', '力量训练 · 偏无氧供能') : exercise.trainingMode === 'cardio' ? t('Cardio · aerobic emphasis', '有氧训练 · 偏有氧供能') : exercise.trainingMode === 'mixed' ? t('Mixed training · aerobic and anaerobic', '综合训练 · 有氧与无氧结合') : t('Mobility · range and control', '活动度训练 · 活动范围与控制')}</Text>
      {entry && <><TextAction title={guideOpen ? t('Hide demonstration & muscles', '收起演示与肌群') : t('View demonstration & muscles', '查看演示与肌群')} disabled={busy} expanded={guideOpen} onPress={() => setGuideOpen(value => !value)} />{guideOpen && <ExerciseReferenceDetails exercise={entry} />}</>}
      {exercise.exerciseId && !entry && <Text style={styles.footnote}>{t('This catalog edition is unavailable. Its saved name, reference and targets are preserved.', '此资料版本暂不可用，已保存的名称、引用和目标仍保留。')}</Text>}
      <View style={ui.restSetting}><View style={{ flex: 1, minWidth: 100 }}><SmallField label={t('Rest for all sets (s)', '统一组间休息（秒）')} value={rest} disabled={busy} onChange={value => { setRest(value); setRestError(false); }} /></View><TextAction title={t('Apply', '应用')} disabled={busy} onPress={applyRest} /></View>
      {restError ? <Text accessibilityRole="alert" style={ui.error}>{t('Use 0–600 whole seconds.', '请填写 0–600 的整秒。')}</Text> : <Text style={styles.footnote}>{t('Apply to all sets, or edit individual rests below. 0 = off.', '可统一应用，也可逐组修改；0 表示关闭休息计时。')}</Text>}
      {exercise.sets.map((set, setIndex) => <SetEditor key={set.id} unit={unit} history={history} userId={userId} exercise={exercise} entry={entry} set={set} index={setIndex} total={exercise.sets.length} busy={busy} onChange={update => setPatch(set.id, update)} onRemove={() => onChange({ sets: exercise.sets.filter(item => item.id !== set.id) })} onMove={direction => onChange({ sets: moveRoutineRow(exercise.sets, setIndex, direction) })} />)}
      <View style={ui.wrap}><TextAction title={t('+ Rep set', '+ 次数组')} disabled={busy || exercise.sets.length >= 20} onPress={() => addSet('reps')} /><TextAction title={t('+ Timed set', '+ 计时组')} disabled={busy || exercise.sets.length >= 20} onPress={() => addSet('duration')} /></View>
      <Text style={styles.footnote}>{t('Weight is optional: Not set means unknown; 0 means no external load. Confirm the weight meaning and equipment before reusing it as history.', '重量可选：未设置表示未知，0 表示不额外负重。作为历史重量复用前，请确认重量口径与器械。')}</Text>
      <Field label={t('Movement notes', '动作备注')} value={exercise.note} onChangeText={note => onChange({ note })} disabled={busy} />
      <View style={ui.wrap}><TextAction title={t('↑ Move up', '↑ 上移')} disabled={busy || index === 0} onPress={() => onMove(-1)} /><TextAction title={t('↓ Move down', '↓ 下移')} disabled={busy || index === total - 1} onPress={() => onMove(1)} /><TextAction title={t('Remove movement', '移除动作')} disabled={busy} onPress={onRemove} /></View>
    </View>}
  </View>;
}

function SetEditor({ set, unit, history, userId, exercise, entry, index, total, busy, onChange, onRemove, onMove }: { set: RoutineSetDraft; unit: LoadUnit; history: FinishedWorkoutSession[]; userId: string; exercise: RoutineExerciseDraft; entry?: Exercise; index: number; total: number; busy: boolean; onChange: (update: Partial<RoutineSetDraft>) => void; onRemove: () => void; onMove: (direction: -1 | 1) => void }) {
  const { styles } = useAppTheme();
  const ui = useThemeStyles(createUiStyles);
  const { t, language } = useI18n();
  const [options, setOptions] = useState(false);
  const name = t(`Set ${index + 1}`, `第 ${index + 1} 组`);
  const weightKg = set.weightKg.trim() && /^\d+(?:\.\d+)?$/.test(set.weightKg) ? Number(set.weightKg) : null;
  const nonKg = weightKg === null && !set.load && (entry?.trainingMode === 'cardio' || entry?.equipmentIds.includes('resistance_band'));
  return <View style={[ui.set, set.kind === 'warmup' && ui.warmupSet]}>
    <View style={ui.setHeading}><Text style={styles.label}>{name}</Text><View accessibilityRole="radiogroup" accessibilityLabel={t(`${name} type`, `${name}类型`)} style={ui.setKinds}><Choice title={t('Warm-up', '热身')} selected={set.kind === 'warmup'} disabled={busy} onPress={() => onChange({ kind: 'warmup' })} /><Choice title={t('Working', '正式')} selected={set.kind === 'working'} disabled={busy} onPress={() => onChange({ kind: 'working' })} /></View></View>
    <View style={ui.inputRow}>
      {set.tracking === 'duration' ? <SmallField label={t('Time (m:ss)', '时长（分:秒）')} accessibilityLabel={t(`${name} duration in minutes or minutes:seconds`, `${name}时长，输入分钟数或分:秒`)} value={set.duration} onChange={duration => onChange({ duration })} disabled={busy} numeric={false} placeholder="05:00" wide /> : <><SmallField label={t('Reps', '次数')} accessibilityLabel={t(`${name} reps`, `${name}次数`)} value={set.reps} onChange={reps => onChange({ reps })} disabled={busy} placeholder="—" />{!nonKg && <WorkoutLoadField label={unit} unit={unit} value={set.weightKg} onChange={weightKg => onChange({ weightKg })} disabled={busy} />}</>}
      <SmallField label={t('Rest (s)', '休息（秒）')} accessibilityLabel={t(`${name} rest in seconds`, `${name}休息，秒`)} value={set.restSeconds} onChange={restSeconds => onChange({ restSeconds })} disabled={busy} />
    </View>
    {set.tracking === 'duration' && <Text style={styles.footnote}>{t('5 = 5 minutes · 0:30 = 30 seconds', '5 表示 5 分钟 · 0:30 表示 30 秒')}</Text>}
    {set.tracking === 'reps' && (nonKg ? <Text style={styles.footnote}>{exerciseLoadDescription(null, null, entry, language)}</Text> : <WorkoutLoadSetup weightKg={weightKg} load={set.load} equipmentIds={entry?.equipmentIds ?? []} entry={entry} unit={unit} disabled={busy}
      userId={userId} history={set.kind === 'working' ? history : []} exerciseId={exercise.exerciseId} catalogVersion={exercise.catalogVersion}
      onConfirm={load => onChange({ load })} onUseHistory={(value, load) => onChange({ weightKg: String(value), load })} />)}
    <TextAction title={options ? t('Hide set options', '收起组设置') : t('Set options', '组设置')} disabled={busy} expanded={options} onPress={() => setOptions(value => !value)} />
    {options && <><View style={ui.wrap} accessibilityRole="radiogroup" accessibilityLabel={t(`${name} tracking`, `${name}记录方式`)}><Choice title={t('Repetitions', '按次数')} selected={set.tracking === 'reps'} disabled={busy} onPress={() => onChange({ tracking: 'reps' })} /><Choice title={t('Time', '按时长')} selected={set.tracking === 'duration'} disabled={busy} onPress={() => onChange({ tracking: 'duration' })} /></View><Text style={styles.footnote}>{t('Only the selected tracking format is saved.', '保存时仅使用所选的记录方式。')}</Text><View style={ui.wrap}><TextAction title={t('↑', '↑')} accessibilityLabel={t(`Move ${name} up`, `上移${name}`)} disabled={busy || index === 0} onPress={() => onMove(-1)} /><TextAction title={t('↓', '↓')} accessibilityLabel={t(`Move ${name} down`, `下移${name}`)} disabled={busy || index === total - 1} onPress={() => onMove(1)} /><TextAction title={t('Remove set', '移除此组')} disabled={busy} onPress={onRemove} /></View></>}
  </View>;
}

function Choice({ title, selected, disabled, onPress }: { title: string; selected: boolean; disabled: boolean; onPress: () => void }) {
  const ui = useThemeStyles(createUiStyles);
  return <Pressable accessibilityRole="radio" accessibilityState={{ checked: selected, disabled }} aria-checked={selected} aria-disabled={disabled} onPress={onPress} disabled={disabled} style={[ui.choice, selected && ui.choiceSelected, disabled && ui.disabled]}><Text style={[ui.choiceText, selected && ui.choiceSelectedText]}>{title}</Text></Pressable>;
}
function TextAction({ title, accessibilityLabel, disabled, expanded, onPress }: { title: string; accessibilityLabel?: string; disabled: boolean; expanded?: boolean; onPress: () => void }) {
  const ui = useThemeStyles(createUiStyles);
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} accessibilityState={{ disabled, ...(expanded === undefined ? {} : { expanded }) }} aria-disabled={disabled} aria-expanded={expanded} disabled={disabled} onPress={onPress} style={[ui.textAction, disabled && ui.disabled]}><Text style={ui.actionText}>{title}</Text></Pressable>;
}
function SmallField({ label, accessibilityLabel, value, onChange, disabled, numeric = true, placeholder, wide = false }: { label: string; accessibilityLabel?: string; value: string; onChange: (value: string) => void; disabled: boolean; numeric?: boolean; placeholder?: string; wide?: boolean }) {
  const { colors } = useAppTheme();
  const ui = useThemeStyles(createUiStyles);
  return <View style={[ui.smallField, wide && { flex: 2 }]}><Text style={ui.smallLabel}>{label}</Text><TextInput value={value} accessibilityLabel={accessibilityLabel ?? label} onChangeText={onChange} editable={!disabled} keyboardType={numeric ? 'decimal-pad' : 'default'} autoCorrect={false} autoCapitalize="none" maxLength={12} placeholder={placeholder} placeholderTextColor={colors.muted} style={ui.smallInput} /></View>;
}
const createUiStyles = (colors: AppColors, target: number) => StyleSheet.create({
  summary: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, justifyContent: 'space-between', borderTopWidth: 1, borderColor: colors.line, paddingTop: 15 },
  empty: { gap: 7, padding: 16, borderRadius: 16, backgroundColor: colors.soft },
  movement: { gap: 14, borderRadius: 18, backgroundColor: colors.paper, padding: 12, borderWidth: 1, borderColor: colors.line },
  movementHeading: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: target }, movementTitle: { fontSize: 16, fontWeight: '600', lineHeight: 22, color: colors.ink },
  thumbnail: { width: 48, height: 54, borderRadius: 12, backgroundColor: colors.soft, overflow: 'hidden', justifyContent: 'center', alignItems: 'center' }, movementNumber: { color: colors.accent, fontWeight: '700' },
  set: { borderRadius: 14, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, padding: 10, gap: 9 }, warmupSet: { borderColor: colors.warning },
  setHeading: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 6 }, setKinds: { flexDirection: 'row', gap: 4, flexWrap: 'wrap' },
  choice: { minHeight: target, minWidth: target, borderRadius: 12, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 10, paddingVertical: 9, alignItems: 'center', justifyContent: 'center' }, choiceSelected: { backgroundColor: colors.accentContainer, borderColor: colors.accent }, choiceText: { color: colors.muted, fontSize: 12, fontWeight: '500' }, choiceSelectedText: { color: colors.onAccentContainer, fontWeight: '700' },
  inputRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 }, smallField: { flex: 1, minWidth: 58, gap: 5 }, smallLabel: { fontSize: 11, color: colors.muted, lineHeight: 16 }, smallInput: { minHeight: target, borderRadius: 10, borderWidth: 1, borderColor: colors.line, paddingVertical: 10, paddingHorizontal: 8, color: colors.ink, backgroundColor: colors.paper, fontSize: 16, fontVariant: ['tabular-nums'] },
  restSetting: { flexDirection: 'row', alignItems: 'flex-end', flexWrap: 'wrap', gap: 10 }, wrap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 7 },
  textAction: { minHeight: target, minWidth: target, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 8, paddingVertical: 8 }, actionText: { color: colors.accent, fontSize: 12, fontWeight: '600' }, error: { color: colors.error, fontSize: 13, lineHeight: 20 }, disabled: { opacity: 0.45 },
});

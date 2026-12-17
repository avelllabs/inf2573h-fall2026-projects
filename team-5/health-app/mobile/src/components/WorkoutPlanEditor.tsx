import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { MotionPressable as Pressable } from './MotionPressable';
import type { Plan } from '../lib/api';
import { exerciseCatalog, findExercise, type Exercise } from '../../../shared/exercises';
import { draftToItem, draftToStructure, itemToDraft, moveWorkoutItem, parseWorkoutInstructions, prescriptionSummary, workoutInstructions, type WorkoutDraft, type WorkoutItemDraft } from '../lib/workout-editor';
import { localDate, parseLocalDate } from '../lib/journal-data';
import { useI18n } from '../lib/i18n';
import { ExerciseCatalog, ExerciseReferenceDetails } from './ExerciseCatalog';
import { Button, Card, Field } from './ui';
import { useAppTheme, useThemeStyles, type AppColors } from '../theme';
import { loadWorkoutHistory } from '../lib/workouts-api';
import { displayLoad, type LoadUnit } from '../lib/workout-defaults';
import type { FinishedWorkoutSession } from '../../../shared/workout';
import { WorkoutLoadField } from './WorkoutLoadField';
import { WorkoutLoadSetup } from './WorkoutLoadSetup';
import { exerciseLoadDescription } from '../lib/workout-load-presentation';
import { useSession } from '../lib/session';

export function WorkoutPlanEditor({ initial, busy, onSave, onCancel, defaultDate, loadSuggestions = true }: { initial: Plan; busy: boolean; onSave: (plan: Plan) => void; onCancel: () => void; defaultDate?: string; loadSuggestions?: boolean }) {
 const { styles } = useAppTheme();
 const ui = useThemeStyles(createUiStyles);

  const { t, language } = useI18n();
  const { session } = useSession();
  const userId = session?.user.id ?? '';
  const [unit, setUnit] = useState<LoadUnit>('kg');
  const [history, setHistory] = useState<FinishedWorkoutSession[]>([]);
  const serial = useRef(initial.structured_payload?.items.length ?? 0);
  const [title, setTitle] = useState(initial.title);
  const [notes, setNotes] = useState(() => parseWorkoutInstructions(initial.instructions)?.notes ?? initial.instructions);
  const [draft, setDraft] = useState<WorkoutDraft>(() => ({
    period: initial.structured_payload?.period ?? t('Flexible schedule', '灵活安排'),
    time_commitment: initial.structured_payload?.time_commitment ?? t('Duration set per activity', '按各项活动设置时长'),
    expectations: initial.structured_payload?.expectations ?? t('Follow at your own pace and adjust when needed.', '按自己的节奏进行，按需调整。'),
    items: initial.structured_payload?.items.map((item, index) => itemToDraft(item, `saved-${index}`)) ?? [],
  }));
  const [catalogOpen, setCatalogOpen] = useState(!initial.version);
  const [metadataOpen, setMetadataOpen] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    if (!userId || !loadSuggestions) return;
    let active = true;
    void loadWorkoutHistory().then(rows => {
      if (!active) return;
      setHistory(rows.filter(row => row.user_id === userId));
    }).catch(() => { /* Saved prescriptions remain usable when history is unavailable. */ });
    return () => { active = false; };
  }, [userId, loadSuggestions]);
  let structure: Plan['structured_payload'] = null;
  let instructions = notes;
  let longText = false;
  let valid = Boolean(title.trim()) && title.length <= 120 && notes.length <= 10000;
  try { if (draft.items.length) structure = draftToStructure(draft); else valid = valid && Boolean(notes.trim()) && !initial.structured_payload; }
  catch { valid = false; }
  try { instructions = workoutInstructions(structure, notes, language); }
  catch { valid = false; longText = true; }
  function patch(key: string, update: Partial<WorkoutItemDraft>) {
    setDraft(current => ({ ...current, items: current.items.map(item => item.key === key ? { ...item, ...update,
      ...(update.load_kg !== undefined && update.exercise === undefined && item.exercise?.load !== undefined ? { exercise: { ...item.exercise, load: null } } : {}) } : item) }));
  }
  function add(exercise?: Exercise) {
    if (draft.items.length >= 30) return;
    const key = `added-${++serial.current}`;
    const next = itemToDraft({ label: exercise ? language === 'zh' ? exercise.nameZh : exercise.nameEn : t('Rest or custom activity', '休息或自定义活动'), day: defaultDate && parseLocalDate(defaultDate) ? defaultDate : localDate(),
      details: exercise ? exercise.techniqueCues.map(cue => language === 'zh' ? cue.zh : cue.en).join('\n') : t('Add your own instructions here.', '在这里填写自己的安排。'), minutes: null,
      ...(exercise ? { exercise: { exercise_id: exercise.id, catalog_version: exerciseCatalog.catalogVersion, sets: null, reps: null, rest_seconds: null, load_kg: null, side: null } } : {}),
    }, key);
    setDraft(current => ({ ...current, items: [...current.items, next] }));
    setExpanded(key); setCatalogOpen(false); setNotice(t(`${next.label} added. Set its schedule below.`, `已加入${next.label}，请设置训练安排。`));
  }
  return <Card>
    <Text style={styles.title}>{initial.version ? t('Make it work for you', '调整到适合自己') : t('One move at a time', '一个动作，一步开始')}</Text>
    <Field label={t('Plan title', '计划名称')} value={title} onChangeText={setTitle} disabled={busy} />
    <Text style={styles.footnote}>{t('Choose movements from the library, then set your own days, sets and pace.', '从资料库选择动作，再设置自己的日期、组数和节奏。')}</Text>
    <View style={styles.row}><Text style={styles.label}>{t(`Your schedule · ${draft.items.length}/30`, `你的安排 · ${draft.items.length}/30`)}</Text><Text style={styles.footnote}>{t('Saved only when you confirm below', '点击下方保存后才会生效')}</Text></View>
    {notice ? <Text accessibilityLiveRegion="polite" style={styles.footnote}>{notice}</Text> : null}
    <View style={ui.sideRow} accessibilityRole="radiogroup" accessibilityLabel={t('Weight unit', '重量单位')}>{(['kg', 'lbs'] as const).map(value => <Pressable key={value} accessibilityRole="radio" accessibilityState={{ checked: value === unit, disabled: busy }} disabled={busy} onPress={() => setUnit(value)} style={[ui.side, unit === value && ui.sideSelected]}><Text style={styles.label}>{value}</Text></Pressable>)}</View>
    {draft.items.map((item, index) => <WorkoutItem key={item.key} history={history} userId={userId} unit={unit} item={item} index={index} total={draft.items.length} expanded={expanded === item.key} busy={busy} onToggle={() => setExpanded(expanded === item.key ? null : item.key)} onChange={update => patch(item.key, update)} onMove={direction => setDraft(current => ({ ...current, items: moveWorkoutItem(current.items, index, direction) }))} onRemove={() => { setDraft(current => ({ ...current, items: current.items.filter(row => row.key !== item.key) })); setNotice(t(`${item.label} removed from this draft.`, `已从此草稿移除${item.label}。`)); }} />)}
    {!catalogOpen && <Button title={t('+ Add from movement library', '+ 从动作资料库添加')} secondary disabled={busy || draft.items.length >= 30} onPress={() => { setCatalogOpen(true); setExpanded(null); }} />}
    {catalogOpen && <ExerciseCatalog busy={busy || draft.items.length >= 30} onAdd={add} onClose={() => setCatalogOpen(false)} />}
    <Button title={t('+ Rest / custom activity', '+ 休息／自定义活动')} secondary disabled={busy || draft.items.length >= 30} onPress={() => add()} />
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: metadataOpen }} disabled={busy} onPress={() => setMetadataOpen(!metadataOpen)} style={ui.disclosure}><Text style={styles.label}>{t('Schedule & plan notes', '周期与计划备注')}</Text><Text style={styles.label}>{metadataOpen ? '−' : '+'}</Text></Pressable>
    {metadataOpen && <View style={{ gap: 14 }}>
      <Field label={t('Plan period', '计划周期')} value={draft.period} onChangeText={value => setDraft(current => ({ ...current, period: value }))} disabled={busy} />
      <Field label={t('Time commitment', '时间投入')} value={draft.time_commitment} onChangeText={value => setDraft(current => ({ ...current, time_commitment: value }))} disabled={busy} />
      <Field label={t('What to expect', '合理预期')} value={draft.expectations} onChangeText={value => setDraft(current => ({ ...current, expectations: value }))} disabled={busy} />
      <View style={{ gap: 6 }}><Text style={styles.label}>{t('Plan notes', '计划备注')}</Text><TextInput accessibilityLabel={t('Plan notes', '计划备注')} value={notes} onChangeText={setNotes} editable={!busy} multiline maxLength={10000} style={[styles.input, { minHeight: 100, textAlignVertical: 'top' }]} /></View>
      {notes ? <Text style={styles.footnote}>{t('Your notes are kept here. Use the current schedule for training parameters and review earlier notes when changing it.', '备注保留在这里，训练参数以当前活动安排为准；更改安排时请一起检查之前的备注。')}</Text> : null}
    </View>}
    {!valid && <Text style={styles.footnote}>{longText ? t('The text schedule is too long. Shorten activity notes or split this into multiple plans (10,000 characters per plan).', '文字安排过长，请精简活动备注或拆分为多份计划（每份最多 10,000 字符）。') : t('Add a title and complete each activity’s name, day and notes. Keep numbers within the ranges shown.', '请填写名称，并补全每项活动的名称、日期和备注；数值需在标注范围内。')}</Text>}
    <Text style={styles.footnote}>{t('Saving creates a plan version. Activity logs and completed sessions stay separate.', '保存会创建计划版本，运动记录和已完成训练另行保留。')}</Text>
    <Button title={busy ? t('Saving…', '保存中…') : t('Save my plan', '保存我的计划')} disabled={busy || !valid} onPress={() => onSave({ ...initial, title: title.trim(), instructions, structured_payload: structure })} />
    <Button title={t('Cancel', '取消')} secondary disabled={busy} onPress={onCancel} />
  </Card>;
}

function WorkoutItem({ item, unit, history, userId, index, total, busy, expanded, onToggle, onChange, onMove, onRemove }: { item: WorkoutItemDraft; unit: LoadUnit; history: FinishedWorkoutSession[]; userId: string; index: number; total: number; busy: boolean; expanded: boolean; onToggle: () => void; onChange: (update: Partial<WorkoutItemDraft>) => void; onMove: (direction: -1 | 1) => void; onRemove: () => void }) {
 const { styles } = useAppTheme();
 const ui = useThemeStyles(createUiStyles);

  const { t, language } = useI18n();
  const [formOpen, setFormOpen] = useState(false);
  const exercise = item.exercise ? findExercise(item.exercise.exercise_id, item.exercise.catalog_version) : undefined;
  const weightKg = item.load_kg.trim() && /^\d+(?:\.\d+)?$/.test(item.load_kg) ? Number(item.load_kg) : null;
  const nonKg = weightKg === null && !item.exercise?.load && (exercise?.trainingMode === 'cardio' || exercise?.equipmentIds.includes('resistance_band'));
  let summary = '';
  try {
    const saved = draftToItem(item);
    summary = prescriptionSummary(saved, language);
    if (unit === 'lbs' && saved.exercise?.load_kg != null) summary = summary.replace(`${saved.exercise.load_kg} kg`, `${displayLoad(saved.exercise.load_kg, unit)} lbs`);
  } catch { /* Inputs can be incomplete while typing. */ }
  return <View style={ui.item}>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded }} disabled={busy} onPress={onToggle} style={ui.heading}><View style={ui.number}><Text style={ui.numberText}>{String(index + 1).padStart(2, '0')}</Text></View><View style={{ flex: 1, gap: 5 }}><Text style={ui.itemTitle}>{item.label}</Text><Text style={styles.footnote}>{item.day}{item.minutes ? ` · ${item.minutes} ${t('min', '分钟')}` : ''}</Text>{summary ? <Text style={styles.footnote}>{summary}</Text> : null}</View><Text style={styles.title}>{expanded ? '−' : '+'}</Text></Pressable>
    {expanded && <View style={{ gap: 14 }}>
      <Field label={t('Activity name', '活动名称')} value={item.label} onChangeText={value => onChange({ label: value })} disabled={busy} />
      <Field label={t('Day or session', '日期或训练场次')} value={item.day} onChangeText={value => onChange({ day: value })} disabled={busy} />
      {item.exercise && <>
        <View style={ui.numbers}><View style={ui.numberField}><Field label={t('Sets (1–20)', '组数（1–20）')} value={item.sets} onChangeText={value => onChange({ sets: value })} numeric disabled={busy} /></View><View style={ui.numberField}><Field label={t('Reps (1–100)', '次数（1–100）')} value={item.reps} onChangeText={value => onChange({ reps: value })} numeric disabled={busy} /></View></View>
        <View style={ui.numbers}><View style={ui.numberField}><Field label={t('Rest (0–600 s)', '休息（0–600 秒）')} value={item.rest_seconds} onChangeText={value => onChange({ rest_seconds: value })} numeric disabled={busy} /></View>{!nonKg && <WorkoutLoadField label={t(`Load (${unit})`, `负重（${unit}）`)} unit={unit} value={item.load_kg} onChange={value => onChange({ load_kg: value })} disabled={busy} />}</View>
        {nonKg ? <Text style={styles.footnote}>{exerciseLoadDescription(null, null, exercise, language)}</Text> : <WorkoutLoadSetup weightKg={weightKg} load={item.exercise.load} equipmentIds={exercise?.equipmentIds ?? []} entry={exercise} unit={unit} disabled={busy}
          userId={userId} history={history} exerciseId={item.exercise.exercise_id} catalogVersion={item.exercise.catalog_version}
          onConfirm={load => onChange({ exercise: { ...item.exercise!, load } })}
          onUseHistory={(value, load) => onChange({ load_kg: String(value), exercise: { ...item.exercise!, load } })} />}
        <Text style={styles.footnote}>{t('Manual unknown values may stay empty. Reps are per set; 0 means no external load. Saving a target does not record completed work.', '手动录入的未知值可留空。次数指每组；0 表示无外部负重。保存目标不会记录为实际完成。')}</Text>
        <View style={ui.sideRow}>{([null, 'both', 'each', 'alternating'] as const).map(side => <Pressable key={side ?? 'unspecified'} accessibilityRole="radio" accessibilityState={{ checked: item.side === side, disabled: busy }} disabled={busy} onPress={() => onChange({ side })} style={[ui.side, item.side === side && ui.sideSelected]}><Text style={styles.footnote}>{side === null ? t('Unspecified', '未设定') : side === 'both' ? t('Both', '双侧') : side === 'each' ? t('Each side', '每侧') : t('Alternate', '交替')}</Text></Pressable>)}</View>
      </>}
      <Field label={t('Duration (0–240 min, optional)', '时长（0–240 分钟，可选）')} value={item.minutes} onChangeText={value => onChange({ minutes: value })} numeric disabled={busy} />
      <Field label={t('Activity notes / form cues', '活动备注／动作要点')} value={item.details} onChangeText={value => onChange({ details: value })} multiline disabled={busy} />
      {exercise && <><Pressable accessibilityRole="button" accessibilityState={{ expanded: formOpen }} disabled={busy} onPress={() => setFormOpen(!formOpen)} style={ui.disclosure}><Text style={styles.label}>{t('Equipment, muscles & technique', '器械、肌群与动作指南')}</Text><Text style={styles.label}>{formOpen ? '−' : '+'}</Text></Pressable>{formOpen && <ExerciseReferenceDetails exercise={exercise} showEnergy />}</>}
      {item.exercise && !exercise && <Text style={styles.footnote}>{t('This catalog edition is not available on this device. Your saved exercise reference and notes are preserved.', '此设备暂未提供该资料版本，已保存的动作引用和备注仍保留。')}</Text>}
      <View style={ui.actions}><Button title={t('↑ Move up', '↑ 上移')} secondary disabled={busy || index === 0} onPress={() => onMove(-1)} /><Button title={t('↓ Move down', '↓ 下移')} secondary disabled={busy || index === total - 1} onPress={() => onMove(1)} /><Button title={t('Remove', '移除')} secondary disabled={busy} onPress={onRemove} /></View>
    </View>}
  </View>;
}

const createUiStyles = (colors: AppColors, target: number) => StyleSheet.create({
  item: { borderWidth: 1, borderColor: colors.line, borderRadius: 18, padding: 14, gap: 15, backgroundColor: colors.paper }, heading: { flexDirection: 'row', alignItems: 'center', minHeight: target, gap: 10 },
  number: { width: 34, height: 40, borderRadius: 12, backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center' }, numberText: { fontSize: 12, color: colors.accent, fontWeight: '700' }, itemTitle: { color: colors.ink, fontSize: 16, fontWeight: '600', lineHeight: 22 },
  disclosure: { flexDirection: 'row', minHeight: target, gap: 10, alignItems: 'center', justifyContent: 'space-between' }, numbers: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' }, numberField: { flex: 1, minWidth: 100 },
  sideRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' }, side: { paddingHorizontal: 10, paddingVertical: 10, minHeight: target, minWidth: target, alignItems: 'center', borderRadius: 14, borderWidth: 1, borderColor: colors.line }, sideSelected: { backgroundColor: colors.soft, borderColor: colors.accent }, actions: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
});

import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { MotionPressable as Pressable } from './MotionPressable';
import { exerciseCatalog, estimateEnergy, searchExercises, type Exercise } from '../../../shared/exercises';
import { useI18n } from '../lib/i18n';
import { Button, Field } from './ui';
import { useAppTheme, useThemeStyles, type AppColors } from '../theme';
import { ExerciseMotionPlayer } from './ExerciseMotionPlayer';
import { ExerciseMuscleMap } from './ExerciseMuscleMap';
import { ExerciseThumbnail } from './ExerciseThumbnail';
import { useExerciseFavorites } from '../lib/exercise-favorites-context';
import { difficultyLabel, difficultyLevel, exerciseKcalPer10Min, trainingModeOfType, trainingTypeLabel, trainingTypeOfMode, trainingTypes, type DifficultyLevel, type KcalEstimate, type TrainingType, type TypeOrOther } from '../lib/training-types';

/** v4 type names (Cardio / Strength / HIIT / Mobility); catalog `mixed` reads as HIIT. */
export function modeLabel(mode: string, zh: boolean) {
  return mode === 'strength' || mode === 'cardio' || mode === 'mobility' || mode === 'mixed' ? trainingTypeLabel(trainingTypeOfMode(mode), zh) : mode;
}
export function typeColor(type: TypeOrOther, colors: AppColors) {
  return { cardio: colors.ink, strength: colors.accent, hiit: colors.muted, mobility: colors.line, other: colors.soft }[type];
}
/** Three dots plus Light / Moderate / Intense. A coarse editorial label, not clearance for anyone's ability. */
export function DifficultyDots({ level, showLabel = true }: { level: DifficultyLevel; showLabel?: boolean }) {
  const { colors } = useAppTheme(); const ui = useThemeStyles(createUiStyles);
  const { language, t } = useI18n(); const label = difficultyLabel(level, language === 'zh');
  return <View accessible accessibilityLabel={t(`Difficulty: ${label}`, `难度：${label}`)} style={ui.dots}>{([1, 2, 3] as const).map(step => <View key={step} style={[ui.dot, { backgroundColor: step <= level ? colors.accent : colors.line }]} />)}{showLabel && <Text style={ui.dotLabel}>{label}</Text>}</View>;
}
/** Always a range and always labelled as an estimate; the 70 kg assumption is stated when used. */
export function kcalRangeText(energy: KcalEstimate, t: (en: string, zh: string) => string, per10 = true) {
  return t(`≈${energy.low}–${energy.high} kcal${per10 ? ' / 10 min' : ''} · estimate${energy.estimated ? ', 70 kg assumed' : ''}`, `约 ${energy.low}–${energy.high} 千卡${per10 ? ' / 10 分钟' : ''} · 估算${energy.estimated ? '，按 70 kg' : ''}`);
}
const localName = (entry: { nameEn: string; nameZh: string }, zh: boolean) => zh ? entry.nameZh : entry.nameEn;
function catalogNames(ids: string[], entries: { id: string; nameEn: string; nameZh: string }[], zh: boolean) {
  return ids.map(id => { const entry = entries.find(row => row.id === id); return entry ? localName(entry, zh) : id; }).join(zh ? '、' : ', ');
}
function Chip({ text, selected, disabled, onPress }: { text: string; selected: boolean; disabled?: boolean; onPress: () => void }) {
 const ui = useThemeStyles(createUiStyles);

  return <Pressable accessibilityRole="button" accessibilityState={{ selected, disabled }} disabled={disabled} onPress={onPress} style={[ui.chip, selected && ui.chipSelected]}><Text style={[ui.chipText, selected && ui.selectedText]}>{text}</Text></Pressable>;
}

/**
 * Browsing is local and bounded; it never modifies the user's plan until Add is pressed.
 * Without onAdd/onClose it is a browse-only library. Pass trainingType to control the type filter.
 * Embedded exploration uses its parent's category and favorite controls, without a second heading.
 */
export function ExerciseCatalog({ busy, onAdd, onClose, addLabel, trainingType, onTrainingTypeChange, bodyMassKg, embedded = false, favoritesOnly: controlledFavoritesOnly, excludeIds }: {
  busy: boolean; onAdd?: (exercise: Exercise) => void; onClose?: () => void; addLabel?: string;
  trainingType?: TrainingType | null; onTrainingTypeChange?: (type: TrainingType | null) => void; bodyMassKg?: number | null;
  embedded?: boolean; favoritesOnly?: boolean; excludeIds?: (string | null)[];
}) {
 const { styles, colors } = useAppTheme();
 const ui = useThemeStyles(createUiStyles);

  const { language, t } = useI18n();
  const zh = language === 'zh';
  const [query, setQuery] = useState('');
  const [ownType, setOwnType] = useState<TrainingType | null>(null);
  const type = trainingType !== undefined ? trainingType : ownType;
  const mode = type ? trainingModeOfType(type) : undefined;
  const [equipmentId, setEquipment] = useState<string | undefined>();
  const [muscleId, setMuscle] = useState<string | undefined>();
  const [filters, setFilters] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [limit, setLimit] = useState(12);
  const favorites = useExerciseFavorites();
  const [ownFavoritesOnly, setFavoritesOnly] = useState(false);
  const favoritesOnly = controlledFavoritesOnly ?? ownFavoritesOnly;
  const resultsReady = !favoritesOnly || (favorites.ready && favorites.error !== 'load');
  const matches = useMemo(() => searchExercises({ query, trainingMode: mode, equipmentId, muscleId, limit: 200 }).filter(exercise => !excludeIds?.includes(exercise.id) && (!favoritesOnly || favorites.ids.includes(exercise.id))), [query, mode, equipmentId, muscleId, favoritesOnly, favorites.ids, excludeIds]);
  function resetPage() { setLimit(12); setExpanded(null); }
  function chooseType(value: TrainingType | null) { setOwnType(value); onTrainingTypeChange?.(value); resetPage(); }
  return <View style={[ui.catalog, embedded && ui.embeddedCatalog]}>
    {!embedded && <View style={styles.row}><Text accessibilityRole="header" style={ui.catalogTitle}>{t('Movement library', '动作库')}</Text>{onClose && <Pressable accessibilityRole="button" accessibilityLabel={t('Close exercise library', '关闭动作资料库')} disabled={busy} onPress={onClose} style={ui.close}><Text style={ui.closeText}>{t('Close', '关闭')}</Text></Pressable>}</View>}
    <Field label={t('Find a movement', '搜索动作')} value={query} onChangeText={value => { setQuery(value); resetPage(); }} disabled={busy} />
    {!embedded && <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}><Chip text={t('All movements', '全部动作')} selected={!favoritesOnly} disabled={busy} onPress={() => { setFavoritesOnly(false); resetPage(); }}/><Chip text={t(`Favorites · ${favorites.ids.length}`, `收藏 · ${favorites.ids.length}`)} selected={favoritesOnly} disabled={busy || !favorites.ready} onPress={() => { setFavoritesOnly(true); resetPage(); }}/></View>}
    {favoritesOnly && <Text style={styles.footnote}>{favorites.preview ? t('Sample favorites · reset when this preview closes.', '预览收藏 · 退出预览后重置。') : t('Private favorites on this device.', '此设备上的私密收藏。')}</Text>}
    {!favorites.ready && <Text accessibilityLiveRegion="polite" style={styles.footnote}>{t('Loading favorites…', '正在加载收藏…')}</Text>}
    {favorites.error && <View style={{ gap: 6 }}><Text accessibilityRole="alert" style={{ color: colors.error }}>{favorites.error === 'load' ? t('Favorites could not be loaded. Your saved copy is kept.', '暂时无法加载收藏，已保留原记录。') : t('That favorite was not saved. Tap the heart to retry.', '该收藏未保存，请再次点击爱心重试。')}</Text>{favorites.error === 'load' && <Button secondary title={t('Retry favorites', '重试收藏')} onPress={favorites.retry}/>}</View>}
    {!embedded && <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={ui.chips} keyboardShouldPersistTaps="handled"><Chip text={t('All', '全部')} selected={!type} disabled={busy} onPress={() => chooseType(null)} />{trainingTypes.map(value => <Chip key={value} text={trainingTypeLabel(value, zh)} selected={type === value} disabled={busy} onPress={() => chooseType(value)} />)}</ScrollView>}
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: filters }} disabled={busy} onPress={() => setFilters(!filters)} style={ui.filterToggle}><Text style={styles.label}>{t('Equipment & muscles', '器械与肌群')}{(equipmentId || muscleId) ? t(' · filtered', ' · 已筛选') : ''}</Text><Text style={ui.actionText}>{filters ? t('Hide', '收起') : t('Filter', '筛选')}</Text></Pressable>
    {filters && <View style={{ gap: 10 }}>
      <Text style={styles.footnote}>{t('Equipment', '器械')}</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={ui.chips} keyboardShouldPersistTaps="handled"><Chip text={t('Any', '不限')} selected={!equipmentId} disabled={busy} onPress={() => { setEquipment(undefined); resetPage(); }} /><Chip text={t('Bodyweight', '自重')} selected={equipmentId === 'bodyweight'} disabled={busy} onPress={() => { setEquipment('bodyweight'); resetPage(); }} />{exerciseCatalog.equipment.map(entry => <Chip key={entry.id} text={localName(entry, zh)} selected={equipmentId === entry.id} disabled={busy} onPress={() => { setEquipment(entry.id); resetPage(); }} />)}</ScrollView>
      <Text style={styles.footnote}>{t('Primary or supporting muscles', '主要或辅助肌群')}</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={ui.chips} keyboardShouldPersistTaps="handled"><Chip text={t('Any', '不限')} selected={!muscleId} disabled={busy} onPress={() => { setMuscle(undefined); resetPage(); }} />{exerciseCatalog.muscles.map(entry => <Chip key={entry.id} text={localName(entry, zh)} selected={muscleId === entry.id} disabled={busy} onPress={() => { setMuscle(entry.id); resetPage(); }} />)}</ScrollView>
      {(equipmentId || muscleId) && <Button title={t('Clear filters', '清除筛选')} secondary disabled={busy} onPress={() => { setEquipment(undefined); setMuscle(undefined); resetPage(); }} />}
    </View>}
    {resultsReady && <Text accessibilityLiveRegion="polite" style={styles.footnote}>{t(`${matches.length} movements`, `${matches.length} 个动作`)}</Text>}
    {resultsReady && !matches.length && <Text style={styles.body}>{favoritesOnly && !favorites.ids.length ? t('Tap a heart to keep a movement here.', '点击动作旁的爱心即可收藏。') : t('No movements match. Try a broader search or clear a filter.', '没有匹配动作，试试更宽泛的关键词或清除筛选。')}</Text>}
    {resultsReady && matches.slice(0, limit).map(exercise => { const kind = trainingTypeOfMode(exercise.trainingMode); const energy = exerciseKcalPer10Min(exercise, bodyMassKg); return <View key={exercise.id} style={ui.result}>
      <View style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }}><Pressable accessibilityRole="button" accessibilityState={{ expanded: expanded === exercise.id }} disabled={busy} onPress={() => setExpanded(expanded === exercise.id ? null : exercise.id)} style={{ gap: 8, flex: 1 }}>
        <View style={ui.resultHeading}><View style={ui.modeMark} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><ExerciseThumbnail exerciseId={exercise.id} width={76} height={76} /></View>
          <View style={{ flex: 1, minWidth: 0, gap: 6 }}><Text style={ui.resultTitle}>{localName(exercise, zh)}</Text>
            <Text style={styles.footnote} numberOfLines={2}>{exercise.equipmentIds.length ? catalogNames(exercise.equipmentIds, exerciseCatalog.equipment, zh) : t('No equipment', '无需器械')}</Text>
            <View style={ui.metaRow}><Text style={ui.typeTag}>{trainingTypeLabel(kind, zh)}</Text><DifficultyDots level={difficultyLevel(exercise.difficulty)} showLabel={false}/></View>
          </View>
          </View>
      </Pressable><Pressable accessibilityRole="button" accessibilityLabel={favorites.ids.includes(exercise.id) ? t(`Remove ${localName(exercise, zh)} from favorites`, `取消收藏${localName(exercise, zh)}`) : t(`Favorite ${localName(exercise, zh)}`, `收藏${localName(exercise, zh)}`)} accessibilityState={{ selected: favorites.ids.includes(exercise.id), disabled: busy || !favorites.available || !favorites.ready || favorites.busy || favorites.error === 'load' }} disabled={busy || !favorites.available || !favorites.ready || favorites.busy || favorites.error === 'load'} onPress={() => { void favorites.toggle(exercise.id).catch(() => {}); }} style={ui.favorite}><Svg width={23} height={23} viewBox="0 0 24 24" fill={favorites.ids.includes(exercise.id) ? colors.accent : 'none'} stroke={colors.accent} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden={true} focusable={false}><Path d="M20.8 4.8a5.5 5.5 0 0 0-7.8 0L12 5.9l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.4a5.5 5.5 0 0 0 0-7.8Z"/></Svg></Pressable></View>
      {expanded === exercise.id && <>
        <ExerciseReferenceDetails exercise={exercise} showEnergy />
        {energy && <Text style={ui.kcal}>{kcalRangeText(energy, t)}</Text>}
        {onAdd && <Button title={addLabel ?? t('Add to my plan', '加入我的计划')} secondary disabled={busy} onPress={() => onAdd(exercise)} />}
      </>}
    </View>; })}
    {resultsReady && limit < matches.length && <Button title={t('Show more movements', '显示更多动作')} secondary disabled={busy} onPress={() => setLimit(value => value + 12)} />}
  </View>;
}

export function ExerciseReferenceDetails({ exercise, showEnergy = false }: { exercise: Exercise; showEnergy?: boolean }) {
 const { styles } = useAppTheme();
 const ui = useThemeStyles(createUiStyles);

  const { language, t } = useI18n();
  const zh = language === 'zh';
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [section, setSection] = useState<'demo' | 'muscles' | 'guide'>('demo');
  const equipment = exerciseCatalog.equipment.filter(entry => exercise.equipmentIds.includes(entry.id));
  return <View style={ui.reference}>
    <View style={ui.detailTabs} accessibilityRole="tablist">{(['demo', 'muscles', 'guide'] as const).map(value => <Pressable key={value} accessibilityRole="tab" accessibilityState={{ selected: section === value }} onPress={() => setSection(value)} style={[ui.detailTab, section === value && ui.detailTabActive]}><Text style={[ui.detailTabText, section === value && ui.detailTabTextActive]}>{value === 'demo' ? t('Demo', '演示') : value === 'muscles' ? t('Muscles', '肌群') : t('Guide', '要点')}</Text></Pressable>)}</View>
    {section === 'demo' && <>
      <ExerciseMotionPlayer key={exercise.id} exercise={exercise} zh={zh} autoLoop />
      {exercise.techniqueCues[0] && <Text style={ui.firstCue}>{zh ? exercise.techniqueCues[0].zh : exercise.techniqueCues[0].en}</Text>}
    </>}
    {section === 'muscles' && <ExerciseMuscleMap exercise={exercise} zh={zh} />}
    {section === 'guide' && <>
    {equipment.length > 0 && <><Text style={styles.label}>{t('Set up your equipment', '器械设置')}</Text>{equipment.map(entry => <View key={entry.id} style={{ gap: 4 }}><Text style={styles.label}>{localName(entry, zh)}</Text>{entry.setupCues.map((cue, index) => <Text key={index} style={styles.footnote}>• {zh ? cue.zh : cue.en}</Text>)}</View>)}</>}
    <Text style={styles.label}>{t('How to move', '动作要点')}</Text>{exercise.techniqueCues.map((cue, index) => <Text key={index} style={styles.footnote}>{index + 1}. {zh ? cue.zh : cue.en}</Text>)}
    <Text style={styles.label}>{t('Keep in mind', '注意事项')}</Text>{exercise.safetyCues.map((cue, index) => <Text key={index} style={styles.footnote}>• {zh ? cue.zh : cue.en}</Text>)}
    {exercise.sourceNotes?.map((note, index) => <Text key={`source-note-${index}`} style={styles.footnote}>{zh ? note.noteZh : note.noteEn}</Text>)}
    {showEnergy && <EnergyEstimate exercise={exercise} />}
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: sourcesOpen }} onPress={() => setSourcesOpen(!sourcesOpen)} style={ui.filterToggle}><Text style={styles.footnote}>{t('Sources & catalog version', '来源与资料版本')}</Text><Text style={ui.actionText}>{sourcesOpen ? t('Hide', '收起') : t('View', '查看')}</Text></Pressable>
    {sourcesOpen && <View style={{ gap: 6 }}><Text selectable style={styles.footnote}>{exerciseCatalog.catalogVersion}</Text>{exerciseCatalog.sources.filter(source => exercise.sourceIds.includes(source.id)).map(source => <View key={source.id}><Text style={styles.footnote}>{source.title}</Text><Text selectable style={styles.footnote}>{source.url}</Text></View>)}</View>}
    </>}
  </View>;
}

function EnergyEstimate({ exercise }: { exercise: Exercise }) {
 const { styles } = useAppTheme();
 const ui = useThemeStyles(createUiStyles);

  const { language, t } = useI18n();
  const refs = exerciseCatalog.energyReferences.filter(ref => exercise.energyReferenceIds.includes(ref.id));
  const [open, setOpen] = useState(false);
  const [referenceId, setReferenceId] = useState<string | null>(null);
  const [weight, setWeight] = useState('');
  const [minutes, setMinutes] = useState('');
  const [adultRange, setAdultRange] = useState(false);
  const reference = refs.find(ref => ref.id === referenceId);
  const validInput = (value: string) => /^\d+(?:\.\d+)?$/.test(value.trim());
  const energy = adultRange && reference && validInput(weight) && validInput(minutes) ? estimateEnergy(reference.met, Number(weight), Number(minutes)) : null;
  return <View style={ui.energy}>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} style={ui.filterToggle}><Text style={styles.label}>{t('Energy reference', '消耗参考')}</Text><Text style={ui.actionText}>{open ? t('Hide', '收起') : t('View', '查看')}</Text></Pressable>
    {open && <>
      <Text style={styles.footnote}>{t('Strength and cardio both use aerobic and anaerobic energy systems; the balance depends on intensity and duration.', '力量与有氧运动都使用有氧和无氧供能，比例随强度和时长变化。')}</Text>
      {!refs.length ? <Text style={styles.footnote}>{t('No matched MET scenario is attached to this movement. Reps and sets alone cannot determine energy used.', '此动作没有匹配的 MET 场景，仅凭组数和次数无法计算消耗。')}</Text> : <>
        <Text style={styles.footnote}>{t('Choose the scenario only if its pace and effort match your session. Reference values are for adults aged 19–59.', '仅在速度和强度符合时选择场景。此参考适用于 19–59 岁成人。')}</Text>
        {refs.map(ref => <Pressable key={ref.id} accessibilityRole="radio" accessibilityState={{ checked: referenceId === ref.id }} onPress={() => setReferenceId(referenceId === ref.id ? null : ref.id)} style={[ui.scenario, referenceId === ref.id && ui.chipSelected]}><Text style={styles.label}>{language === 'zh' ? ref.descriptionZh ?? ref.descriptionEn : ref.descriptionEn} · {ref.met} MET</Text><Text style={styles.footnote}>{language === 'zh' ? ref.conditionsZh ?? ref.conditionsEn : ref.conditionsEn}</Text></Pressable>)}
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: adultRange }} onPress={() => setAdultRange(!adultRange)} style={ui.filterToggle}><Text style={[styles.footnote, { flex: 1 }]}>{t('I am in the 19–59 reference age range', '我的年龄在 19–59 岁参考范围内')}</Text><View style={[ui.check, adultRange && ui.checked]}>{adultRange && <View style={ui.checkTick}/>}</View></Pressable>
        <View style={ui.numberRow}><View style={ui.numberField}><Field label={t('Weight (kg)', '体重（kg）')} value={weight} onChangeText={setWeight} numeric /></View><View style={ui.numberField}><Field label={t('Minutes', '分钟')} value={minutes} onChangeText={setMinutes} numeric /></View></View>
        <Text style={styles.footnote}>{t('Weight: 20–400 kg · duration: more than 0, up to 240 min. Used here only; not saved.', '体重 20–400 kg，时长大于 0 且不超过 240 分钟。仅用于当前计算，不会保存。')}</Text>
        {energy !== null && <Text accessibilityLiveRegion="polite" style={styles.title}>{t(`About ${Math.round(energy)} kcal gross`, `总消耗估算约 ${Math.round(energy)} 千卡`)}</Text>}
        <Text style={styles.footnote}>{t('An estimate including resting energy, not a measured result or a reward. It varies by person and is not added to your activity log.', '这是包含静息消耗的估算，因人而异，并非实测或奖励，不会写入运动记录。')}</Text>
        {reference && <Text selectable style={styles.footnote}>{t('2024 Adult Compendium · activity code ', '2024 成人活动纲要 · 活动编号 ')}{reference.activityCode}</Text>}
      </>}
    </>}
  </View>;
}

const createUiStyles = (colors: AppColors, target: number) => StyleSheet.create({
  catalog: { gap: 18, paddingTop: 20 }, embeddedCatalog: { paddingTop: 0 }, catalogTitle: { flex: 1, fontSize: 22, lineHeight: 29, color: colors.ink, fontWeight: '500', letterSpacing: -0.4 },
  close: { minWidth: target, minHeight: target, alignItems: 'center', justifyContent: 'center' }, closeText: { color: colors.accent, fontSize: 14 },
  chips: { gap: 8, paddingBottom: 2 }, chip: { minHeight: target, justifyContent: 'center', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 12, borderWidth: 1, borderColor: 'transparent', backgroundColor: colors.card },
  chipSelected: { borderColor: colors.accent, backgroundColor: colors.soft }, chipText: { fontSize: 13, color: colors.muted }, selectedText: { fontWeight: '500', color: colors.ink }, actionText: {fontSize: 13, fontWeight: '500', color: colors.accent},
  filterToggle: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10, minHeight: target },
  check: { width: 22, height: 22, borderRadius: 5, borderWidth: 1, borderColor: colors.muted, alignItems: 'center', justifyContent: 'center' }, checked: { backgroundColor: colors.ink, borderColor: colors.ink }, checkTick: { width: 6, height: 10, borderRightWidth: 2, borderBottomWidth: 2, borderColor: colors.paper, transform: [{ rotate: '45deg' }], marginTop: -3 },
  result: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, paddingVertical: 16, gap: 20 }, resultHeading: { flexDirection: 'row', gap: 12, alignItems: 'center' }, resultTitle: { fontSize: 17, lineHeight: 24, fontWeight: '500', color: colors.ink },
  favorite: { minWidth: target, minHeight: target, justifyContent: 'center', alignItems: 'center', borderRadius: 24 },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8, rowGap: 4 }, typeTag: { fontSize: 12, color: colors.muted }, kcal: { fontSize: 13, lineHeight: 20, color: colors.muted },
  dots: { flexDirection: 'row', alignItems: 'center', gap: 3 }, dot: { width: 7, height: 7, borderRadius: 4 }, dotLabel: { marginLeft: 3, fontSize: 11, fontWeight: '600', color: colors.muted },
  modeMark: { width: 84, height: 84, justifyContent: 'center', alignItems: 'center' },
  detailTabs: { flexDirection: 'row', gap: 16, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  detailTab: { flex: 1, minHeight: target, alignItems: 'center', justifyContent: 'center', paddingVertical: 10, paddingHorizontal: 4, borderBottomWidth: 2, borderBottomColor: 'transparent' }, detailTabActive: { borderBottomColor: colors.accent },
  detailTabText: { color: colors.muted, fontSize: 13, fontWeight: '500' }, detailTabTextActive: { color: colors.ink, fontWeight: '600' },
  firstCue: { fontSize: 14, lineHeight: 22, color: colors.ink },
  reference: { gap: 16 }, energy: { gap: 12, borderTopWidth: 1, borderColor: colors.line, marginTop: 4 },
  scenario: { gap: 8, borderWidth: 1, borderColor: colors.line, borderRadius: 16, padding: 16 }, numberRow: { flexDirection: 'row', gap: 12, flexWrap: 'wrap' }, numberField: { flex: 1, minWidth: 90 },
});

import React, { useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { MotionPressable as Pressable } from './MotionPressable';
import type { DayItem } from '../lib/plan-dashboard';
import { localDate, parseLocalDate } from '../lib/journal-data';
import { currentDayMark } from '../lib/daily-rhythm';
import { isRestDayItem, workoutDayState } from '../lib/workout-day-state';
import { selectTrainingHero } from '../lib/training-hero';
import { planningWeekDates } from '../lib/week-planning';
import { useAppleDesign } from '../lib/apple-design';
import { useExerciseFavorites } from '../lib/exercise-favorites-context';
import { exerciseCountsByType, itemsDifficulty, itemsKcalRange, minutesByType, trainingDays, trainingTypeLabel, trainingTypes, type TrainingType } from '../lib/training-types';
import { useI18n } from '../lib/i18n';
import { typography, useAppTheme, useThemeStyles, type AppColors } from '../theme';
import { DailyItemRow } from './DailyPlanDashboard';
import { DifficultyDots, ExerciseCatalog, kcalRangeText } from './ExerciseCatalog';
import { Button } from './ui';
import { DateRail } from './DateRail';
import { AnimatedTrainingHero } from './AnimatedTrainingHero';

export type TrainHomeProps = {
  /** All scheduled plan items (workout and meal); only workout items are used here. */
  items: DayItem[]; date: string; ready: boolean; busy: boolean; workoutReady: boolean; activeWorkout?: React.ReactNode;
  onStart: (rows: DayItem[]) => void; onItem: (row: DayItem) => void; onComplete: (row: DayItem) => void;
  /** Prefills a coach message. Nothing is saved until the user confirms a draft in chat. */
  onAskCoach: (draft: string) => void;
  /** Optional known body mass for estimates; 70 kg is assumed (and said) otherwise. */
  bodyMassKg?: number | null;
  onDate?: (date: string) => void;
  /** Opens records for this exact local day, without starting or changing a workout. */
  onHistory?: (date: string) => void;
  /** A stable local today for synthetic previews; the app defaults to the device calendar day. */
  todayDate?: string;
  /** Synthetic local preview; never reads stored routines. */
  preview?: boolean;
};
/** Train tab: one dated session and focused, searchable movement categories. */
export function TrainHome({ items, date, ready, busy, workoutReady, activeWorkout, onStart, onItem, onComplete, onAskCoach, bodyMassKg, onDate, onHistory, todayDate = localDate() }: TrainHomeProps) {
  const { t, language, locale } = useI18n(); const zh = language === 'zh';
  const { colors, styles } = useAppTheme(); const ui = useThemeStyles(createStyles);
  const { reducedMotion } = useAppleDesign();
  const favorites = useExerciseFavorites();
  const [libraryType, setLibraryType] = useState<TrainingType | null>(null);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [allToday, setAllToday] = useState(false);
  const [showLibrary, setShowLibrary] = useState(false);
  const [layoutWidth, setLayoutWidth] = useState(0);
  const [showSessionDetails, setShowSessionDetails] = useState(false);

  const scheduledRows = (ready ? items : []).filter(row => row.plan.kind === 'workout' && !row.plan.deleted_at);
  const workoutRows = scheduledRows.filter(row => !isRestDayItem(row.item));
  const dayState = workoutDayState(scheduledRows, date, todayDate);
  const trainingHero = selectTrainingHero(scheduledRows, date, { todayDate });
  const todayRows = dayState.rows;
  const remaining = dayState.remaining;
  const todayItems = todayRows.map(row => row.item);
  const heroRows = trainingHero.rows.filter(row => !isRestDayItem(row.item));
  const heroMinutes = minutesByType(heroRows.map(row => row.item));
  const heroUnknown = Object.values(heroMinutes.unknown).reduce((sum, value) => sum + value, 0);
  const heroTitle = heroRows[0]?.plan.title ?? t('Your workout', '你的训练');
  const multiplePlans = new Set(todayRows.map(row => `${row.plan.id}:${row.plan.version}`)).size > 1;
  const todayLevel = itemsDifficulty(todayItems);
  const todayEnergy = itemsKcalRange(todayItems, bodyMassKg);
  const week = trainingDays(workoutRows, planningWeekDates(date));
  const explicitRestDates = new Set(scheduledRows.filter(row => isRestDayItem(row.item)).map(row => row.date));
  const weekKinds = Object.fromEntries(week.filter(day => day.workouts.length > 0 || explicitRestDates.has(day.date)).map(day => [day.date, day.workouts.length ? 'workout' as const : 'rest' as const]));
  const restDay = ready && dayState.status === 'rest';
  const libraryCounts = exerciseCountsByType();
  const favoriteCount = !favorites.ready ? t('Loading…', '正在加载…') : favorites.error === 'load' ? t('Unavailable', '暂不可用') : t(`${favorites.ids.length} saved`, `已收藏 ${favorites.ids.length} 个`);
  const weekday = (value: string, options: Intl.DateTimeFormatOptions) => parseLocalDate(value)?.toLocaleDateString(locale, options) ?? value;
  const minutesText = (value: number, unknown: number) => value === 0 && unknown ? '—' : `${value.toLocaleString(locale, { maximumFractionDigits: 1 })}${unknown ? '+' : ''}`;
  const done = (row: DayItem) => currentDayMark(row, date)?.status === 'done';
  const statusText = dayState.status === 'completed' ? t('Completed', '已完成') : dayState.status === 'partial' ? t('Partly completed', '部分完成') : dayState.status === 'incomplete' ? t('Incomplete', '未完成') : t('Skipped', '已跳过');
  const check = (row: DayItem) => {
    const mark = currentDayMark(row, date)?.status;
    if (dayState.historical) return <Text style={[ui.historyItemStatus, layoutWidth < 360 && ui.compactHistoryStatus, done(row) && { color: colors.success }]}>{done(row) ? t('Done', '已完成') : mark === 'partial' ? t('Partial', '部分完成') : mark === 'skipped' ? t('Skipped', '已跳过') : t('Not done', '未完成')}</Text>;
    return <Pressable accessibilityRole="checkbox" accessibilityLabel={done(row) ? t(`Review ${row.item.label} completion`, `查看${row.item.label}完成状态`) : t(`Mark ${row.item.label} done`, `标记${row.item.label}完成`)} accessibilityState={{ checked: done(row), disabled: busy || !ready }} disabled={busy || !ready} onPress={() => onComplete(row)} style={ui.check}><View style={[ui.checkMark, done(row) && ui.checked]}>{done(row) && <View style={ui.checkTick}/>}</View></Pressable>;
  };

  return <View style={ui.page} onLayout={event => setLayoutWidth(event.nativeEvent.layout.width)}>
    <View style={ui.opening}><Text accessibilityRole="header" style={ui.openingTitle}>{dayState.historical ? t('Your training history.', '回看你的训练。') : t('Your training', '你的训练')}</Text><Text style={ui.caption}>{weekday(date, { weekday: 'long', month: 'short', day: 'numeric' })}</Text></View>
    {onDate && <View style={{gap:4}}><DateRail date={date} onDate={onDate} counts={Object.fromEntries(week.map(day => [day.date, day.workouts.length]))} dayKinds={Object.keys(weekKinds).length ? weekKinds : undefined} itemLabel="planned movements" ready={ready} />{ready&&Object.keys(weekKinds).length>0&&<View style={ui.legend}><View style={ui.legendItem}><View style={[ui.calendarDot,{backgroundColor:colors.accent}]}/><Text style={ui.caption}>{t('Workout','训练')}</Text></View><View style={ui.legendItem}><View style={[ui.calendarRest,{backgroundColor:colors.success}]}/><Text style={ui.caption}>{t('Rest','休息')}</Text></View></View>}</View>}
    <View style={[ui.layout, layoutWidth >= 900 && ui.wideLayout]}>
    <View style={[ui.mainColumn, layoutWidth >= 900 && ui.mainColumnWide]}>
    {ready && !dayState.canStart && activeWorkout}
    <View style={[ui.hero, ready && !todayRows.length && ui.emptyHero]}>
      {ready && (todayRows.length > 0 || restDay) && <AnimatedTrainingHero mode={trainingHero.mode} height={190}/>}
      <View style={ui.heroBody}>
      {!ready ? <>{activeWorkout}<Text style={ui.empty}>{t('Loading today’s training…', '正在读取今天的训练…')}</Text></> : todayRows.length ? <>
        <View testID="training-session-summary" style={ui.sessionOverview}><View style={ui.sessionCopy}><Text style={ui.heroTitle}>{heroTitle}</Text><Text style={ui.sessionMeta}>{t(`${minutesText(heroMinutes.total, heroUnknown)} min planned · ${heroRows.length} moves`, `计划 ${minutesText(heroMinutes.total, heroUnknown)} 分钟 · ${heroRows.length} 个动作`)}</Text><Text style={ui.caption}>{trainingHero.mode==='neutral'?t('Movement','动作训练'):trainingTypeLabel(trainingHero.mode==='cardio'?'cardio':'strength',zh)}</Text></View></View>
        {dayState.canStart ? (activeWorkout ?? <Button title={new Set(remaining.map(row=>row.plan.id)).size>1?t('Start next session','开始下一次训练'):t('Start session', '开始训练')} disabled={busy || !workoutReady} onPress={() => { if (dayState.canStart) onStart(heroRows); }} />)
          : onHistory && <Button secondary title={t('View day in Journal', '在日志中查看这一天')} disabled={busy} onPress={() => onHistory(date)} />}
      </> : <>
        <View style={ui.sessionOverview}><View style={ui.sessionCopy}><Text style={ui.heroTitle}>{restDay ? t('Rest day','休息日') : dayState.historical ? t('No workout planned', '没有训练安排') : t('Make it your session', '按你的节奏来')}</Text><Text style={ui.caption}>{dayState.historical ? t('No training was scheduled for this day.', '这一天没有计划训练。') : restDay ? t('No training scheduled. Take the day to recover.','今天没有训练安排，留点时间恢复。') : t('Nothing planned yet. Start with what feels doable.', '还没有安排。从今天做得到的开始。')}</Text></View></View>
        {dayState.historical ? onHistory && <Button secondary title={t('View day in Journal', '在日志中查看这一天')} disabled={busy} onPress={() => onHistory(date)} /> : <View style={ui.actions}><Button title={t('Plan with ForMe', '与 ForMe 制定计划')} disabled={busy} onPress={() => onAskCoach(t(`Plan a workout for me on ${date}.`, `帮我安排 ${date} 的训练。`))} /></View>}
      </>}
      </View>
    </View>
    {ready && todayRows.length > 0 && <View testID="training-movements-card" style={[styles.card, ui.movementsCard]}>
      {(dayState.historical || dayState.status !== 'planned') && <View testID="training-day-progress" style={ui.historyStatus} accessibilityLiveRegion="polite"><Text style={ui.caption}>{t('Day progress', '当天进度')}</Text><Text style={[ui.statusTitle, dayState.status === 'completed' && { color: colors.success }]}>{statusText}</Text><Text style={ui.caption}>{t(`${dayState.done} of ${todayRows.length} movements completed`, `已完成 ${dayState.done}/${todayRows.length} 个动作`)}{dayState.partial ? t(` · ${dayState.partial} partial`, ` · ${dayState.partial} 个部分完成`) : ''}{dayState.skipped ? t(` · ${dayState.skipped} skipped`, ` · ${dayState.skipped} 个跳过`) : ''}</Text></View>}
      <View style={ui.between}><Text accessibilityRole="header" style={ui.section}>{multiplePlans?t('All movements today','当天全部动作'):t('Your movements', '你的动作')}</Text><Pressable accessibilityRole="button" accessibilityState={{ expanded: showSessionDetails }} onPress={() => setShowSessionDetails(value => !value)} style={ui.link}><Text style={ui.linkText}>{showSessionDetails ? t('Hide details', '收起详情') : multiplePlans?t('Day details','当天详情'):t('Session details', '训练详情')}</Text></Pressable></View>
      {showSessionDetails && <View style={ui.sessionDetails}>
        <View style={ui.detail}><Text style={ui.caption}>{t('Difficulty', '难度')}</Text>{todayLevel ? <DifficultyDots level={todayLevel} /> : <Text style={ui.caption}>—</Text>}</View>
        <View style={ui.detail}><Text style={ui.caption}>{t('Estimated energy', '估算消耗')}</Text><Text style={ui.sessionMeta}>{todayEnergy ? `≈${todayEnergy.low}–${todayEnergy.high} kcal` : '—'}</Text></View>
        {todayEnergy && <Text style={ui.caption}>{kcalRangeText(todayEnergy, t, false)}</Text>}
      </View>}
      <View>{(allToday ? todayRows : todayRows.slice(0, 3)).map(row => <DailyItemRow key={`${row.plan.id}:${row.plan.version}:${row.index}`} compact={layoutWidth < 360} row={{ ...row, progress: currentDayMark(row, date) }} onPress={() => onItem(row)} trailing={check(row)} />)}
        {todayRows.length > 3 && <Pressable accessibilityRole="button" accessibilityState={{ expanded: allToday }} onPress={() => setAllToday(value => !value)} style={ui.link}><Text style={ui.linkText}>{allToday ? t('Show less', '收起') : t(`View all ${todayRows.length}`, `查看全部 ${todayRows.length} 项`)}</Text></Pressable>}</View>
    </View>}
    </View>
    <View style={[ui.sideColumn, layoutWidth >= 900 && ui.sideColumnWide]}>
    <View testID="training-explore-card" style={[styles.card, ui.sectionBlock]}>
      <View style={ui.between}><Text style={ui.section}>{t('Explore movement', '探索动作')}</Text><Text style={ui.caption}>{t(`${Object.values(libraryCounts).reduce((sum, value) => sum + value, 0)} moves`, `${Object.values(libraryCounts).reduce((sum, value) => sum + value, 0)} 个动作`)}</Text></View>
      <Pressable accessibilityRole="button" accessibilityLabel={t(`Favourite movements: ${favoriteCount}`, `收藏动作：${favoriteCount}`)} accessibilityState={{ selected: showLibrary && favoritesOnly, expanded: showLibrary && favoritesOnly, disabled: busy || !favorites.ready }} disabled={busy || !favorites.ready} onPress={() => { setFavoritesOnly(true); setLibraryType(null); setShowLibrary(true); }} style={[ui.favoritesEntry, showLibrary && favoritesOnly && ui.typeCardSelected, (busy || !favorites.ready) && ui.disabled]}>
        <View style={ui.favoriteIcon}><Svg width={25} height={25} viewBox="0 0 24 24" fill="none" stroke={colors.accent} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden={true} focusable={false}><Path d="M20.8 4.8a5.5 5.5 0 0 0-7.8 0L12 5.9l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.4a5.5 5.5 0 0 0 0-7.8Z" /></Svg></View>
        <View style={ui.favoriteCopy}><Text style={ui.typeName}>{t('Favourite movements', '收藏动作')}</Text><Text style={ui.caption}>{favoriteCount}</Text></View>
        <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={colors.accent} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden={true} focusable={false}><Path d="m9 5 7 7-7 7" /></Svg>
      </Pressable>
      <View style={ui.grid}>{trainingTypes.map(type => <Pressable key={type} accessibilityRole="button" accessibilityLabel={`${trainingTypeLabel(type, zh)}: ${t(`${libraryCounts[type]} moves`, `${libraryCounts[type]} 个动作`)}. ${t('Browse moves', '浏览动作')}`} accessibilityState={{ selected: libraryType === type && showLibrary, disabled: busy }} disabled={busy} onPress={() => {setFavoritesOnly(false);setLibraryType(type);setShowLibrary(true);}} style={[ui.typeCard, libraryType === type && showLibrary && ui.typeCardSelected, busy && ui.disabled]}>
        <View style={ui.typeEnd}><Text style={ui.typeName}>{trainingTypeLabel(type, zh)}</Text><Text style={ui.small}>{libraryCounts[type]}</Text></View>
      </Pressable>)}</View>
    </View>
    <Modal visible={showLibrary} transparent animationType={reducedMotion ? 'none' : 'fade'} onRequestClose={() => setShowLibrary(false)}>
      <View style={ui.libraryBackdrop}>
        <View accessibilityViewIsModal onAccessibilityEscape={() => setShowLibrary(false)} style={ui.librarySheet}>
          <View style={[ui.between, { padding: 20, paddingBottom: 8 }]}>
            <Text accessibilityRole="header" style={[ui.section, { flex: 1 }]}>{favoritesOnly ? t('Favourite movements', '收藏动作') : libraryType ? trainingTypeLabel(libraryType, zh) : t('Explore movement', '探索动作')}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={t('Close movement card', '关闭动作卡片')} onPress={() => setShowLibrary(false)} style={ui.close}><Svg width={22} height={22} viewBox="0 0 24 24" fill="none"><Path d="m6 6 12 12M6 18 18 6" stroke={colors.ink} strokeWidth={1.7} strokeLinecap="round"/></Svg></Pressable>
          </View>
          {showLibrary && <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24 }}>
            <ExerciseCatalog key={`${favoritesOnly ? 'favorites' : 'all'}:${libraryType ?? 'all'}`} embedded favoritesOnly={favoritesOnly} busy={busy} trainingType={libraryType} bodyMassKg={bodyMassKg}
              addLabel={t('Ask coach to fit this in', '请教练安排进计划')} onAdd={exercise => { setShowLibrary(false); onAskCoach(t(`Add ${exercise.nameEn} to my training this week.`, `把${exercise.nameZh}加入我本周的训练。`)); }} />
          </ScrollView>}
        </View>
      </View>
    </Modal>
    </View>
    </View>
  </View>;
}

const createStyles = (colors: AppColors, target: number) => StyleSheet.create({
  libraryBackdrop: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 16, backgroundColor: colors.scrim },
  librarySheet: { width: '100%', maxWidth: 580, maxHeight: '90%', borderRadius: 28, overflow: 'hidden', backgroundColor: colors.card },
  close: { minWidth: target, minHeight: target, alignItems: 'center', justifyContent: 'center', borderRadius: 22, backgroundColor: colors.soft },
  page: { gap: 20 }, opening: { gap: 10, paddingTop: 4 }, openingTitle: { fontFamily: typography.display, fontSize: 34, lineHeight: 41, fontWeight: '700', letterSpacing: -0.6, color: colors.ink }, layout: { gap: 32 }, wideLayout: { flexDirection: 'row', alignItems: 'flex-start', gap: 32 }, mainColumn: { minWidth: 0, gap: 24 }, mainColumnWide: { flex: 1.15 }, sideColumn: { minWidth: 0, gap: 32 }, sideColumnWide: { flex: 1 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }, disabled: { opacity: 0.45 },
  hero: { backgroundColor: colors.card, borderRadius: 24, overflow: 'hidden', shadowColor: colors.shadow, shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.08, shadowRadius: 18 }, heroBody: { padding: 20, gap: 16 }, emptyHero: { backgroundColor: colors.card },
  calendarDot: { width: 5, height: 5, borderRadius: 3 }, calendarRest: { width: 8, height: 4, borderRadius: 2 },
  heroTitle: { fontFamily: typography.display, fontSize: 29, lineHeight: 36, fontWeight: '700', color: colors.ink, letterSpacing: -0.5 },
  sessionOverview: { flexDirection: 'row', alignItems: 'center', gap: 4 }, sessionCopy: { flex: 1, minWidth: 0, gap: 10 }, sessionFigure: { width: '38%', maxWidth: 180 },
  sessionMeta: { color: colors.ink, fontSize: 13, lineHeight: 20, fontVariant: ['tabular-nums'] }, sessionDetails: { gap: 12, paddingBottom: 12 }, detail: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  historyStatus: { gap: 5 }, statusTitle: { fontSize: 18, lineHeight: 25, fontWeight: '600', color: colors.ink }, historyItemStatus: { fontSize: 13, lineHeight: 19, color: colors.muted, maxWidth: 82, textAlign: 'right' }, compactHistoryStatus: { maxWidth: 48 },
  sectionBlock: { gap: 12, minWidth: 0 }, caption: { fontSize: 13, lineHeight: 20, color: colors.muted }, small: { fontSize: 13, color: colors.muted, fontVariant: ['tabular-nums'] }, empty: { color: colors.muted, fontSize: 14, lineHeight: 22 },
  movementsCard: { gap: 12, minWidth: 0 },
  actions: { gap: 0 }, quietAction: { minHeight: target, alignItems: 'center', justifyContent: 'center' },
  check: { width: target, minHeight: target, justifyContent: 'center', alignItems: 'center' }, checkMark: { width: 24, height: 24, borderRadius: 999, borderWidth: 1, borderColor: colors.muted, justifyContent: 'center', alignItems: 'center' }, checked: { backgroundColor: colors.ink, borderColor: colors.ink }, checkTick: { width: 6, height: 10, borderRightWidth: 2, borderBottomWidth: 2, borderColor: colors.paper, transform: [{ rotate: '45deg' }], marginTop: -3 },
  link: { minHeight: target, justifyContent: 'center' }, linkText: { color: colors.accent, fontWeight: '500', fontSize: 13 },
  section: { flexShrink: 1, fontFamily: typography.display, fontSize: 24, lineHeight: 30, fontWeight: '700', letterSpacing: -0.4, color: colors.ink }, disclosure: { minHeight: target },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 4 }, legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  favoritesEntry: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 84, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: 'transparent', backgroundColor: colors.soft }, favoriteIcon: { width: 38, height: 38, borderRadius: 14, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' }, favoriteCopy: { flex: 1, minWidth: 0, gap: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 }, typeCard: { flexBasis: '46%', flexGrow: 1, minWidth: 0, minHeight: 64, justifyContent: 'center', paddingHorizontal: 12, paddingVertical: 14, gap: 4, borderRadius: 16, borderWidth: 1, borderColor: 'transparent', backgroundColor: colors.soft },
  typeFigure: { alignSelf: 'stretch' }, typeEnd: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }, typeCardSelected: { backgroundColor: colors.surfaceContainer, borderColor: colors.accent }, typeName: { fontSize: 16, lineHeight: 22, fontWeight: '500', letterSpacing: -0.2, color: colors.ink },
  routines: { gap: 12 }, routine: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, gap: 16 }, routineMain: { flex: 1, minWidth: 0, minHeight: target, gap: 4, justifyContent: 'center' },
  routineTitle: { fontSize: 16, lineHeight: 23, fontWeight: '500', color: colors.ink }, routineStart: { minHeight: target, minWidth: 68, paddingHorizontal: 14, borderRadius: 12, backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center' }, routineStartText: { color: colors.accent, fontSize: 13, fontWeight: '500' },
  build: { minWidth: 0 }, chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: target, justifyContent: 'center', paddingHorizontal: 13, paddingVertical: 10, borderRadius: 12, backgroundColor: colors.soft },
  chipSelected: { backgroundColor: colors.accent }, chipText: { fontSize: 13, color: colors.muted }, chipTextSelected: { fontWeight: '500', color: colors.onAccent },
});

import React, { useCallback, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import type { Plan } from '../lib/api';
import type { PlanProgress, SleepInput } from '../lib/wellness';
import type { JournalItemSchedule } from '../lib/journal-progress';
import type { FinishedWorkoutSession } from '../../../shared/workout';
import { loadWorkoutHistoryRange } from '../lib/workouts-api';
import { journalOpeningDate, localDate, monthCells, parseLocalDate } from '../lib/journal-data';
import { useI18n } from '../lib/i18n';
import { typography, useAppTheme, useThemeStyles, type AppColors } from '../theme';
import { MotionPressable } from './MotionPressable';
import { NavigationSymbol } from './navigation/NavigationSymbol';
import { Button, Card, Message, errorText } from './ui';
import { JournalWorkoutDetails } from './JournalWorkoutDetails';

/** Journal focuses on completed workout records. Other records remain in their dedicated screens. */
export function JournalCalendar({ refreshKey, initialDate }: { plans: Plan[]; progress: PlanProgress[]; progressReady: boolean; refreshKey: number; busy: boolean; onSleep: (input: SleepInput) => Promise<boolean>; schedules?: JournalItemSchedule[]; initialDate?: string }) {
  const { colors, styles } = useAppTheme();
  const { t, locale } = useI18n();
  const [date, setDate] = useState(() => journalOpeningDate(initialDate));
  const [rows, setRows] = useState<FinishedWorkoutSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const monthKey = date.slice(0, 7);
  useFocusEffect(useCallback(() => {
    void refreshKey; void retry;
    let active = true;
    setLoading(true); setError(''); setRows([]);
    const start = parseLocalDate(`${monthKey}-01`)!;
    const from = localDate(start);
    const end = localDate(new Date(start.getFullYear(), start.getMonth() + 1, 0, 12));
    const to = end < localDate() ? end : localDate();
    loadWorkoutHistoryRange(from, to).then(value => { if (active) setRows(value); })
      .catch(problem => { if (active) setError(errorText(problem)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [monthKey, refreshKey, retry]));
  const sessions = rows.filter(row => localDate(new Date(row.finished_at)) === date);
  return <View style={{ gap: 20 }}>
    <WorkoutCalendarGrid date={date} onDate={setDate} rows={rows}/>
    {loading && <ActivityIndicator accessibilityLabel={t('Loading workouts', '正在读取训练')} color={colors.accent}/>}
    <Message text={error} error/>
    {Boolean(error) && <Button title={t('Retry workout history', '重试训练记录')} secondary onPress={() => setRetry(value => value + 1)}/>}
    <Text accessibilityRole="header" style={[styles.title, { fontFamily: typography.display }]}>{parseLocalDate(date)?.toLocaleDateString(locale, { month: 'long', day: 'numeric' })}</Text>
    {!loading && !error && !sessions.length && <Card><Text style={styles.body}>{t('No workout recorded on this day.', '这天没有训练记录。')}</Text></Card>}
    <JournalWorkoutDetails rows={sessions}/>
  </View>;
}

/** The same date grid is used for account records and explicitly labelled sample records. */
export function WorkoutCalendarGrid({ date, today = localDate(), onDate, rows }: { date: string; today?: string; onDate: (date: string) => void; rows: FinishedWorkoutSession[] }) {
  const { colors, styles } = useAppTheme();
  const ui = useThemeStyles(createStyles);
  const { t, locale } = useI18n();
  const value = parseLocalDate(date) ?? new Date();
  const year = value.getFullYear(), month = value.getMonth() + 1;
  const cells = monthCells(year, month);
  const recorded = new Set(rows.filter(row => row.exercises.some(exercise => exercise.sets.some(set => set.completed))).map(row => localDate(new Date(row.finished_at))));
  const current = date.slice(0, 7) >= today.slice(0, 7);
  function move(offset: number) {
    const next = new Date(year, month - 1 + offset, 1, 12);
    const nextDate = localDate(next);
    if (next.getFullYear() < 1900 || nextDate.slice(0, 7) > today.slice(0, 7)) return;
    onDate(nextDate.slice(0, 7) === today.slice(0, 7) ? today : nextDate);
  }
  return <Card>
    <View style={ui.heading}>
      <MotionPressable accessibilityRole="button" accessibilityLabel={t('Previous month', '上个月')} onPress={() => move(-1)} style={ui.arrow}><NavigationSymbol name="chevronLeft" color={colors.ink} size={20}/></MotionPressable>
      <Text accessibilityRole="header" style={[styles.label, { flex: 1, textAlign: 'center' }]}>{value.toLocaleDateString(locale, { month: 'long', year: 'numeric' })}</Text>
      <MotionPressable accessibilityRole="button" accessibilityLabel={t('Next month', '下个月')} accessibilityState={{ disabled: current }} disabled={current} onPress={() => move(1)} style={[ui.arrow, current && { opacity: 0.35 }]}><NavigationSymbol name="chevronRight" color={colors.ink} size={20}/></MotionPressable>
    </View>
    <View style={ui.grid}>
      {t('M,T,W,T,F,S,S', '一,二,三,四,五,六,日').split(',').map((label, index) => <View key={`label-${index}`} style={ui.weekday}><Text style={styles.footnote}>{label}</Text></View>)}
      {cells.map((day, index) => day ? <MotionPressable key={day} accessibilityRole="button" accessibilityLabel={`${parseLocalDate(day)?.toLocaleDateString(locale, { dateStyle: 'full' })}${recorded.has(day) ? t(', workout recorded', '，有训练记录') : ''}`} accessibilityState={{ selected: date === day, disabled: day > today }} disabled={day > today} onPress={() => onDate(day)} style={[ui.day, date === day && { backgroundColor: colors.accentContainer }, day > today && { opacity: 0.35 }]}>
        <Text style={[styles.label, date === day && { color: colors.onAccentContainer }]}>{Number(day.slice(-2))}</Text><View style={[ui.dot, { backgroundColor: recorded.has(day) ? colors.accent : 'transparent' }]}/>
      </MotionPressable> : <View key={`empty-${index}`} style={ui.day}/>)}
    </View>
    <View style={ui.legend}><View style={[ui.dot, { backgroundColor: colors.accent }]}/><Text style={styles.footnote}>{t('Workout recorded', '已记录训练')}</Text></View>
  </Card>;
}
const createStyles = (colors: AppColors, target: number) => StyleSheet.create({
  heading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  arrow: { minHeight: target, minWidth: target, alignItems: 'center', justifyContent: 'center', borderRadius: 22, backgroundColor: colors.soft },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -8 },
  weekday: { width: '14.285714%', alignItems: 'center', paddingVertical: 8 },
  day: { width: '14.285714%', minHeight: target + 8, borderRadius: 16, alignItems: 'center', justifyContent: 'center', gap: 6 },
  dot: { width: 5, height: 5, borderRadius: 3 }, legend: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 4 },
});

import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { daySummary, type DayItem } from '../lib/plan-dashboard';
import { useI18n } from '../lib/i18n';
import { useThemeStyles, type AppColors } from '../theme';
import { DailyItemRow } from './DailyPlanDashboard';
import { Button } from './ui';

type Props = {
  items: DayItem[]; date: string; ready: boolean; busy: boolean; workoutReady: boolean;
  onItem: (item: DayItem) => void; onComplete: (item: DayItem) => void;
  onStart: (items: DayItem[]) => void; onPlan: () => void; onLogMeal: () => void; onFoodDiary: () => void;
  onUnplannedWorkout: () => void; nutrition: React.ReactNode; activeWorkout?: React.ReactNode;
};

/** Today's explicit commitments. Food and workout logs never imply a plan checkmark. */
export function TodayAgenda({ items, date, ready, busy, workoutReady, onItem, onComplete, onStart, onPlan, onLogMeal, onFoodDiary, onUnplannedWorkout, nutrition, activeWorkout }: Props) {
  const { t } = useI18n(); const ui = useThemeStyles(createStyles);
  const [expanded, setExpanded] = useState({ workout: false, meal: false });
  const summary = daySummary(items, date);
  const done = (row: DayItem) => row.progress?.status === 'done' && row.progress.local_date === date;
  const remainingWorkout = summary.workout.filter(row => !(row.progress?.local_date === date && ['done', 'skipped'].includes(row.progress.status)));
  const groupRows = (list: DayItem[], kind: 'workout' | 'meal') => <>{rows(expanded[kind] ? list : list.slice(0, 2))}{list.length > 2 && <Pressable accessibilityRole="button" accessibilityState={{ expanded: expanded[kind] }} onPress={() => setExpanded(value => ({ ...value, [kind]: !value[kind] }))} style={ui.plan}><Text style={ui.link}>{expanded[kind] ? t('Show less', '收起') : t(`View all ${list.length} items`, `查看全部 ${list.length} 项`)}</Text></Pressable>}</>;
  const rows = (list: DayItem[]) => list.map(row => <DailyItemRow key={`${row.plan.id}:${row.plan.version}:${row.index}`} row={row} onPress={() => onItem(row)} trailing={<Pressable accessibilityRole="checkbox" accessibilityLabel={done(row) ? t(`Review ${row.item.label} completion`, `查看${row.item.label}完成状态`) : t(`Mark ${row.item.label} done`, `标记${row.item.label}完成`)} accessibilityState={{ checked: done(row), disabled: busy || !ready }} disabled={busy || !ready} onPress={() => onComplete(row)} style={ui.check}><Text style={[ui.checkMark, done(row) && ui.checked]}>{done(row) ? '✓' : '○'}</Text></Pressable>} />);
  return <>
    <View style={ui.hero}>
      <View style={ui.heroRow}><View style={ui.grow}><Text style={ui.eyebrow}>{t('TODAY AT A GLANCE', '今天，一眼掌握')}</Text><Text style={ui.heroTitle}>{!ready ? t('Loading your day…', '正在整理今天…') : summary.today.length ? summary.done === summary.today.length ? t('Today’s plan is complete', '今天的安排已完成') : t(`${summary.today.length - summary.done} items left today`, `今天还有 ${summary.today.length - summary.done} 项安排`) : t('Make room for your day', '按自己的节奏开始')}</Text></View><Text style={ui.count}>{ready && summary.today.length ? `${summary.done}/${summary.today.length}` : '—'}</Text></View>
      <View style={ui.track} accessibilityRole="progressbar" accessibilityLabel={t('Today’s plan completion', '今日计划完成度')} accessibilityValue={ready ? { min: 0, max: Math.max(1, summary.today.length), now: summary.done } : undefined}><View style={[ui.fill, { width: ready && summary.today.length ? `${summary.done / summary.today.length * 100}%` : '0%' }]} /></View>
      <Text style={ui.caption}>{ready ? t(`${summary.workout.length} movements · ${summary.meals.length} meal items`, `${summary.workout.length} 项训练 · ${summary.meals.length} 项餐食`) : t('Your saved schedule and checkmarks', '读取已保存的安排和完成状态')}</Text>
    </View>
    {activeWorkout}
    <View style={ui.card}>
      <View style={ui.heading}><View style={ui.grow}><Text style={ui.eyebrow}>{t('MOVE', '训练')}</Text><Text style={ui.title}>{t('Today’s training', '今天练什么')}</Text></View><Text style={ui.caption}>{ready ? `${summary.workout.filter(done).length}/${summary.workout.length}` : '—'}</Text></View>
      {ready ? summary.workout.length ? <>{groupRows(summary.workout, 'workout')}{remainingWorkout.length > 0 && !activeWorkout && <View style={ui.action}><Button title={t('Start today’s workout', '开始今天的训练')} disabled={busy || !workoutReady} onPress={() => onStart(remainingWorkout)} /></View>}</> : <><Text style={ui.empty}>{t('No training scheduled. Rest or choose a workout that suits today.', '今天没有安排训练。可以休息，也可以临时选择适合的运动。')}</Text><View style={ui.action}><Button title={t('Choose a workout', '选择训练')} secondary disabled={!workoutReady} onPress={onUnplannedWorkout} /></View></> : <Text style={ui.empty}>{t('Your training schedule will appear here.', '训练安排读取后会显示在这里。')}</Text>}
    </View>
    <View style={ui.card}>
      <View style={ui.heading}><View style={ui.grow}><Text style={ui.eyebrow}>{t('EAT', '饮食')}</Text><Text style={ui.title}>{t('Today’s meals', '今天吃什么')}</Text></View><Text style={ui.caption}>{ready ? `${summary.meals.filter(done).length}/${summary.meals.length}` : '—'}</Text></View>
      {ready ? summary.meals.length ? groupRows(summary.meals, 'meal') : <Text style={ui.empty}>{t('No meals scheduled. You can still record what you eat.', '今天没有安排餐食，仍然可以随时记录吃了什么。')}</Text> : <Text style={ui.empty}>{t('Your meal schedule will appear here.', '餐食安排读取后会显示在这里。')}</Text>}
      <View style={[ui.action, ui.heroRow]}><Button title={t('Record a meal', '记录这一餐')} secondary onPress={onLogMeal} /><Pressable accessibilityRole="button" onPress={onFoodDiary} style={ui.plan}><Text style={ui.link}>{t('Food diary', '饮食记录')} ›</Text></Pressable></View>
    </View>
    {nutrition}
    <View style={ui.foot}><Text style={[ui.caption, ui.grow]}>{t('Checkmarks track your plan. Record eaten portions separately for nutrition totals.', '勾选表示计划完成；营养摄入以另外保存的实际食用份量为准。')}</Text><Pressable accessibilityRole="button" onPress={onPlan} style={ui.plan}><Text style={ui.link}>{t('Edit week', '调整本周')}</Text></Pressable></View>
  </>;
}

const createStyles = (colors: AppColors, target: number) => StyleSheet.create({
  hero: { backgroundColor: colors.successSoft, borderRadius: 22, padding: 18, gap: 12 },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 12 }, grow: { flex: 1, minWidth: 0, gap: 5 },
  eyebrow: { fontSize: 10, letterSpacing: 1.1, fontWeight: '700', color: colors.muted },
  heroTitle: { fontSize: 17, lineHeight: 24, fontWeight: '600', color: colors.ink },
  count: { fontSize: 28, fontWeight: '700', color: colors.success, letterSpacing: -1 },
  track: { height: 6, backgroundColor: colors.soft, borderRadius: 4, overflow: 'hidden' }, fill: { height: '100%', backgroundColor: colors.success },
  caption: { fontSize: 11, lineHeight: 17, color: colors.muted },
  card: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, borderRadius: 22, paddingHorizontal: 14 },
  heading: { minHeight: 67, flexDirection: 'row', alignItems: 'center', gap: 10 }, title: { fontSize: 17, fontWeight: '600', color: colors.ink },
  action: { paddingVertical: 12 }, empty: { color: colors.muted, lineHeight: 21, fontSize: 13, paddingBottom: 6 },
  check: { width: target, minHeight: target, justifyContent: 'center', alignItems: 'center' }, checkMark: { color: colors.muted, fontSize: 26 }, checked: { color: colors.success },
  foot: { flexDirection: 'row', alignItems: 'center', gap: 14 }, plan: { minHeight: target, justifyContent: 'center' }, link: { color: colors.accent, fontWeight: '600', fontSize: 12 },
});

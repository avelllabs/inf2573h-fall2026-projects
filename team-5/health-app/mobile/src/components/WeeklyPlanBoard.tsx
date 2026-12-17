import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MotionPressable as Pressable } from './MotionPressable';
import { NavigationSymbol } from './navigation/NavigationSymbol';
import type { DayItem } from '../lib/plan-dashboard';
import { shiftDate } from '../lib/plan-dashboard';
import { localDate, parseLocalDate } from '../lib/journal-data';
import { summarizePlanningWeek } from '../lib/week-planning';
import { useI18n } from '../lib/i18n';
import { useThemeStyles, type AppColors } from '../theme';
import { DailyItemRow } from './DailyPlanDashboard';

type Props = {
  items: DayItem[];
  date: string;
  onDate: (date: string) => void;
  onItem: (item: DayItem) => void;
  onCreate: (kind: 'workout' | 'meal') => void;
  loading?: boolean;
};

/** Plans is a weekly editor; execution stays in Today and the workout session. */
export function WeeklyPlanBoard({ items, date, onDate, onItem, onCreate, loading = false }: Props) {
  const { t, locale } = useI18n();
  const ui = useThemeStyles(createStyles);
  const week = summarizePlanningWeek(items, date);
  const selected = week.days.find(day => day.date === date);
  const today = localDate();
  const formatDate = (value: string, options: Intl.DateTimeFormatOptions) => parseLocalDate(value)!.toLocaleDateString(locale, options);
  const range = week.days.length ? `${formatDate(week.days[0].date, { month: 'short', day: 'numeric' })} – ${formatDate(week.days[6].date, { month: 'short', day: 'numeric' })}` : t('Choose a date', '请选择日期');
  const allTimesUnknown = week.workoutCount > 0 && week.unknownDurations === week.workoutCount;
  const minutes = loading || allTimesUnknown ? '—' : `${week.knownMinutes.toLocaleString(locale, { maximumFractionDigits: 1 })}${week.unknownDurations ? '+' : ''}`;

  return <View style={ui.board}>
    <View style={ui.heading}>
      <View style={ui.titleGroup}><Text accessibilityRole="header" style={ui.range}>{range}</Text></View>
      <View style={ui.navigation}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Previous week', '上一周')} onPress={() => onDate(shiftDate(date, -7))} style={ui.arrow}><NavigationSymbol name="chevronLeft" color={ui.navigationText.color} size={19}/></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Return to this week', '回到本周')} onPress={() => onDate(today)} style={ui.thisWeek}><Text style={ui.navigationText}>{t('This week', '本周')}</Text></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Next week', '下一周')} onPress={() => onDate(shiftDate(date, 7))} style={ui.arrow}><NavigationSymbol name="chevronRight" color={ui.navigationText.color} size={19}/></Pressable>
      </View>
    </View>
    <View style={ui.metrics} accessibilityLiveRegion="polite">
      <Metric value={loading ? '—' : String(week.trainingDays)} label={t('training days', '天有训练')} />
      <Metric value={minutes} label={t('planned min', '计划分钟')} />
      <Metric value={loading ? '—' : String(week.mealCount)} label={t('planned meals', '餐已安排')} />
    </View>
    {loading ? <Text style={ui.note}>{t('Loading your weekly schedule…', '正在读取本周安排…')}</Text> : week.unknownDurations > 0 && <Text style={ui.note}>{t(`${week.unknownDurations} movement durations still to set`, `还有 ${week.unknownDurations} 项运动待设定时长`)}</Text>}
    <View style={ui.overview}>
      <View style={ui.columns}><Text style={ui.dayColumnHeading}>{t('Day', '日期')}</Text><Text style={ui.columnHeading}>{t('Training', '训练')}</Text><Text style={ui.columnHeading}>{t('Meals', '饮食')}</Text></View>
      {week.days.map(day => {
        const active = day.date === date;
        const isToday = day.date === today;
        const dayLabel = formatDate(day.date, { weekday: 'long', month: 'long', day: 'numeric' });
        const accessibilityLabel = loading ? `${dayLabel}, ${t('loading schedule', '正在读取安排')}` : `${dayLabel}, ${t(`${day.workouts.length} movements, ${day.meals.length} meals`, `${day.workouts.length} 项运动，${day.meals.length} 餐`)}`;
        return <Pressable key={day.date} accessibilityRole="button" accessibilityLabel={accessibilityLabel} accessibilityHint={t('View and edit this day’s schedule', '查看和编辑这一天的安排')} accessibilityState={{ selected: active, busy: loading }} onPress={() => onDate(day.date)} style={[ui.weekRow, active && ui.selectedRow]}>
          <View style={ui.dayCell}><Text style={[ui.weekday, active && ui.selectedText]}>{isToday ? t('Today', '今天') : formatDate(day.date, { weekday: 'short' })}</Text><Text style={[ui.dayNumber, active && ui.selectedText]}>{parseLocalDate(day.date)!.getDate()}</Text></View>
          <SchedulePreview items={day.workouts} loading={loading} kind="workout" selected={active} />
          <SchedulePreview items={day.meals} loading={loading} kind="meal" selected={active} />
        </Pressable>;
      })}
    </View>
    {selected && <View style={ui.details}>
      <View style={ui.detailHeading}><Text style={ui.detailTitle}>{formatDate(date, { weekday: 'long', month: 'short', day: 'numeric' })}</Text><Text style={ui.note}>{t('Tap an item to edit', '点开安排即可编辑')}</Text></View>
      {loading ? <Text style={ui.note}>{t('Your schedule will appear here.', '安排读取后会显示在这里。')}</Text> : <>
        <PlanningGroup key={`${date}:workout`} kind="workout" items={selected.workouts} onItem={onItem} onCreate={() => onCreate('workout')} />
        <PlanningGroup key={`${date}:meal`} kind="meal" items={selected.meals} onItem={onItem} onCreate={() => onCreate('meal')} />
      </>}
    </View>}
  </View>;
}

function Metric({ value, label }: { value: string; label: string }) {
  const ui = useThemeStyles(createStyles);
  return <View style={ui.metric}><Text style={ui.metricValue}>{value}</Text><Text style={ui.metricLabel}>{label}</Text></View>;
}

function SchedulePreview({ items, loading, kind, selected }: { items: DayItem[]; loading: boolean; kind: 'workout' | 'meal'; selected: boolean }) {
  const { t } = useI18n();
  const ui = useThemeStyles(createStyles);
  return <View style={ui.preview}>
    <Text numberOfLines={2} style={[ui.previewTitle, !items.length && ui.emptyPreview, selected && ui.selectedText]}>{loading ? '—' : items[0]?.item.label || t('Not planned', '待安排')}</Text>
    {!loading && items.length > 0 && <Text numberOfLines={1} style={[ui.previewMeta, kind === 'meal' && ui.mealMeta, selected && ui.selectedText]}>{items.length > 1 ? t(`+${items.length - 1} more`, `另有 ${items.length - 1} 项`) : kind === 'workout' ? t('1 movement', '1 项运动') : t('1 meal', '1 餐')}</Text>}
  </View>;
}

function PlanningGroup({ kind, items, onItem, onCreate }: { kind: 'workout' | 'meal'; items: DayItem[]; onItem: (item: DayItem) => void; onCreate: () => void }) {
  const { t } = useI18n();
  const ui = useThemeStyles(createStyles);
  const [expanded, setExpanded] = useState(false);
  const title = kind === 'workout' ? t('Training', '训练') : t('Meals', '饮食');
  return <View style={ui.group}>
    <View style={ui.groupHeader}><Text style={ui.groupTitle}>{title}<Text style={ui.groupCount}>  {items.length}</Text></Text><Pressable accessibilityRole="button" accessibilityLabel={kind === 'workout' ? t('Add training plan for selected day', '为所选日期添加训练计划') : t('Add meal plan for selected day', '为所选日期添加饮食计划')} onPress={onCreate} style={ui.add}><Text style={ui.addText}>{t('+ Add', '+ 添加')}</Text></Pressable></View>
    {items.length ? (expanded ? items : items.slice(0, 3)).map(row => <DailyItemRow key={`${row.plan.id}:${row.plan.version}:${row.index}`} row={row} onPress={() => onItem(row)} />) : <Text style={ui.emptyDetail}>{kind === 'workout' ? t('Make room for movement or leave this day open.', '安排一次运动，也可以留作休息。') : t('Plan what you will eat on this day.', '安排好这一天想吃的餐食。')}</Text>}
    {items.length > 3 && <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setExpanded(!expanded)} style={ui.more}><Text style={ui.addText}>{expanded ? t('Show less', '收起') : t(`Show all ${items.length}`, `查看全部 ${items.length} 项`)}</Text></Pressable>}
  </View>;
}

const createStyles = (colors: AppColors, target: number) => StyleSheet.create({
  board: { gap: 12 }, heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }, titleGroup: { gap: 4, flexShrink: 1 }, range: { color: colors.ink, fontSize: 19, lineHeight: 25, fontWeight: '500' }, navigation: { flexDirection: 'row', alignItems: 'center', borderRadius: 24, backgroundColor: colors.surfaceContainer }, arrow: { minWidth: target, minHeight: target, alignItems: 'center', justifyContent: 'center' }, thisWeek: { minWidth: target, minHeight: target, paddingHorizontal: 4, justifyContent: 'center', alignItems: 'center' }, navigationText: { color: colors.accent, fontSize: 12, fontWeight: '600' },
  metrics: { flexDirection: 'row', borderRadius: 19, paddingVertical: 12, backgroundColor: colors.accentContainer }, metric: { flex: 1, alignItems: 'center', gap: 3 }, metricValue: { color: colors.onAccentContainer, fontSize: 24, lineHeight: 30, fontWeight: '500', fontVariant: ['tabular-nums'] }, metricLabel: { color: colors.onAccentContainer, fontSize: 12, textAlign: 'center' }, note: { color: colors.muted, fontSize: 12, lineHeight: 16 },
  overview: { borderWidth: 1, borderColor: colors.line, borderRadius: 20, overflow: 'hidden', backgroundColor: colors.card }, columns: { flexDirection: 'row', paddingHorizontal: 12, paddingVertical: 10, gap: 10, backgroundColor: colors.surfaceContainer }, dayColumnHeading: { color: colors.muted, width: 48, fontSize: 12, fontWeight: '600' }, columnHeading: { flex: 1, color: colors.muted, fontSize: 12, fontWeight: '600' }, weekRow: { minHeight: 65, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.line }, selectedRow: { backgroundColor: colors.accentContainer }, dayCell: { width: 48, gap: 2 }, weekday: { color: colors.muted, fontSize: 12, lineHeight: 18 }, dayNumber: { color: colors.ink, fontSize: 19, lineHeight: 23, fontWeight: '600' }, selectedText: { color: colors.onAccentContainer }, preview: { flex: 1, minWidth: 0, gap: 3 }, previewTitle: { color: colors.ink, fontSize: 12, lineHeight: 16, fontWeight: '600' }, emptyPreview: { color: colors.muted, fontWeight: '400' }, previewMeta: { color: colors.accent, fontSize: 12, lineHeight: 18 }, mealMeta: { color: colors.warning },
  details: { gap: 10, marginTop: 4 }, detailHeading: { gap: 3 }, detailTitle: { color: colors.ink, fontSize: 16, fontWeight: '700' }, group: { paddingHorizontal: 13, borderWidth: 1, borderColor: colors.line, borderRadius: 20, backgroundColor: colors.card }, groupHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: target, gap: 8 }, groupTitle: { color: colors.ink, fontWeight: '700', fontSize: 14 }, groupCount: { color: colors.muted, fontSize: 12, fontWeight: '400' }, add: { minHeight: target, minWidth: target, paddingLeft: 10, alignItems: 'center', justifyContent: 'center' }, addText: { color: colors.accent, fontWeight: '600', fontSize: 12 }, emptyDetail: { color: colors.muted, fontSize: 12, lineHeight: 18, paddingBottom: 12 }, more: { minHeight: target, alignItems: 'center', justifyContent: 'center' },
});

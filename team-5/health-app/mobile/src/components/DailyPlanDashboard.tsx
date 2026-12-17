import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { MotionPressable as Pressable } from './MotionPressable';
import type { DayItem } from '../lib/plan-dashboard';
import { daySummary } from '../lib/plan-dashboard';
import { decodeMeal } from '../lib/meal-editor';
import { prescriptionSummary } from '../lib/workout-editor';
import { useI18n } from '../lib/i18n';
import { ExerciseThumbnail } from './ExerciseThumbnail';
import { PlanFoodImage, hasPlanFoodImage } from './PlanFoodImage';
import { DateRail } from './DateRail';
import { useAppTheme, useThemeStyles, type AppColors } from '../theme';

export function DailyPlanDashboard({ items, date, onDate, onItem, onCreate, onStart, loading = false }: { items: DayItem[]; date: string; onDate: (date: string) => void; onItem: (item: DayItem) => void; onCreate: (kind: 'workout' | 'meal') => void; onStart?: (item: DayItem) => void; loading?: boolean }) {
 const { colors } = useAppTheme();
 const ui = useThemeStyles(createUiStyles);

  const { t } = useI18n();
  const summary = daySummary(items, date);
  const counts = items.reduce<Record<string, number>>((result, row) => { if (row.date) result[row.date] = (result[row.date] ?? 0) + 1; return result; }, {});
  return <View style={{ gap: 24 }}>
    <DateRail date={date} onDate={onDate} counts={counts} ready={!loading} />
    <View style={ui.stats}><Metric value={loading ? '—' : String(summary.workout.length)} label={t('movements', '项运动')} /><Metric value={loading ? '—' : `${summary.minutes}${summary.unknownMinutes ? '+' : ''}`} label={t('planned min', '计划分钟')} /><Metric value={loading ? '—' : String(summary.meals.length)} label={t('meals', '餐饮食')} /></View>
    {!loading && summary.unknownMinutes > 0 && <Text style={ui.note}>{t(`${summary.unknownMinutes} movement durations still to set`, `还有 ${summary.unknownMinutes} 项运动待设定时长`)}</Text>}
    <AgendaCard title={t('Movement', '今天练什么')} accent={colors.accent} items={summary.workout} empty={t('No movement scheduled for this date.', '这一天还没有安排运动。')} onItem={onItem} onCreate={() => onCreate('workout')} onStart={onStart} />
    <AgendaCard title={t('On your table', '今天吃什么')} accent={colors.warning} items={summary.meals} empty={t('No meals scheduled for this date.', '这一天还没有安排餐食。')} onItem={onItem} onCreate={() => onCreate('meal')} />
  </View>;
}
function Metric({ value, label }: { value: string; label: string }) {
 const ui = useThemeStyles(createUiStyles);
 return <View style={ui.metric}><Text style={ui.metricValue}>{value}</Text><Text style={ui.metricLabel}>{label}</Text></View>; }
function AgendaCard({ title, accent, items, empty, onItem, onCreate, onStart }: { title: string; accent: string; items: DayItem[]; empty: string; onItem: (item: DayItem) => void; onCreate: () => void; onStart?: (item: DayItem) => void }) {
 const { styles } = useAppTheme();
 const ui = useThemeStyles(createUiStyles);

  const { t } = useI18n(); const [all, setAll] = useState(false);
  return <View style={ui.card}>
    <View style={ui.cardHeader}><View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}><Text style={ui.cardTitle}>{title}</Text><Text style={ui.count}>{items.length}</Text></View><Pressable accessibilityRole="button" accessibilityLabel={t(`Add ${title}`, `添加${title}`)} onPress={onCreate} style={ui.add}><Svg width={22} height={22} viewBox="0 0 24 24" fill="none"><Path d="M12 5v14M5 12h14" stroke={accent} strokeWidth={1.5} strokeLinecap="round" /></Svg></Pressable></View>
    {items.length ? (all ? items : items.slice(0, 3)).map(row => <DailyItemRow key={`${row.plan.id}:${row.index}`} row={row} onPress={() => onItem(row)} trailing={onStart && <Pressable accessibilityRole="button" accessibilityLabel={t(`Start ${row.item.label}`, `开始${row.item.label}`)} onPress={() => onStart(row)} style={{ minWidth: 48, minHeight: 48, justifyContent: 'center', alignItems: 'center' }}><Text style={ui.link}>{t('Start','开始')}</Text></Pressable>} />) : <Text style={[styles.footnote, { paddingBottom: 12 }]}>{empty}</Text>}
    {items.length > 3 && <Pressable accessibilityRole="button" accessibilityState={{ expanded: all }} onPress={() => setAll(!all)} style={ui.more}><Text style={ui.link}>{all ? t('Show less', '收起') : t(`View all ${items.length}`, `查看全部 ${items.length} 项`)}</Text></Pressable>}
  </View>;
}
export function DailyItemRow({ row, onPress, trailing, compact = false }: { row: DayItem; onPress: () => void; trailing?: React.ReactNode; compact?: boolean }) {
 const { colors } = useAppTheme();
 const ui = useThemeStyles(createUiStyles);

  const { t, language } = useI18n(); const recipe = row.plan.kind === 'meal' ? row.item.recipe ?? decodeMeal(row.item.details) : null;
  const done = row.progress?.status === 'done' && row.progress.local_date === row.date;
  const thumbnailSize = compact ? 48 : 76;
  return <View style={ui.itemRow}><Pressable accessibilityRole="button" accessibilityLabel={`${row.item.label}, ${t('view details', '查看详情')}`} onPress={onPress} style={[ui.item, compact && ui.itemCompact]}>
    <View style={[ui.thumbnail, compact && ui.thumbnailCompact]}>{row.item.exercise ? <ExerciseThumbnail exerciseId={row.item.exercise.exercise_id} width={thumbnailSize} height={thumbnailSize} /> : row.plan.kind === 'meal' && hasPlanFoodImage(row.item.label,row.item.recipe) ? <PlanFoodImage name={row.item.label} recipe={row.item.recipe} width={thumbnailSize} height={thumbnailSize} borderRadius={16} /> : <KindIcon meal={row.plan.kind === 'meal'} color={colors.muted} />}</View>
    <View style={{ flex: 1, minWidth: 0, gap: 2 }}><Text numberOfLines={2} style={ui.itemTitle}>{row.item.label}</Text><Text numberOfLines={compact ? 2 : 1} style={ui.itemMeta}>{recipe ? `${recipe.slot} · ${recipe.mode === 'out' ? t('Eating out', '外食') : t('Home cooking', '自己做')}` : row.plan.kind === 'workout' ? prescriptionSummary(row.item, language) || row.plan.title : row.item.day}</Text></View>
    <View style={{ alignItems: 'flex-end', gap: 3 }}>{row.plan.kind === 'workout' && row.item.minutes != null && <Text style={ui.duration}>{`${row.item.minutes} ${t('min', '分钟')}`}</Text>}<Svg width={18} height={18} viewBox="0 0 24 24" fill="none"><Path d={done ? 'M5 12l4 4L19 6' : 'M9 5l7 7-7 7'} stroke={done ? colors.success : colors.muted} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" /></Svg></View>
  </Pressable>{trailing}</View>;
}
function KindIcon({ meal, color }: { meal: boolean; color: string }) {
  return <Svg width={30} height={30} viewBox="0 0 32 32" fill="none">{meal ? <><Path d="M5 15h22c0 8-4 12-11 12S5 23 5 15Z" stroke={color} strokeWidth={1.4} /><Path d="m13 5-2 5m8-5-2 5" stroke={color} strokeWidth={1.4} strokeLinecap="round" /></> : <Path d="M10 16h12M6 10v12m4-15v18m12-18v18m4-15v12" stroke={color} strokeWidth={1.6} strokeLinecap="round" />}</Svg>;
}
const createUiStyles = (colors: AppColors, target: number) => StyleSheet.create({
  dateTitle: { color: colors.ink, fontSize: 18, fontWeight: '600' }, arrow: { minWidth: target, minHeight: target, alignItems: 'center', justifyContent: 'center' }, arrowText: { fontSize: 24, color: colors.accent }, today: { fontSize: 12, fontWeight: '600', color: colors.accent },
  week: { flexDirection: 'row', gap: 2 }, day: { flex: 1, minWidth: 0, borderRadius: 16, minHeight: 54, alignItems: 'center', justifyContent: 'center', gap: 3, backgroundColor: colors.surfaceContainer }, daySelected: { backgroundColor: colors.accent }, weekday: { fontSize: 10, color: colors.muted }, dayNumber: { fontSize: 17, fontWeight: '600', color: colors.ink }, white: { color: colors.onAccent }, dot: { width: 3, height: 3, borderRadius: 2 },
  stats: { flexDirection: 'row', paddingVertical: 8 }, metric: { flex: 1, alignItems: 'center', gap: 4 }, metricValue: { fontSize: 22, fontWeight: '400', color: colors.ink }, metricLabel: { fontSize: 12, color: colors.muted }, note: { marginTop: -8, fontSize: 12, color: colors.muted },
  card: { gap: 8 }, cardHeader: { minHeight: target, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, cardTitle: { fontSize: 18, fontWeight: '500', color: colors.ink }, count: { fontSize: 12, color: colors.muted }, add: { minWidth: target, minHeight: target, alignItems: 'flex-end', justifyContent: 'center' },
  itemCompact: { gap: 10, minHeight: 68 }, thumbnailCompact: { width: 48, height: 48, borderRadius: 12 },
  itemRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8 }, item: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 84 }, thumbnail: { width: 76, height: 76, backgroundColor: colors.surfaceContainer, borderRadius: 16, overflow: 'hidden', justifyContent: 'center', alignItems: 'center' }, itemTitle: { fontSize: 16, lineHeight: 22, fontWeight: '500', color: colors.ink }, itemMeta: { fontSize: 12, lineHeight: 18, color: colors.muted }, duration: { fontSize: 11, color: colors.muted, fontWeight: '400' }, chevron: { fontSize: 17, color: colors.muted }, more: { minHeight: target, justifyContent: 'center', alignItems: 'center' }, link: { fontSize: 13, color: colors.accent, fontWeight: '500' },
});

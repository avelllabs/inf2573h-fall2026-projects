import React, { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import type { FoodEntry } from '../../../shared/nutrition';
import type { Activity, Meal } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { parseLocalDate } from '../lib/journal-data';
import { INSIGHT_MIN_LOGGED_DAYS, recentInsightWindow, summarizeRecentInsights, type InsightCoverage } from '../lib/recent-insights';
import { loadFoodEntriesRange } from '../lib/nutrition-api';
import { useAppTheme } from '../theme';
import { Button } from './ui';

export type TodayInsightsProps = {
  meals: readonly Meal[]; activities: readonly Activity[];
  coverage?: InsightCoverage; dataState?: 'ready' | 'loading' | 'error'; now?: Date;
  onLogMeal?: () => void; onLogActivity?: () => void; disabled?: boolean;
};

export function TodayInsights({ meals, activities, coverage = 'preview', dataState = 'ready', now, onLogMeal, onLogActivity, disabled = false }: TodayInsightsProps) {
  const { t, locale } = useI18n();
  const { colors, styles } = useAppTheme();
  const [reportOpen, setReportOpen] = useState(false);
  const [foodEntries, setFoodEntries] = useState<FoodEntry[]>([]);
  const [foodState, setFoodState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [retry, setRetry] = useState(0);
  const { startDate, endDate } = recentInsightWindow(now);
  useFocusEffect(useCallback(() => {
    // A records refresh or focus return also refreshes the independent food log.
    void meals; void activities; void retry;
    let active = true;
    setFoodEntries([]); setFoodState('loading');
    loadFoodEntriesRange(startDate, endDate).then(rows => {
      if (active) { setFoodEntries(rows); setFoodState('ready'); }
    }).catch(() => { if (active) setFoodState('error'); });
    return () => { active = false; };
  }, [startDate, endDate, meals, activities, retry]));
  const cardStyle = [layout.card, { backgroundColor: colors.card, borderColor: colors.line }];
  if (dataState !== 'ready') return <View style={cardStyle}><Text accessibilityRole="header" style={styles.title}>{t('Recent insights', '最近的小发现')}</Text><Text style={styles.body}>{dataState === 'loading' ? t('Loading your recent records…', '正在读取最近的记录…') : t('Recent records could not load. Your saved records have not changed; refresh to try again.', '最近的记录暂时无法加载。已保存的记录没有改变，可刷新后重试。')}</Text></View>;
  const effectiveCoverage = foodState === 'ready' ? coverage : 'preview';
  const summary = summarizeRecentInsights(meals, activities, { now, coverage: effectiveCoverage, foodEntries });
  const shortDate = (date: string) => parseLocalDate(date)!.toLocaleDateString(locale, { month: 'short', day: 'numeric' });
  const metrics = [
    { label: t('Food days', '餐食天数'), count: summary.mealDays },
    { label: t('Activity days', '活动天数'), count: summary.activityDays },
  ];
  return <View style={cardStyle}>
    <View style={layout.heading}><Text accessibilityRole="header" style={styles.title}>{t('Recent insights', '最近的小发现')}</Text><Text style={styles.footnote}>{shortDate(summary.startDate)} – {shortDate(summary.endDate)} · {t('7 local days', '本地 7 天')}</Text></View>
    <View style={layout.metrics}>{metrics.map(metric => <View key={metric.label} style={[layout.metric, { backgroundColor: colors.soft }]}><Text style={[styles.title, layout.count]}>{metric.count}<Text style={styles.footnote}> / 7</Text></Text><Text style={[styles.footnote, layout.metricLabel]}>{metric.label}</Text></View>)}</View>
    {effectiveCoverage === 'preview' ? <Text style={styles.footnote}>{t('Based on the records loaded here; some recent entries may be missing from this preview.', '依据当前已加载的记录，预览可能未包含所有近期条目。')}</Text> : null}
    {foodState === 'loading' ? <Text style={styles.footnote}>{t('Loading your food entries…', '正在读取饮食条目…')}</Text> : null}
    {foodState === 'error' ? <View style={{ gap: 6 }}><Text style={styles.footnote}>{t('Some food records could not load, so these counts may be incomplete.', '部分饮食记录未能读取，下方统计可能不完整。')}</Text><Button title={t('Retry food records', '重新读取饮食记录')} secondary onPress={() => setRetry(value => value + 1)} /></View> : null}
    {summary.mealReady ? <View style={layout.insight}><Text style={styles.label}>{t('Food · keep an idea handy', '餐食 · 留一个喜欢的选择')}</Text><Text style={[styles.body, layout.advice]}>{t(`${summary.mealCount} entries across ${summary.mealDays} days. Keep a meal you enjoyed as an easy option for a busy day.`, `${summary.mealDays} 天里保存了 ${summary.mealCount} 条记录。记住一道喜欢的餐食，忙碌时多一个选择。`)}</Text></View> : null}
    {summary.activityReady ? <View style={layout.insight}><Text style={styles.label}>{t('Movement · your time adds up', '活动 · 时间正在累积')}</Text><Text style={[styles.body, layout.advice]}>{t(`${summary.activityMinutes.toLocaleString(locale)} recorded minutes. Revisit a movement you enjoyed when it fits, with room for rest too.`, `已记录 ${summary.activityMinutes.toLocaleString(locale)} 分钟。方便时再做一次喜欢的活动，也给休息留出空间。`)}</Text></View> : null}
    {!summary.reportReady ? <View style={layout.encouragement}>
      <Text style={[styles.body, layout.compactCopy]}>{t(`Food and activity on ${INSIGHT_MIN_LOGGED_DAYS} days each unlock a summary. The dates can differ.`, `餐食和活动各记录 ${INSIGHT_MIN_LOGGED_DAYS} 天，即可查看小报告，两者日期可以不同。`)}</Text>
      <Text style={styles.footnote}>{t(`Food ${Math.min(summary.mealDays, INSIGHT_MIN_LOGGED_DAYS)}/${INSIGHT_MIN_LOGGED_DAYS} days · Activity ${Math.min(summary.activityDays, INSIGHT_MIN_LOGGED_DAYS)}/${INSIGHT_MIN_LOGGED_DAYS} days`, `餐食 ${Math.min(summary.mealDays, INSIGHT_MIN_LOGGED_DAYS)}/${INSIGHT_MIN_LOGGED_DAYS} 天 · 活动 ${Math.min(summary.activityDays, INSIGHT_MIN_LOGGED_DAYS)}/${INSIGHT_MIN_LOGGED_DAYS} 天`)}</Text>
    </View> : <>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: reportOpen }} aria-expanded={reportOpen} onPress={() => setReportOpen(value => !value)} style={[layout.reportButton, { borderColor: colors.line }]}><Text style={[styles.label, { color: colors.accent }]}>{reportOpen ? t('Close seven-day summary', '收起七日小报告') : t('View your seven-day summary', '查看七日小报告')}</Text><Text style={{ color: colors.accent }}>{reportOpen ? '−' : '+'}</Text></Pressable>
      {reportOpen ? <View style={layout.report}>
        {summary.days.map(day => <View key={day.date} style={[layout.reportRow, { borderColor: colors.line }]}><Text style={styles.footnote}>{shortDate(day.date)}</Text><Text style={[styles.footnote, layout.reportNumbers]}>{t(`${day.meals} food entries · ${day.activities} activities · ${day.activityMinutes.toLocaleString(locale)} min`, `${day.meals} 条餐食 · ${day.activities} 条活动 · ${day.activityMinutes.toLocaleString(locale)} 分钟`)}</Text></View>)}
      </View> : null}
    </>}
    <Text style={[styles.footnote, layout.disclaimer]}>{t('Logs only. Gaps don’t mean missed meals or inactivity.', '只看已记录内容；空白不代表没吃饭或没活动。')}</Text>
    {onLogMeal || onLogActivity ? <View style={styles.row}>{onLogMeal ? <Button title={t('+ Food record', '+ 记录餐食')} secondary disabled={disabled} onPress={onLogMeal}/> : null}{onLogActivity ? <Button title={t('+ Activity record', '+ 记录活动')} secondary disabled={disabled} onPress={onLogActivity}/> : null}</View> : null}
  </View>;
}

const layout = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 22, padding: 16, gap: 10 }, heading: { gap: 2 },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, metric: { flex: 1, minWidth: 115, minHeight: 52, paddingVertical: 8, paddingHorizontal: 10, borderRadius: 14, gap: 7, flexDirection: 'row', alignItems: 'center' }, count: { fontSize: 21 }, metricLabel: { flex: 1, lineHeight: 16 },
  insight: { gap: 5 }, advice: { fontSize: 14, lineHeight: 21 }, encouragement: { gap: 3 }, compactCopy: { fontSize: 13, lineHeight: 19 }, disclaimer: { lineHeight: 16 }, reportButton: { minHeight: 48, borderTopWidth: 1, paddingTop: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  report: { gap: 4 }, reportRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', borderBottomWidth: 1, paddingVertical: 7, gap: 12 }, reportNumbers: { textAlign: 'right', flex: 1 },
});

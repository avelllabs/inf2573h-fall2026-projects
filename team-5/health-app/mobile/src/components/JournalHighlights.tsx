import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MotionPressable as Pressable } from './MotionPressable';
import { useI18n } from '../lib/i18n';
import type { JournalProgressSummary } from '../lib/journal-progress';
import { useAppTheme, useThemeStyles, type AppColors } from '../theme';
import { NavigationSymbol } from './navigation/NavigationSymbol';

export type JournalMonthlyActuals = { movementDays: number; foodRecords: number; foodDays: number; foodPartial: boolean; averageSleep: number | null; sleepDays: number };

export function JournalHighlights({ summary, loggedMinutes, hasSchedule, actuals }: { summary: JournalProgressSummary; loggedMinutes: number; hasSchedule: boolean; actuals: JournalMonthlyActuals }) {
 const { colors, styles } = useAppTheme();
 const ui = useThemeStyles(createUiStyles);

  const { t, locale } = useI18n();
  const [showMethod, setShowMethod] = useState(false);
  const number = (value: number) => value.toLocaleString(locale, { maximumFractionDigits: 1 });
  const scheduled = [...summary.days.values()].reduce((total, day) => total + day.scheduled, 0);
  const scheduledDone = [...summary.days.values()].reduce((total, day) => total + day.scheduledDone, 0);
  const percent = scheduled ? Math.round(scheduledDone / scheduled * 100) : null;
  return <View style={ui.container}>
    <View style={ui.completion}>
      <View style={ui.footer}><Text style={ui.heading}>{t('Plan follow-through', '计划完成情况')}</Text><Text style={ui.percent}>{percent === null ? '—' : `${percent}%`}</Text></View>
      <View style={ui.track}><View style={[ui.fill, { width: `${percent ?? 0}%` }]} /></View>
      <Text style={styles.footnote}>{scheduled ? t(`${scheduledDone} / ${scheduled} dated items completed`, `${scheduledDone} / ${scheduled} 项已排期安排完成`) : t('No dated items yet · undated does not mean missed', '暂无已排期项目 · 未排期不算未完成')}</Text>
    </View>
    <View style={ui.grid}>
      <Stat value={number(loggedMinutes)} unit={t('min', '分钟')} label={t('Movement recorded', '实际运动记录')} detail={t(`Across ${actuals.movementDays} days`, `来自 ${actuals.movementDays} 天的记录`)} />
      <Stat value={number(actuals.foodDays)} unit={t('days', '天')} label={t('Food recorded', '饮食记录日')} detail={t(`${actuals.foodRecords} entries${actuals.foodPartial ? ' · partial data' : ''}`, `${actuals.foodRecords} 条记录${actuals.foodPartial ? ' · 部分数据' : ''}`)} />
      <Stat value={actuals.averageSleep === null ? '—' : number(actuals.averageSleep)} unit={t('h', '小时')} label={t('Average sleep', '平均睡眠')} detail={t(`${actuals.sleepDays} recorded nights`, `${actuals.sleepDays} 晚的记录`)} />
      <Stat value={number(hasSchedule ? summary.scheduleCompletedDays : summary.completedDays)} unit={t('days', '天')} label={hasSchedule ? t('Schedule completed', '完成当日安排') : t('Completion days', '有完成记录的日子')} detail={hasSchedule ? t('All dated items done', '当日已排期项目全部完成') : t('At least one item done', '至少一项已完成')} />
    </View>
    <Pressable accessibilityRole="button" accessibilityLabel={t('Plan details & counting method', '计划详情与统计方式')} accessibilityState={{ expanded: showMethod }} onPress={() => setShowMethod(value => !value)} style={ui.methodButton}><Text style={ui.link}>{t('How this is counted', '统计方式')}</Text><NavigationSymbol name={showMethod ? 'minus' : 'plus'} color={colors.accent} size={16}/></Pressable>
    {summary.unresolvedItems + summary.unclassifiedWorkoutItems + summary.incompleteStrengthItems + summary.incompleteCardioItems > 0 && <Text style={styles.footnote}>{t('Some completed items have no usable historical prescription. Totals include only the details available.', '部分已完成项目缺少可用的历史训练参数，累计值仅包含可核实的部分。')}</Text>}
    {showMethod && <View style={ui.method}>
      <Text style={styles.footnote}>{t('Saved records only. Missing days are not assumed to be zero, rest, or a missed goal. Schedule completion compares known dated items with marks saved for that same date; future dates are excluded.', '仅统计已保存的记录，空白日期不会被视为零、休息或未达标。完成度按可核实的已排期项目与同日完成标记比较，不含未来日期。')}</Text>
      <View style={ui.grid}>
        <Stat value={summary.volumeItems ? number(summary.prescribedVolumeKg) : '—'} unit="kg" label={t('Completed plan load', '已完成计划负荷')} detail={t('Prescribed sets × reps × kg', '处方组数 × 次数 × 千克')} />
        <Stat value={summary.cardioItems ? number(summary.cardioMinutes) : '—'} unit={t('min', '分钟')} label={t('Completed cardio plan', '已完成有氧计划')} detail={t('Prescribed time, marked done', '已标完成项目的计划时长')} />
      </View>
      <Text style={styles.footnote}>{t(`Meal-plan participation: ${number(summary.mealPlanDays)} days. All known dated meals completed: ${number(summary.completedMealDays)} days.`, `餐食计划参与 ${number(summary.mealPlanDays)} 天；可核实的当日餐食全部完成 ${number(summary.completedMealDays)} 天。`)}</Text>
      <Text style={styles.footnote}>{t('Only your Done marks count as completions. Partial and skipped remain in the calendar. A complete schedule day means every explicitly dated item was marked Done on that same date; undated items are not inferred.', '只有“已完成”计入完成数；部分完成和跳过会保留在日历中。完成当日安排表示明确排在该日的项目都在同一天标记完成；不会推测未排期项目。')}</Text>
      <Text style={styles.footnote}>{t('Journal includes today and earlier dates. Saved schedule dates take priority over dates written in an item. Current plan versions and historical versions with saved participation are used; older untouched replacements on the same date are not additional obligations. Unknown versions remain unmeasured.', '日记只回顾今天及过去。单独保存的排期优先于项目内日期；使用当前计划与有参与记录的历史版本，同一天已被新版替代且未参与的旧版不会增加待完成数。无法核实的版本不会推算数值。')}</Text>
      <Text style={styles.footnote}>{t('Load is sets × reps × entered kg from the exact completed plan version. It is prescribed volume, not an actual lifting log. Unknown loads and body weight are excluded; no per-hand or per-side multiplier is assumed.', '负荷按完成时的计划版本计算：组数 × 次数 × 所填 kg。这是已完成处方的累计值，不是实际举铁组记录。未知重量和体重不计入，也不推测单双手或单双侧倍数。')}</Text>
      <Text style={styles.footnote}>{t('Cardio counts planned minutes only for resolved cardio exercises marked Done. Activity logs remain separate, so the same effort is never added twice. A meal-plan day records participation, not a judgment about food quality or a diet streak.', '有氧仅累计动作库中有氧项目的计划分钟数，且需明确标记完成。实际运动日志单独显示，避免重复相加。餐食参与日代表执行了餐食安排，不评价食物好坏，也不推算连续饮食天数。')}</Text>
    </View>}
  </View>;
}

function Stat({ value, unit, label, detail }: { value: string; unit: string; label: string; detail: string }) {
 const ui = useThemeStyles(createUiStyles);

  return <View style={ui.stat}><Text style={ui.label}>{label}</Text><View style={ui.valueRow}><Text style={ui.value} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.65}>{value}</Text><Text style={ui.unit}>{unit}</Text></View><Text style={ui.detail}>{detail}</Text></View>;
}
const createUiStyles = (colors: AppColors, target: number) => StyleSheet.create({
  container: { gap: 12 }, completion: { gap: 10, paddingBottom: 5 },
  percent: { color: colors.accent, fontSize: 32, fontWeight: '400', letterSpacing: -1 },
  track: { height: 3, backgroundColor: colors.line, borderRadius: 2, overflow: 'hidden' }, fill: { height: 3, backgroundColor: colors.accent, borderRadius: 2 },
  heading: { fontSize: 16, lineHeight: 22, fontWeight: '500', color: colors.ink },
  grid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 20, rowGap: 8 },
  stat: { width: '44%', flexGrow: 1, minWidth: 0, paddingVertical: 16, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, gap: 6 },
  valueRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', gap: 5 },
  value: { fontSize: 32, lineHeight: 38, fontWeight: '400', letterSpacing: -0.7, color: colors.ink, maxWidth: '100%', flexShrink: 1 }, unit: { fontSize: 12, color: colors.muted },
  label: { fontSize: 14, lineHeight: 20, fontWeight: '600', color: colors.ink }, detail: { fontSize: 12, lineHeight: 18, color: colors.muted },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 },
  methodButton: { minHeight: target, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }, link: { color: colors.accent, fontSize: 12, fontWeight: '600' },
  method: { backgroundColor: colors.paper, padding: 14, borderRadius: 16, gap: 9 },
});

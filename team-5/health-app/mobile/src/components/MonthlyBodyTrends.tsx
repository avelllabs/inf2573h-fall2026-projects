import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MotionPressable as Pressable } from './MotionPressable';
import { NavigationSymbol } from './navigation/NavigationSymbol';
import { router } from 'expo-router';
import Svg, { Circle, Line, Polyline } from 'react-native-svg';
import type { BodyRecord } from '../../../shared/body';
import { bodyMetricTrend, type BodyTrendPoint } from '../lib/monthly-body';
import { useI18n } from '../lib/i18n';
import { useAppTheme, useThemeStyles, type AppColors } from '../theme';
import { Button, Card } from './ui';

export function MonthlyBodyTrends({ rows, error, onRetry }: { rows: BodyRecord[]; error: string; onRetry: () => void }) {
  const { t, locale } = useI18n();
  const { colors, styles } = useAppTheme();
  const ui = useThemeStyles(createUiStyles);
  const weight = bodyMetricTrend(rows, 'weight_kg');
  const waist = bodyMetricTrend(rows, 'waist_cm');
  const bmi = bodyMetricTrend(rows, 'bmi');
  const number = (value: number) => value.toLocaleString(locale, { maximumFractionDigits: 2 });
  const change = (value: number) => `${value > 0 ? '+' : ''}${number(value)}`;
  return <Card>
    <View style={styles.row}>
      <View style={{ flex: 1, gap: 4 }}><Text accessibilityRole="header" style={styles.title}>{t('Your month in measurements', '这个月的身体变化')}</Text></View>
      <Pressable accessibilityRole="button" onPress={() => router.push('/body')} style={ui.open}><Text style={ui.link}>{t('History', '历史')}</Text><NavigationSymbol name="arrowUpRight" color={colors.accent} size={16}/></Pressable>
    </View>
    {error ? <><Text style={styles.body}>{t('Body records could not load. Your other monthly records are still available.', '暂时无法读取身体记录，其他月度记录仍可查看。')}</Text><Button title={t('Retry body records', '重新读取身体记录')} secondary onPress={onRetry} /></> : <>
      <View style={ui.metrics}>
        {[{ key: 'weight', label: t('Weight', '体重'), unit: 'kg', trend: weight }, { key: 'waist', label: t('Waist', '腰围'), unit: 'cm', trend: waist }, { key: 'bmi', label: 'BMI', unit: '', trend: bmi }].map(({ key, label, unit, trend }) => <View key={key} style={ui.metric}>
          <Text style={styles.footnote}>{label}</Text><Text style={ui.value} numberOfLines={1} adjustsFontSizeToFit>{trend.last ? number(trend.last.value) : '—'} <Text style={ui.unit}>{unit}</Text></Text>
          <Text style={ui.detail}>{trend.change !== null ? t(`${change(trend.change)} from first`, `较首次 ${change(trend.change)}`) : t('Needs 2 measured days', '需要两天的测量')}</Text>
          {trend.last && <Text style={ui.detail}>{trend.last.date.slice(5)}</Text>}
        </View>)}
      </View>
      {weight.points.length > 1 ? <>
        <View style={styles.row}><Text style={styles.footnote}>{t('Weight · measured days', '体重 · 实际测量日期')}</Text><Text style={styles.footnote}>{number(Math.min(...weight.points.map(point => point.value)))}–{number(Math.max(...weight.points.map(point => point.value)))} kg</Text></View>
        <WeightPlot points={weight.points} color={colors.accent} line={colors.line} label={t(`Weight: ${number(weight.first!.value)} kg on ${weight.first!.date} to ${number(weight.last!.value)} kg on ${weight.last!.date}`, `体重：${weight.first!.date} 为 ${number(weight.first!.value)} 千克，${weight.last!.date} 为 ${number(weight.last!.value)} 千克`)} />
        <View style={styles.row}><Text style={styles.footnote}>{weight.first!.date.slice(5)}</Text><Text style={styles.footnote}>{weight.last!.date.slice(5)}</Text></View>
      </> : <View style={ui.empty}><Text style={styles.body}>{rows.length ? t('Keep recording on different days to see your monthly pattern.', '继续在不同日期记录，就能看到月度变化。') : t('No measurements in this month yet. Your next record is a place to begin.', '这个月还没有身体测量，从下一次记录开始积累。')}</Text></View>}
      <Text style={styles.footnote}>{t('Latest measured value for each date; changes compare the first and last measured days in this month. Missing values stay blank. BMI uses height and weight saved together.', '每个日期取该项最后一次实测值；变化比较本月首次与末次测量，缺失值不补齐。BMI 使用同次保存的身高和体重。')}</Text>
    </>}
  </Card>;
}

function WeightPlot({ points, color, line, label }: { points: BodyTrendPoint[]; color: string; line: string; label: string }) {
  const values = points.map(point => point.value), min = Math.min(...values), span = Math.max(1, Math.max(...values) - min);
  const times = points.map(point => new Date(`${point.date}T12:00:00Z`).getTime()), elapsed = Math.max(1, times.at(-1)! - times[0]);
  const coordinates = points.map((point, index) => ({ x: 10 + 280 * (times[index] - times[0]) / elapsed, y: 80 - 62 * (point.value - min) / span }));
  return <Svg width="100%" height={94} viewBox="0 0 300 94" accessibilityLabel={label} accessibilityRole="image">
    <Line x1={10} y1={80} x2={290} y2={80} stroke={line} strokeWidth={1} />
    <Line x1={10} y1={18} x2={290} y2={18} stroke={line} strokeWidth={1} strokeDasharray="3 5" />
    <Polyline points={coordinates.map(point => `${point.x},${point.y}`).join(' ')} fill="none" stroke={color} strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" />
    {coordinates.map((point, index) => <Circle key={points[index].date} cx={point.x} cy={point.y} r={3.5} fill={color} />)}
  </Svg>;
}

const createUiStyles = (colors: AppColors, target: number) => StyleSheet.create({
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 }, metric: { flex: 1, minWidth: 120, paddingVertical: 12, gap: 5, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  value: { color: colors.ink, fontSize: 24, fontWeight: '500', fontVariant: ['tabular-nums'], letterSpacing: -0.6 }, unit: { fontSize: 12, fontWeight: '400', color: colors.muted },
  detail: { color: colors.muted, fontSize: 12, lineHeight: 18 }, empty: { backgroundColor: colors.paper, borderRadius: 16, padding: 14 },
  open: { minHeight: target, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingLeft: 8 }, link: { fontSize: 13, fontWeight: '600', color: colors.accent },
});

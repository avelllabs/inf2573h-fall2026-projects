import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { NutritionTarget, NutritionTotals } from '../../../shared/nutrition';
import { nutritionProgress } from '../lib/nutrition-progress';
import { useI18n } from '../lib/i18n';
import { useThemeStyles, type AppColors } from '../theme';
import { nutrientAmount } from './NutritionFactsTable';

export type NutritionProgressProps = {
  totals: NutritionTotals | null;
  target: NutritionTarget | null;
  status?: 'loading' | 'ready' | 'error';
  /** Future dates show saved goals without suggesting an intake record exists. */
  goalsOnly?: boolean;
};

export function NutritionProgress({ totals, target, status = 'ready', goalsOnly = false }: NutritionProgressProps) {
  const { t } = useI18n();
  const ui = useThemeStyles(createStyles);
  const metrics = nutritionProgress(status === 'ready' ? totals : null, target);
  return <View style={ui.root}>
    <View style={ui.grid}>{metrics.map(metric => {
      const label = t(metric.label, metric.zh);
      const recorded = status === 'loading' ? '…' : `${nutrientAmount(metric.recorded)}${metric.partial ? '+' : ''}`;
      const goal = status === 'loading' ? '…' : nutrientAmount(metric.goal);
      const overText = metric.over && !goalsOnly ? t(`${metric.partial ? 'At least ' : ''}${nutrientAmount(metric.overAmount)} ${metric.unit} over goal`, `${metric.partial ? '至少' : ''}超出目标 ${nutrientAmount(metric.overAmount)} ${metric.unit}`) : '';
      const recordedText = metric.recorded === null ? t('amount unknown', '摄入量未知') : t(`${metric.partial ? 'at least ' : ''}${nutrientAmount(metric.recorded)} ${metric.unit} recorded`, `已记录${metric.partial ? '至少' : ''} ${nutrientAmount(metric.recorded)} ${metric.unit}`);
      const goalText = metric.goal === null ? t('no daily goal', '暂无每日目标') : t(`daily goal ${goal} ${metric.unit}`, `每日目标 ${goal} ${metric.unit}`);
      const accessibleText = `${label}, ${goalsOnly ? goalText : `${recordedText}, ${goalText}`}${overText ? `, ${overText}` : ''}`;
      const progressKnown = !goalsOnly && status === 'ready' && metric.percent !== null;
      return <View key={metric.key} style={ui.metric} accessible accessibilityRole={progressKnown ? 'progressbar' : 'text'} accessibilityLabel={accessibleText}
        accessibilityValue={progressKnown ? { min: 0, max: 100, now: Math.round(metric.percent!), text: accessibleText } : undefined} accessibilityState={{ busy: status === 'loading' }}>
        <Text style={ui.label}>{label}</Text>
        <Text style={[ui.amount, metric.over && !goalsOnly && ui.over]}>{goalsOnly ? goal : recorded}<Text style={ui.goal}>{goalsOnly ? ` ${metric.unit}` : ` / ${goal} ${metric.unit}`}</Text></Text>
        {!goalsOnly && <View style={ui.track} importantForAccessibility="no-hide-descendants"><View style={[ui.fill, { width: `${metric.percent ?? 0}%` }, metric.over && ui.overFill]} /></View>}
        {!goalsOnly && Boolean(overText) && <Text style={[ui.note, ui.over]}>{overText}</Text>}
        {!goalsOnly && !metric.over && metric.partial && <Text style={ui.note}>{t('Known subtotal', '已知部分合计')}</Text>}
        {!goalsOnly && status === 'ready' && Boolean(totals?.entryCount) && metric.recorded === null && <Text style={ui.note}>{t('Amount unknown', '摄入量未知')}</Text>}
      </View>;
    })}</View>
    {!goalsOnly && status === 'ready' && totals?.entryCount === 0 && <Text style={ui.note}>{t('Nothing recorded yet. Mark a meal as eaten to start.', '尚未记录摄入。将餐食标记为已吃即可开始。')}</Text>}
    {!goalsOnly && status === 'ready' && totals === null && <Text style={ui.note}>{t('Recorded intake is unavailable.', '已记录摄入暂不可用。')}</Text>}
    {!goalsOnly && status === 'ready' && Boolean(totals?.entryCount) && <Text style={ui.note}>{t('Recorded intake / daily goal', '已记录摄入 / 每日目标')}{metrics.some(metric => metric.partial) ? t(' · + known subtotal; some values missing', ' · + 已知部分合计，数据不完整') : ''}</Text>}
  </View>;
}

const createStyles = (colors: AppColors) => StyleSheet.create({
  root: { gap: 12 }, grid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 20, rowGap: 18 },
  metric: { flexGrow: 1, flexBasis: '44%', minWidth: 126, gap: 5 },
  label: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  amount: { color: colors.ink, fontSize: 20, lineHeight: 27, fontWeight: '500', fontVariant: ['tabular-nums'] },
  goal: { color: colors.muted, fontSize: 13, lineHeight: 20, fontWeight: '400' },
  track: { height: 7, borderRadius: 4, backgroundColor: colors.soft, overflow: 'hidden', marginTop: 3 },
  fill: { height: '100%', borderRadius: 4, backgroundColor: colors.accent },
  note: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  over: { color: colors.error }, overFill: { backgroundColor: colors.error },
});

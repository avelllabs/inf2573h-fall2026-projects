import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import type { NutritionTarget } from '../../../shared/nutrition';
import { loadNutritionTarget } from '../lib/nutrition-api';
import { useI18n } from '../lib/i18n';
import { useAppTheme } from '../theme';
import { Button, Card, Message, errorText } from './ui';
import { nutrientAmount } from './NutritionFactsTable';

/** Planning reads the saved goal only; actual intake belongs to Today. */
export function NutritionPlanningCard({ refreshKey = 0, onPlanMeals }: { refreshKey?: number; onPlanMeals?: () => void }) {
  const { t } = useI18n();
  const { styles, colors } = useAppTheme();
  const [target, setTarget] = useState<NutritionTarget | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useFocusEffect(useCallback(() => {
    void refreshKey; void retry;
    let active = true;
    setLoading(true); setTarget(null); setError('');
    void loadNutritionTarget().then(value => { if (active) setTarget(value); })
      .catch(reason => { if (active) setError(errorText(reason)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [refreshKey, retry]));
  return <Card>
    <Text style={styles.label}>{t('Your daily nutrition goal', '规划每天的营养')}</Text>
    {loading ? <ActivityIndicator color={colors.accent} accessibilityLabel={t('Loading nutrition goal', '正在加载营养目标')} /> : target ? <>
      <View style={[styles.row, { alignItems: 'baseline' }]}><Text style={[styles.title, { fontSize: 28 }]}>{Math.round(target.kcal)}</Text><Text style={styles.body}>{t('kcal / day', '千卡 / 天')}</Text></View>
      <View style={[styles.row, { flexWrap: 'wrap' }]}>{[
        [t('Protein', '蛋白质'), target.protein_g], [t('Carbs', '碳水'), target.carbs_g], [t('Fat', '脂肪'), target.fat_g],
      ].map(([label, value]) => <View key={label} style={{ flex: 1, minWidth: 76, gap: 3 }}><Text style={styles.footnote}>{label}</Text><Text style={styles.label}>{nutrientAmount(Number(value))} g</Text></View>)}</View>
      <Text style={styles.footnote}>{t('Use this daily goal when arranging meals across your week.', '用这份每日目标，安排一周的餐食。')}</Text>
    </> : !error ? <Text style={styles.body}>{t('Use your saved body details and your coach to suggest Calories, protein, carbs and fat.', '结合已保存的身体资料，请教练建议每天的热量、蛋白质、碳水与脂肪目标。')}</Text> : null}
    <Message text={error} error />
    {error && <Button title={t('Retry daily goal', '重试加载每日目标')} secondary onPress={() => setRetry(value => value + 1)}/>}
    <View style={[styles.row, { flexWrap: 'wrap' }]}>
      <Button title={target ? t('Edit daily goal', '调整每日目标') : t('Get target suggestions', '获取营养目标建议')} secondary onPress={() => router.push({ pathname: '/nutrition', params: { section: 'targets', context: 'plan' } })} />
      {onPlanMeals && <Button title={t('Plan meals', '制定饮食计划')} secondary onPress={onPlanMeals} />}
    </View>
  </Card>;
}

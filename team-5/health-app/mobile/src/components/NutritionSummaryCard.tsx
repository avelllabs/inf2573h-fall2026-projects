import React, { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { MotionPressable as Pressable } from './MotionPressable';
import { router, useFocusEffect } from 'expo-router';
import { loadNutritionDay } from '../lib/nutrition-api';
import { useI18n } from '../lib/i18n';
import { useAppTheme } from '../theme';
import { Button, Card, Message, errorText } from './ui';
import { NutritionProgress } from './NutritionProgress';

export function NutritionSummaryCard({ date, refreshKey = 0, showActions = true }: { date: string; refreshKey?: number; showActions?: boolean }) {
  const { t } = useI18n(); const { styles, colors } = useAppTheme();
  const [data, setData] = useState<Awaited<ReturnType<typeof loadNutritionDay>> | null>(null);
  const [error, setError] = useState(''), [retry, setRetry] = useState(0);
  useFocusEffect(useCallback(() => {
    void refreshKey; void retry; let active = true; setData(null); setError('');
    void loadNutritionDay(date).then(value => { if (active) setData(value); }).catch(reason => { if (active) setError(errorText(reason)); });
    return () => { active = false; };
  }, [date, refreshKey, retry]));
  const go = (section: 'diary' | 'search') => router.push({ pathname: '/nutrition', params: { section, date, context: 'day' } });
  return <Card>
    <View style={[styles.row, { justifyContent: 'space-between' }]}><Text accessibilityRole="header" style={styles.label}>{t('Recorded nutrition', '已记录营养')}</Text><Text style={styles.footnote}>{date}</Text></View>
    <NutritionProgress totals={data?.totals ?? null} target={data?.target ?? null} status={error ? 'error' : data ? 'ready' : 'loading'} />
    {data && !data.target && <Pressable accessibilityRole="link" onPress={() => router.push({ pathname: '/nutrition', params: { section: 'targets', context: 'plan' } })} style={{ minHeight: 48, justifyContent: 'center' }}><Text style={[styles.footnote, { color: colors.accent }]}>{t('No daily goal yet · Set one', '还没有每日目标 · 去设置')} ›</Text></Pressable>}
    <Message text={error} error />
    {Boolean(error) && <Button title={t('Retry daily nutrition', '重试加载每日营养')} secondary onPress={() => setRetry(value => value + 1)} />}
    {showActions && <View style={[styles.row, { flexWrap: 'wrap' }]}><Button title={t('Food diary', '饮食记录')} secondary onPress={() => go('diary')} /><Button title={t('+ Log food', '+ 记录食物')} secondary onPress={() => go('search')} /></View>}
  </Card>;
}

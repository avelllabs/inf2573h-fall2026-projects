import React from 'react';
import { Text, View } from 'react-native';
import { router } from 'expo-router';
import { useWorkout } from '../lib/workout-context';
import { useI18n } from '../lib/i18n';
import { useAppTheme } from '../theme';
import { Button, Card } from './ui';

export function WorkoutLaunchCard({ count, onStart }: { count: number; onStart?: () => void }) {
  const { draft, ready } = useWorkout(); const { t } = useI18n(); const { styles } = useAppTheme();
  const sets = draft?.exercises.reduce((sum, exercise) => sum + exercise.sets.filter(set => set.completed).length, 0) ?? 0;
  return <Card><View style={[styles.row, { justifyContent: 'space-between' }]}><Text style={styles.eyebrow}>{draft ? t('WORKOUT IN PROGRESS', '训练进行中') : t('TRAINING', '开始训练')}</Text>{draft && <Text style={styles.label}>{Math.floor(draft.activeMs / 60000)}:{String(Math.floor(draft.activeMs / 1000) % 60).padStart(2, '0')}</Text>}</View>
    <Text style={styles.label}>{draft ? draft.title : t('A routine, one set at a time.', '一份训练，逐组完成。')}</Text>
    <Text style={styles.footnote}>{draft ? t(`${sets} sets checked · ${draft.status === 'paused' ? 'Paused' : draft.status === 'review' ? 'Ready to save' : 'Timer running'}`, `已完成 ${sets} 组 · ${draft.status === 'paused' ? '已暂停' : draft.status === 'review' ? '待确认保存' : '正在计时'}`) : t('Track sets, weight, movement time and rest.', '记录组数、重量、运动时长和组间休息。')}</Text>
    <View style={styles.row}>{draft ? <Button title={t('Continue workout', '继续训练')} onPress={() => router.push('/workout')} /> : <>{onStart && count > 0 && <Button title={t(`Start planned workout · ${count}`, `开始计划训练 · ${count} 个动作`)} disabled={!ready} onPress={onStart} />}<Button title={t('Open training', '打开训练页')} secondary={Boolean(onStart && count)} disabled={!ready} onPress={() => router.push('/train')} /></>}</View>
  </Card>;
}

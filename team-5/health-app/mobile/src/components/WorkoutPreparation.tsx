import React from 'react';
import { Text, View } from 'react-native';
import { validateWorkoutExercises, type WorkoutRoutine } from '../../../shared/workout';
import { findExercise } from '../../../shared/exercises';
import { useI18n } from '../lib/i18n';
import { typography, useAppTheme } from '../theme';
import { ExerciseThumbnail } from './ExerciseThumbnail';
import { Button, Card } from './ui';

/** A session starts only after this deliberate action; the plan/template remains unchanged. */
export function WorkoutPreparation({ routine, busy, onStart, onEdit, onCancel, onSendToWatch }: {
  routine: WorkoutRoutine; busy?: boolean; onStart: () => void; onEdit: () => void; onCancel: () => void; onSendToWatch?: () => void;
}) {
  const { colors, styles } = useAppTheme();
  const { t } = useI18n();
  const ready = Boolean(routine.title.trim()) && validateWorkoutExercises(routine.exercises, { routine: true });
  const sets = routine.exercises.reduce((total, row) => total + row.sets.length, 0);
  return <View style={{ gap: 20 }}>
    <Text accessibilityRole="header" style={[styles.heroTitle, { fontFamily: typography.display }]}>{t('Ready when you are.', '准备好就出发。')}</Text>
    <Text style={styles.footnote}>{t('You can change sets and movements as you train.', '训练过程中可以随时调整组数和动作。')}</Text>
    <Card>
      <Text style={styles.title}>{routine.title}</Text>
      <Text style={styles.footnote}>{routine.exercises.length} {t('movements', '个动作')} · {sets} {t('sets', '组')}</Text>
      {routine.exercises.map((row, index) => {
        const entry = row.exerciseId && row.catalogVersion ? findExercise(row.exerciseId, row.catalogVersion) : undefined;
        const timed = row.sets.every(set => set.durationSeconds !== null);
        const target = row.sets[0];
        const uniform = row.sets.every(set => set.reps === target?.reps && set.durationSeconds === target?.durationSeconds);
        return <View key={row.id} style={{ flexDirection: 'row', gap: 14, alignItems: 'center', paddingVertical: 8 }}>
          {entry ? <View style={{ width: 60, height: 60, borderRadius: 16, overflow: 'hidden' }}><ExerciseThumbnail exerciseId={entry.id} width={60} height={60}/></View> : <View style={{ width: 60, height: 60, borderRadius: 16, backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center' }}><Text style={styles.label}>{index + 1}</Text></View>}
          <View style={{ flex: 1, gap: 5 }}><Text style={styles.label}>{row.name}</Text><Text style={styles.footnote}>{row.sets.length} {t('sets', '组')}{uniform && target ? timed ? ` · ${target.durationSeconds} ${t('sec each', '秒/组')}` : target.reps !== null ? ` · ${target.reps} ${t('reps each', '次/组')}` : '' : ''}</Text></View>
        </View>;
      })}
    </Card>
    <Button title={ready ? t('Start workout', '开始训练') : t('Finish session setup', '完善本次训练')} disabled={busy} onPress={ready ? onStart : onEdit}/>
    {ready && onSendToWatch && <Button title={t('Send to watch', '发送到手表')} secondary disabled={busy} onPress={onSendToWatch}/>}
    {ready && <Button title={t('Edit session details', '调整本次细节')} secondary disabled={busy} onPress={onEdit}/>}
    <Button title={t('Back to training', '返回训练页')} secondary disabled={busy} onPress={onCancel}/>
  </View>;
}

import React, { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import type { FinishedWorkoutSession } from '../../../shared/workout';
import { findExercise } from '../../../shared/exercises';
import { exerciseLoadDescription } from '../lib/workout-load-presentation';
import { loadWorkoutHistory } from '../lib/workouts-api';
import { useI18n } from '../lib/i18n';
import { useAppTheme } from '../theme';
import { Button, Card, Message, errorText } from './ui';

export function WorkoutHistory() {
  const { t, locale, language } = useI18n(); const { styles } = useAppTheme();
  const [rows, setRows] = useState<FinishedWorkoutSession[]>([]); const [error, setError] = useState('');
  const [expanded, setExpanded] = useState<string | null>(null); const [all, setAll] = useState(false);
  useFocusEffect(useCallback(() => { let active = true; void loadWorkoutHistory().then(data => { if (active) { setRows(data); setError(''); } }).catch(reason => { if (active) setError(errorText(reason)); }); return () => { active = false; }; }, []));
  return <Card><Text style={styles.title}>{t('Workout sessions', '逐组训练记录')}</Text><Message text={error} error />
    {!rows.length && !error && <Text style={styles.footnote}>{t('Finished workouts will appear here with the sets you actually completed.', '训练结束并保存后，这里会展示实际完成的每一组。')}</Text>}
    {(all ? rows : rows.slice(0, 3)).map(row => <View key={row.id} style={styles.history}><Text style={styles.label}>{row.title}</Text><Text style={styles.footnote}>{new Date(row.finished_at).toLocaleString(locale)} · {Math.floor(row.active_seconds / 60)}:{String(row.active_seconds % 60).padStart(2, '0')}</Text>
      <Text style={styles.body}>{t(`${row.summary.completedWorkingSets} working sets · ${row.summary.workingVolumeKg} kg·reps recorded load × reps`, `${row.summary.completedWorkingSets} 组正式组 · ${row.summary.workingVolumeKg} kg·次 实记负重 × 次数`)}</Text>
      <Text style={styles.footnote}>{t('Mixed or unknown weight meanings are not directly comparable. No per-hand multiplier; this is not total weight lifted.', '混合或未知重量口径不能直接比较。不按每手加倍；此值不代表实际举起的总重量。')}</Text>
      <Text style={styles.footnote}>{t(`${row.summary.completedWarmupSets} warm-up sets · ${Math.round(row.summary.cardioSeconds / 60)} min timed cardio`, `${row.summary.completedWarmupSets} 组热身组 · 计时有氧 ${Math.round(row.summary.cardioSeconds / 60)} 分钟`)}{row.summary.kcal === null ? '' : t(` · ~${row.summary.kcal} kcal movement estimate`, ` · 运动消耗估算约 ${row.summary.kcal} kcal`)}</Text>
      <Button secondary title={expanded === row.id ? t('Hide sets', '收起组数') : t('View actual sets', '查看实际组数')} onPress={() => setExpanded(expanded === row.id ? null : row.id)} />
      {expanded === row.id && row.exercises.map(exercise => <View key={exercise.id} style={{ gap: 6 }}>
        <Text style={styles.label}>{exercise.name}</Text>{exercise.note ? <Text style={styles.footnote}>{exercise.note}</Text> : null}
        {exercise.sets.map((set, index) => <View key={set.id} style={{ gap: 4 }}>
          <Text style={styles.footnote}>{set.completed ? '✓' : '—'} {index + 1} · {set.kind === 'warmup' ? t('Warm-up', '热身') : t('Working', '正式')} · {set.durationSeconds !== null ? `${set.durationSeconds} ${t('sec', '秒')}` : `${set.reps} ${t('reps', '次')} · ${exerciseLoadDescription(set.weightKg, set.load, exercise.exerciseId && exercise.catalogVersion ? findExercise(exercise.exerciseId, exercise.catalogVersion) : undefined, language)}`} · {t('Rest', '休息')} {set.restSeconds}s</Text>
          {set.durationSeconds === null && set.weightKg !== null && set.load?.source === 'coach_estimate' && <Text style={styles.footnote}>{set.load.guidance}</Text>}
        </View>)}
      </View>)}
    </View>)}
    {rows.length > 3 && <Button secondary title={all ? t('Show less', '收起') : t(`Show recent ${rows.length} sessions`, `查看最近 ${rows.length} 次训练`)} onPress={() => setAll(!all)} />}
  </Card>;
}

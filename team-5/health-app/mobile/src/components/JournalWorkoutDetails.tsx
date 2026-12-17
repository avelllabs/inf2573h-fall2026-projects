import React, { useState } from 'react';
import { Text, View } from 'react-native';
import type { FinishedWorkoutSession, WorkoutSet } from '../../../shared/workout';
import { externalLoadEquipment } from '../../../shared/workout-load';
import { findExercise, type Exercise } from '../../../shared/exercises';
import { loadBasisLabel } from '../lib/workout-load-presentation';
import { displayLoad, type LoadUnit } from '../lib/workout-defaults';
import { useI18n } from '../lib/i18n';
import { useAppTheme } from '../theme';
import { Card } from './ui';
import { MotionPressable } from './MotionPressable';
import { ExerciseThumbnail } from './ExerciseThumbnail';

/** Actual completed sets only; unfinished prescriptions never masquerade as workout history. */
export function JournalWorkoutDetails({ rows }: { rows: FinishedWorkoutSession[] }) {
  const { t, locale, language } = useI18n();
  const { styles, colors } = useAppTheme();
  const [unit, setUnit] = useState<LoadUnit>('kg');
  function weight(set: WorkoutSet, entry?: Exercise) {
    if (set.weightKg !== null) {
      const amount = `${displayLoad(set.weightKg, unit)} ${unit}`;
      if (set.load) return `${amount} · ${loadBasisLabel(set.load.basis, language)}${set.load.source !== 'user' ? t(' · unconfirmed', ' · 未确认') : ''}`;
      return `${amount} · ${set.weightKg === 0 ? t('no added load', '无额外负重') : t('basis unknown', '口径未知')}`;
    }
    if (entry?.equipmentIds.includes('resistance_band')) return t('Band', '弹力带');
    if (entry && !externalLoadEquipment(entry.equipmentIds)) return t('Bodyweight', '自重');
    return t('Not recorded', '未记录');
  }
  return <>
    {rows.length > 0 && <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 6 }} accessibilityRole="radiogroup" accessibilityLabel={t('History weight unit', '历史重量单位')}>{(['kg', 'lbs'] as const).map(value => <MotionPressable key={value} accessibilityRole="radio" accessibilityState={{ checked: unit === value }} onPress={() => setUnit(value)} style={{ minWidth: 48, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 16, backgroundColor: unit === value ? colors.accentContainer : colors.soft }}><Text style={[styles.label, { color: unit === value ? colors.onAccentContainer : colors.ink }]}>{value}</Text></MotionPressable>)}</View>}
    {rows.map(row => <Card key={row.id}>
      <Text accessibilityRole="header" style={styles.title}>{row.title}</Text>
      <Text style={styles.footnote}>{new Date(row.finished_at).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })} · {Math.floor(row.active_seconds / 60)}:{String(row.active_seconds % 60).padStart(2, '0')} · {t('Saved workout', '已保存训练')}</Text>
      {row.exercises.filter(exercise => exercise.sets.some(set => set.completed)).map(exercise => {
        const entry = exercise.exerciseId && exercise.catalogVersion ? findExercise(exercise.exerciseId, exercise.catalogVersion) : undefined;
        const completed = exercise.sets.filter(set => set.completed);
        return <View key={exercise.id} style={{ gap: 12, paddingTop: 12 }}>
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            {entry && <View style={{ width: 52, height: 52, borderRadius: 14, overflow: 'hidden' }}><ExerciseThumbnail exerciseId={entry.id} width={52} height={52}/></View>}
            <View style={{ flex: 1, gap: 3 }}><Text style={styles.label}>{exercise.name}</Text><Text style={styles.footnote}>{completed.length} {t('sets completed', '组已完成')}</Text></View>
          </View>
          {completed.map((set, index) => <View key={set.id} style={{ gap: 4 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 36 }}>
              <Text style={[styles.footnote, { width: 32 }]}>{set.kind === 'warmup' ? 'W' : index + 1}</Text>
              <Text style={[styles.label, { minWidth: 64 }]}>{set.durationSeconds !== null ? `${set.durationSeconds} ${t('sec', '秒')}` : `${set.reps} ${t('reps', '次')}`}</Text>
              {set.durationSeconds === null && <Text style={[styles.body, { flex: 1, textAlign: 'right', fontSize: 14 }]}>{weight(set, entry)}</Text>}
            </View>
            {set.durationSeconds === null && set.load && set.load.source !== 'user' && <Text style={styles.footnote}>{set.load.guidance}</Text>}
          </View>)}
        </View>;
      })}
    </Card>)}
  </>;
}

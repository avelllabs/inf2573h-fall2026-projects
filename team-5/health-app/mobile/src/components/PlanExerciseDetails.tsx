import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { MotionPressable as Pressable } from './MotionPressable';
import type { StructuredPlan } from '../../../shared/coach';
import { findExercise } from '../../../shared/exercises';
import { useI18n } from '../lib/i18n';
import { ExerciseReferenceDetails } from './ExerciseCatalog';
import { useAppTheme } from '../theme';

export function PlanExerciseDetails({ item }: { item: StructuredPlan['items'][number] }) {
 const { colors, styles } = useAppTheme();

  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  if (!item.exercise) return null;
  const exercise = findExercise(item.exercise.exercise_id, item.exercise.catalog_version);
  return <View style={{ gap: 8 }}>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} style={{ flexDirection: 'row', minHeight: styles.button.minHeight, alignItems: 'center', justifyContent: 'space-between', gap: 10 }}><Text style={[styles.footnote, { flex: 1, color: colors.accent }]}>{t('Movement guide · demo & muscles', '动作指南 · 演示与肌群')}</Text><Text style={styles.footnote}>{open ? '−' : '+'}</Text></Pressable>
    {open && (exercise ? <ExerciseReferenceDetails exercise={exercise} showEnergy /> : <Text style={styles.footnote}>{t('This catalog edition is unavailable here. Saved activity notes and prescription are shown above.', '此设备暂未提供该资料版本，已保存的活动备注与训练参数见上方。')} {item.exercise.exercise_id} · {item.exercise.catalog_version}</Text>)}
  </View>;
}

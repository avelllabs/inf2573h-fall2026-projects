import React from 'react';
import { Text, View } from 'react-native';
import type { NutritionTarget } from '../../../shared/nutrition';
import type { FinishedWorkoutSession } from '../../../shared/workout';
import { localDate } from '../lib/journal-data';
import type { PreviewMealRecord } from '../lib/preview-records';
import type { DayItem } from '../lib/plan-dashboard';
import { useAppTheme } from '../theme';
import { JournalWorkoutDetails } from './JournalWorkoutDetails';
import { WorkoutCalendarGrid } from './JournalCalendar';
import { Card } from './ui';

/** Local samples use the same workout calendar and actual-set presentation as account history. */
export function PreviewJournal({ date, today, onDate, workouts }: {
  date: string; today: string; onDate: (date: string) => void; meals: PreviewMealRecord[]; workouts: FinishedWorkoutSession[];
  target: NutritionTarget; items: DayItem[]; energy: number | null;
}) {
  const { styles } = useAppTheme();
  const sessions = workouts.filter(workout => localDate(new Date(workout.finished_at)) === date);
  return <View style={{ gap: 20 }}>
    <Text accessibilityRole="header" style={styles.heroTitle}>Journal</Text>
    <Text style={styles.footnote}>Sample records · reset when this preview closes.</Text>
    <WorkoutCalendarGrid date={date} today={today} onDate={onDate} rows={workouts}/>
    <Text style={styles.title}>{date}</Text>
    {sessions.length ? <JournalWorkoutDetails rows={sessions}/> : <Card><Text style={styles.body}>No workout recorded on this day.</Text></Card>}
  </View>;
}
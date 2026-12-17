import React from 'react';
import { Text, View } from 'react-native';
import { Button } from './ui';
import { typography, useAppTheme } from '../theme';

/** A saved low-energy check-in offers choices; it never changes a plan or reminder. */
export function RecoverySupport({ energy, date, hasTraining, onAskCoach, onReminders }: {
  energy: number | null; date: string; hasTraining: boolean;
  onAskCoach: (draft: string) => void; onReminders: () => void;
}) {
  const { styles, colors } = useAppTheme();
  if (energy === null || !Number.isInteger(energy) || energy < 1 || energy > 2) return null;
  return <View style={[styles.card, { gap: 12 }]}>
    <Text style={[styles.title, { fontFamily: typography.display, fontWeight: '700', fontSize: 24, lineHeight: 30 }]}>Make room for recovery.</Text>
    <Text style={styles.body}>A quieter day is okay. Choose what feels manageable.</Text>
    {hasTraining && <Button title="Ask for a rest day" secondary onPress={() => onAskCoach(`My saved energy check-in is ${energy} out of 5 today (${date}). I want to rest today. Please draft a rest-day change for ${date} only, respecting my saved limitations. Keep every other date and past record unchanged. I will review the change before confirming.`)} />}
    <Button title="Reminder settings" secondary onPress={onReminders} />
    <Text style={[styles.footnote, { color: colors.muted }]}>Plan changes need your confirmation. Reminders are optional.</Text>
  </View>;
}

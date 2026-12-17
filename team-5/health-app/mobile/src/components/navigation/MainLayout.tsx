import React from 'react';
import { Stack } from 'expo-router';
import { WorkoutProvider } from '../../lib/workout-context';
import { useI18n } from '../../lib/i18n';
import { useSession } from '../../lib/session';
import { useAppTheme } from '../../theme';
import { ReminderSync } from '../ReminderSync';

/** Preferences stays outside the tab controller, including its existing /preferences URL. */
export default function MainLayout() {
 const { colors } = useAppTheme();

  const { session } = useSession();
  const { t } = useI18n();
  return <WorkoutProvider><Stack key={session?.user.id ?? 'signed-out'} screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.paper } }}>
    <Stack.Screen name="(tabs)" />
    <Stack.Screen name="preferences" options={{ headerShown: true, title: 'App & account', headerBackTitle: t('Back', '返回') }} />
    <Stack.Screen name="reminders" options={{ headerShown: true, title: '', headerBackTitle: t('Back', '返回') }} />
    <Stack.Screen name="workout" />
    <Stack.Screen name="subscription" />
    <Stack.Screen name="nutrition" />
    <Stack.Screen name="body" />
    <Stack.Screen name="plans" options={{ animation: 'none' }} />
    <Stack.Screen name="journal" options={{ animation: 'none' }} />
  </Stack>{session && <ReminderSync key={session.user.id} account={session.user.id} />}</WorkoutProvider>;
}

import React from 'react';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Page } from '../../components/ui';
import { RemindersCenter } from '../../components/RemindersCenter';
import { useAppTheme } from '../../theme';

export default function RemindersScreen() {
  const { styles } = useAppTheme();
  return <SafeAreaView edges={['bottom', 'left', 'right']} style={styles.safe}><Page><RemindersCenter onToday={() => router.navigate('/today')} onTrain={() => router.navigate('/train')}/></Page></SafeAreaView>;
}

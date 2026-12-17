import React from 'react';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SubscriptionPlans } from '../../components/SubscriptionPlans';
import { AmbientBackground } from '../../components/AmbientBackground';
import { useAppTheme } from '../../theme';

export default function Subscription() {
  const { styles } = useAppTheme();
  return <SafeAreaView style={styles.safe}><AmbientBackground/><SubscriptionPlans onBack={() => router.navigate('/me')}/></SafeAreaView>;
}

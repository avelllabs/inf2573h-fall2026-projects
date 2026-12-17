import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import Workspace from '../../../features/Workspace';
export default function Today() {
  const { form } = useLocalSearchParams<{ form?: string }>();
  const initialForm = form === 'meal' || form === 'activity' ? form : null;
  return <Workspace key={initialForm ?? 'today'} tab="today" initialForm={initialForm} />;
}

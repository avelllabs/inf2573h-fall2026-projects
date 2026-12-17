import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import Workspace from '../../../features/Workspace';
export default function Train() {
  const { plan_id, section, date } = useLocalSearchParams<{ plan_id?: string; section?: string; date?: string }>();
  return <Workspace key={`${plan_id ?? 'train'}:${section ?? 'week'}:${date ?? ''}`} tab="train" selectedPlanId={plan_id} initialSection={section} initialDate={date} />;
}

import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import Workspace from '../../../features/Workspace';
export default function Meals() {
  const { plan_id, section, date } = useLocalSearchParams<{ plan_id?: string; section?: string; date?: string }>();
  return <Workspace key={`${plan_id ?? 'meals'}:${section ?? 'week'}:${date ?? ''}`} tab="meals" selectedPlanId={plan_id} initialSection={section} initialDate={date} />;
}

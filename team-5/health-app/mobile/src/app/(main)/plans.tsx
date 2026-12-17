import React from 'react';
import { Redirect, useLocalSearchParams } from 'expo-router';
/** Older links (coach proposals, journal, food planning) still say /plans. Meal planning lives in Meals;
 * everything else opens Train, which hands a meal plan over to Meals once it knows the plan's kind. */
export default function Plans() {
  const { plan_id, section } = useLocalSearchParams<{ plan_id?: string; section?: string }>();
  const params = { ...(plan_id ? { plan_id } : {}), ...(section ? { section } : {}) };
  return <Redirect href={{ pathname: section === 'nutrition' || section === 'shopping' ? '/meals' : '/train', params }} />;
}

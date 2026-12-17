import React from 'react';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { journalOpeningDate } from '../../lib/journal-data';
/** The monthly Journal now lives in Me; quick record links still open Today. */
export default function Journal() {
  const { form, date } = useLocalSearchParams<{ form?: string; date?: string | string[] }>();
  if (form === 'meal' || form === 'activity') return <Redirect href={{ pathname: '/today', params: { form } }} />;
  return <Redirect href={{ pathname: '/me', params: { section: 'journal', date: journalOpeningDate(date) } }} />;
}

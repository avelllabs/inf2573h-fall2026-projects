import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import Workspace from '../../../features/Workspace';
import { journalOpeningDate } from '../../../lib/journal-data';
export default function Me() {
  const { date, section, launch } = useLocalSearchParams<{ date?: string | string[]; section?: string | string[]; launch?: string | string[] }>();
  const day = date || section === 'journal' ? journalOpeningDate(date) : undefined;
  const initialSection = typeof section === 'string' ? section : undefined;
  // A new explicit history link resets the selected day; ordinary tab focus keeps it.
  const entry = typeof launch === 'string' ? launch : '';
  return <Workspace key={`${initialSection}:${day}:${entry}`} tab="me" initialSection={initialSection} initialDate={day} />;
}

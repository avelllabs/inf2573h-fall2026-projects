/*
 * The recommendation history kept in this browser (Supabase event logging replaces it for real
 * accounts). Home's carousel reads and writes it through its hook; other surfaces that show items
 * from the same queue (a person's page, People) log here, so an item opened or acted on anywhere
 * counts once, everywhere.
 */
import { recordEvent, type RecEvent, type RecHistory } from './recommend';

export const recHistoryKey = (profileId: string) => `grid:rec-history:${profileId}`;

export function logRecEvent(profileId: string, key: string, event: RecEvent) {
  if (event === 'snoozed' || event === 'dismissed') return; // kept on the profile instead
  try {
    const k = recHistoryKey(profileId);
    const h = JSON.parse(localStorage.getItem(k) || '{}') as RecHistory;
    localStorage.setItem(k, JSON.stringify(recordEvent(h, key, event)));
  } catch {
    /* History is a convenience; ranking still works without it. */
  }
}

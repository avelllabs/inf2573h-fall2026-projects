import { supabase } from './supabase';
import { checkInHistoryForMonth, checkInMonth, checkInMonthRange, type CheckInHistoryRecord } from './check-in-history';

export type CheckInSummary = { todayEnergy: number | null; activeDaysThisMonth: number };
type CheckInRow = { day: unknown; energy: unknown };

/** Check-in days are UTC calendar days: check_ins.day and its once-a-day +5 reward are keyed that way on the server. */
export const utcDay = (now = new Date()): string => now.toISOString().slice(0, 10);
/** [start, end) of the current UTC month as YYYY-MM-DD keys. */
export function utcMonthRange(now = new Date()): { start: string; end: string } {
  return { start: utcDay(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))), end: utcDay(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1))) };
}
/** Distinct check-in days in the UTC month. No streak: a missed day never resets anything. */
export function summarizeCheckIns(rows: readonly CheckInRow[], now = new Date()): CheckInSummary {
  const { start, end } = utcMonthRange(now); const today = utcDay(now);
  const days = new Set<string>(); let todayEnergy: number | null = null;
  for (const row of rows) {
    if (typeof row.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(row.day) || row.day < start || row.day >= end) continue;
    days.add(row.day);
    if (row.day === today && typeof row.energy === 'number' && Number.isInteger(row.energy) && row.energy >= 1 && row.energy <= 5) todayEnergy = row.energy;
  }
  return { todayEnergy, activeDaysThisMonth: days.size };
}
/** RLS limits check_ins to the signed-in account; one row per UTC day, so a month is at most 31 rows. */
export async function loadCheckInSummary(now = new Date()): Promise<CheckInSummary> {
  if (!supabase) throw new Error('The service is not configured yet.');
  const { start, end } = utcMonthRange(now);
  const { data, error } = await supabase.from('check_ins').select('day,energy').gte('day', start).lt('day', end).order('day').limit(62);
  if (error) throw new Error(error.message);
  return summarizeCheckIns((data ?? []) as CheckInRow[], now);
}

/** Read-only, owner-bound history. RLS remains authoritative; each UTC month has at most 31 records. */
export async function loadCheckInHistory(owner: string, month: string, now = new Date()): Promise<CheckInHistoryRecord[]> {
  if (!supabase) throw new Error('The service is not configured yet.');
  if (!owner.trim()) throw new Error('Sign in to view your check-in history.');
  const { start, end } = checkInMonthRange(month);
  if (month > checkInMonth(now)) throw new Error('Future check-in history is unavailable.');
  const { data, error } = await supabase.from('check_ins').select('day,energy').eq('user_id', owner).gte('day', start).lt('day', end).order('day', { ascending: false }).limit(32);
  if (error) throw new Error(error.message);
  return checkInHistoryForMonth((data ?? []) as CheckInRow[], month, now);
}

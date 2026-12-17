export type CheckInHistoryRecord = { day: string; energy: number };

/** The existing check-in contract uses UTC day keys, not local Journal dates. */
export const checkInMonth = (now = new Date()) => now.toISOString().slice(0, 7);

export function checkInMonthRange(month: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || Number(month.slice(0, 4)) < 1900) throw new Error('Choose a valid check-in month.');
  const [year, value] = month.split('-').map(Number);
  return { start: `${month}-01`, end: new Date(Date.UTC(year, value, 1)).toISOString().slice(0, 10) };
}

/** Missing, malformed, duplicate and future days never become invented energy values. */
export function checkInHistoryForMonth(rows: readonly { day: unknown; energy: unknown }[], month: string, now = new Date()): CheckInHistoryRecord[] {
  const { start, end } = checkInMonthRange(month), today = now.toISOString().slice(0, 10);
  const days = new Map<string, CheckInHistoryRecord>();
  for (const row of rows) {
    if (typeof row.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(row.day) || row.day < start || row.day >= end || row.day > today) continue;
    const parsed = new Date(`${row.day}T00:00:00Z`);
    if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== row.day || typeof row.energy !== 'number' || !Number.isInteger(row.energy) || row.energy < 1 || row.energy > 5 || days.has(row.day)) continue;
    days.set(row.day, { day: row.day, energy: row.energy });
  }
  return [...days.values()].sort((a, b) => b.day.localeCompare(a.day));
}

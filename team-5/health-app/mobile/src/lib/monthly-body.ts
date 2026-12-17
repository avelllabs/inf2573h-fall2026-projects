import type { BodyRecord } from '../../../shared/body';

export type BodyTrendMetric = 'weight_kg' | 'waist_cm' | 'bmi';
export type BodyTrendPoint = { date: string; value: number };

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** A month preview never borrows earlier measurements or treats future entries as history. */
export function monthBodyRecords(rows: BodyRecord[], year: number, month: number, today: string): BodyRecord[] {
  if (!Number.isInteger(year) || year < 1900 || year > 2100 || !Number.isInteger(month) || month < 1 || month > 12 || !validDate(today)) return [];
  const prefix = `${year}-${String(month).padStart(2, '0')}-`;
  return rows.filter(row => row.deleted_at === null && row.local_date.startsWith(prefix) && validDate(row.local_date) && row.local_date <= today)
    .sort((a, b) => a.local_date.localeCompare(b.local_date) || a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
}

/** Latest measured value per date/metric; null never replaces a real measurement on that date. */
export function bodyMetricTrend(rows: BodyRecord[], metric: BodyTrendMetric) {
  const daily = new Map<string, BodyRecord>();
  for (const row of rows) {
    const value = row[metric];
    if (row.deleted_at !== null || !validDate(row.local_date) || value === null || !Number.isFinite(value) || value <= 0) continue;
    const previous = daily.get(row.local_date);
    if (!previous || row.created_at > previous.created_at || (row.created_at === previous.created_at && row.id > previous.id)) daily.set(row.local_date, row);
  }
  const points: BodyTrendPoint[] = [...daily.values()].sort((a, b) => a.local_date.localeCompare(b.local_date)).map(row => ({ date: row.local_date, value: row[metric]! }));
  const first = points[0] ?? null, last = points.at(-1) ?? null;
  return { points, first, last, change: points.length > 1 ? Math.round((last!.value - first!.value) * 100) / 100 : null };
}

import type { Plan } from './api';
import type { PlanProgress } from './wellness';

/** Local calendar dates stay separate from legacy UTC reward/check-in days. */
export function localDate(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
export function parseLocalDate(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split('-').map(Number);
  const result = new Date(year, month - 1, day, 12);
  return localDate(result) === value ? result : null;
}
/** Journal reviews saved history. Invalid, repeated or future route dates open today. */
export function journalOpeningDate(requested: unknown, today = localDate()): string {
  if (typeof requested !== 'string') return today;
  const date = parseLocalDate(requested);
  return date && date.getFullYear() >= 1900 && requested <= today ? requested : today;
}
export function monthCells(year: number, month: number): (string | null)[] {
  const first = new Date(year, month - 1, 1, 12);
  const before = (first.getDay() + 6) % 7; // Monday first.
  const days = new Date(year, month, 0, 12).getDate();
  const cells: (string | null)[] = Array(before).fill(null);
  for (let day = 1; day <= days; day++) cells.push(localDate(new Date(year, month - 1, day, 12)));
  while (cells.length % 7) cells.push(null);
  return cells;
}
export function summarizePlan(plan: Pick<Plan, 'id' | 'version' | 'structured_payload'>, rows: PlanProgress[]) {
  const total = plan.structured_payload?.items.length ?? 0;
  const byItem = new Map<number, PlanProgress>();
  for (const row of rows) {
    if (row.plan_id !== plan.id || row.plan_version !== plan.version || !Number.isInteger(row.item_index) || row.item_index < 0 || row.item_index >= total) continue;
    const previous = byItem.get(row.item_index);
    if (!previous || row.updated_at > previous.updated_at) byItem.set(row.item_index, row);
  }
  const current = [...byItem.values()];
  const done = current.filter(row => row.status === 'done').length;
  const partial = current.filter(row => row.status === 'partial').length;
  const skipped = current.filter(row => row.status === 'skipped').length;
  return { total, done, partial, skipped, unmarked: total - current.length, percent: total ? Math.round(done / total * 100) : null, byItem };
}

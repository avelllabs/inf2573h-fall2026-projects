import { daysUntil, FridgeItem } from '@/types/fridge';

// Fridge check: items the app has lost track of (past their date with nothing logged) are reviewed
// together, one card at a time, so the fridge in the app matches the real one again.

export const CHECK_NUDGE_MIN = 3; // a reminder only once there's a small pile to clear
export const STILL_HERE_DAYS = 3; // "Still here" pushes the date out this far, so it isn't asked again right away

// Oldest first: the longer it's been, the likelier it's long gone.
export function staleItems(items: FridgeItem[], now = new Date()): FridgeItem[] {
  return items
    .filter((i) => daysUntil(i.expiryDate, now) < 0)
    .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate) || a.name.localeCompare(b.name));
}

export function stillHereDate(now = new Date()): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + STILL_HERE_DAYS, 12);
  return d.toISOString();
}

const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => (w.length > 3 && w.endsWith('es') ? w.slice(0, -2) : w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w));

// Words that describe rather than name a food, so "2% milk" matches "Milk" and "Organic baby spinach" matches "Spinach".
const FILLER = new Set(['organic', 'fresh', 'large', 'small', 'whole', 'baby', 'the', 'and', 'of', 'pack', 'bag', 'free', 'range', '2', '1', '3', '0']);

// A newly scanned item is a rebuy of an old one when the shorter name's main words all appear in the longer one.
export function isSameFood(a: string, b: string): boolean {
  const wa = normalize(a).filter((w) => !FILLER.has(w));
  const wb = normalize(b).filter((w) => !FILLER.has(w));
  if (!wa.length || !wb.length) return false;
  const [short, long] = wa.length <= wb.length ? [wa, wb] : [wb, wa];
  return short.every((w) => long.includes(w));
}

// For each scanned name, the oldest matching item already in the fridge (each old item matched once).
export function findRebuys(scanned: { key: string; name: string }[], fridge: FridgeItem[]): Map<string, FridgeItem> {
  const taken = new Set<string>();
  const byAge = [...fridge].sort((a, b) => a.addedDate.localeCompare(b.addedDate));
  const out = new Map<string, FridgeItem>();
  for (const s of scanned) {
    const match = byAge.find((i) => !taken.has(i.id) && isSameFood(s.name, i.name));
    if (match) {
      taken.add(match.id);
      out.set(s.key, match);
    }
  }
  return out;
}

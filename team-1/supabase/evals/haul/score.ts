// Scores one scan against a case's known answer. Pure, so it is unit-tested (score_test.ts).
import { normalizeName } from '../../functions/haul/items.ts';

export interface Expected {
  names: string[];
  category: string;
  // Left out for live scans: people can't change where an item goes on the review screen,
  // so their saved list says nothing about storage.
  storage?: string;
}
export interface CaseLine {
  print: string;
  price: string;
  sub?: string;
  expect: Expected | null;
}
export interface EvalCase {
  id: string;
  store: string;
  lines: CaseLine[];
}
export interface Predicted {
  name: string;
  category: string;
  storage: string;
}
export interface Miss {
  line: string;
  got?: string;
  field: 'missing' | 'category' | 'storage';
  expected?: string;
  actual?: string;
}
export interface CaseScore {
  id: string;
  expected: number; // food lines on the receipt
  predicted: number; // items the scan returned
  found: number; // food lines the scan matched
  categoryRight: number;
  storageChecked: number; // found items with a known storage answer
  storageRight: number;
  extras: string[]; // returned items that match no food line (often a non-food line let through)
  misses: Miss[];
}

// Plural-insensitive word list: "Blueberries" -> blueberry, "Tomatoes" -> tomato.
const singular = (w: string) =>
  w.endsWith('ies') ? `${w.slice(0, -3)}y` : w.endsWith('oes') ? w.slice(0, -2) : w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w;
const words = (s: string) => normalizeName(s).split(' ').filter(Boolean).map(singular);

// A returned name matches an expected one when it contains all of that name's words
// ("Organic baby spinach" matches "spinach"; "Green onions" matches "green onion").
export function nameMatches(got: string, accepted: string[]): boolean {
  const have = new Set(words(got));
  return accepted.some((a) => words(a).every((w) => have.has(w)));
}

export function scoreCase(c: EvalCase, items: Predicted[]): CaseScore {
  const food = c.lines.filter((l) => l.expect);
  const left = [...items];
  const score: CaseScore = {
    id: c.id,
    expected: food.length,
    predicted: items.length,
    found: 0,
    categoryRight: 0,
    storageChecked: 0,
    storageRight: 0,
    extras: [],
    misses: [],
  };
  for (const line of food) {
    const exp = line.expect as Expected;
    const i = left.findIndex((it) => nameMatches(it.name, exp.names));
    if (i < 0) {
      score.misses.push({ line: line.print, field: 'missing' });
      continue;
    }
    const [it] = left.splice(i, 1);
    score.found++;
    if (it.category === exp.category) score.categoryRight++;
    else score.misses.push({ line: line.print, got: it.name, field: 'category', expected: exp.category, actual: it.category });
    if (!exp.storage) continue;
    score.storageChecked++;
    if (it.storage === exp.storage) score.storageRight++;
    else score.misses.push({ line: line.print, got: it.name, field: 'storage', expected: exp.storage, actual: it.storage });
  }
  score.extras = left.map((it) => it.name);
  return score;
}

export interface Totals {
  cases: number;
  recall: number; // food lines found
  precision: number; // returned items that were real food lines
  category: number; // of found items
  storage: number; // of found items with a storage answer
}

const ratio = (a: number, b: number) => (b ? a / b : 1);

export function totals(scores: CaseScore[]): Totals {
  const sum = (k: 'expected' | 'predicted' | 'found' | 'categoryRight' | 'storageChecked' | 'storageRight') => scores.reduce((n, s) => n + s[k], 0);
  return {
    cases: scores.length,
    recall: ratio(sum('found'), sum('expected')),
    precision: ratio(sum('found'), sum('predicted')),
    category: ratio(sum('categoryRight'), sum('found')),
    storage: ratio(sum('storageRight'), sum('storageChecked')),
  };
}

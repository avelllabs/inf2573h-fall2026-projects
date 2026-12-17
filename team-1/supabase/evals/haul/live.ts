// Turns a real scan's saved review (photo_scans.label) into an eval case. Pure; tested in live_test.ts.
import type { EvalCase } from './score.ts';

export interface LiveLabel {
  kept: { name: string; category: string; storage: string; original: { name: string; category: string } | null }[];
  skipped: { name: string; category: string; storage: string; outOfFridge: boolean; swiped: boolean }[];
}

// Food the person saved is the answer key (with the type they settled on). Counter and pantry items
// they left unticked count as food the scan rightly found. Anything else they unticked or swiped away
// counts as a wrong guess (expect: null), so returning it again shows up as an extra.
export function liveCase(id: string, label: LiveLabel): EvalCase {
  return {
    id,
    store: 'live',
    lines: [
      ...label.kept.map((k) => ({ print: k.name, price: '', expect: { names: [k.name], category: k.category } })),
      ...label.skipped
        .filter((s) => s.outOfFridge && !s.swiped)
        .map((s) => ({ print: s.name, price: '', expect: { names: [s.name], category: s.category } })),
      ...label.skipped.filter((s) => !s.outOfFridge || s.swiped).map((s) => ({ print: s.name, price: '', expect: null })),
    ],
  };
}

// Scans worth a human look before they go into the hand-checked set in cases.json: the person
// changed a lot of what the scan said, so either the scan or the label is off.
export function needsReview(label: LiveLabel): boolean {
  const scanned = label.kept.filter((k) => k.original).length + label.skipped.length;
  const changed =
    label.kept.filter((k) => !k.original || k.original.name !== k.name || k.original.category !== k.category).length +
    label.skipped.filter((s) => !s.outOfFridge || s.swiped).length;
  return scanned > 0 && changed / Math.max(scanned, 1) >= 0.3;
}

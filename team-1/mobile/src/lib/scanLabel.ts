import { isOutOfFridge, ScanStorage } from '@/lib/scanStorage';

// What the person did with a scan on the review screen, saved with the scan as its answer key for the
// scan evals (supabase/evals/haul). Pure, so it is unit-tested (tests/scanLabel.test.js).

interface ReviewedItem {
  name: string;
  category: string;
  storage: ScanStorage;
  selected: boolean;
  original: { name: string; category: string } | null;
}

// A type alias (not an interface) so it can be sent as JSON to the label_scan RPC.
export type ScanLabel = {
  // Saved to the fridge: the final name and type, and what the scan first said (null if added by hand).
  kept: { name: string; category: string; storage: ScanStorage; original: { name: string; category: string } | null }[];
  // Scanned but not saved. Counter/pantry items left unticked are usually right, just not fridge food;
  // fridge items unticked or swiped away are usually wrong guesses.
  skipped: { name: string; category: string; storage: ScanStorage; outOfFridge: boolean; swiped: boolean }[];
};

export function scanLabel(items: ReviewedItem[], swipedAway: ReviewedItem[]): ScanLabel {
  const skip = (i: ReviewedItem, swiped: boolean) => ({
    name: i.original!.name,
    category: i.original!.category,
    storage: i.storage,
    outOfFridge: isOutOfFridge(i.storage),
    swiped,
  });
  return {
    kept: items
      .filter((i) => i.selected && i.name.trim())
      .map((i) => ({ name: i.name.trim(), category: i.category, storage: i.storage, original: i.original })),
    skipped: [
      ...items.filter((i) => !i.selected && i.original).map((i) => skip(i, false)),
      ...swipedAway.filter((i) => i.original).map((i) => skip(i, true)),
    ],
  };
}

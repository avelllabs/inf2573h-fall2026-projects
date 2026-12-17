// Where a scanned item should be kept right after shopping, as the `haul` function decides it.
// Counter and pantry items are shown apart on scan review and left unticked, since they usually
// don't belong in the fridge (people can still add them with one tap).
export type ScanStorage = 'fridge' | 'freezer' | 'counter' | 'pantry';

const STORAGES: ScanStorage[] = ['fridge', 'freezer', 'counter', 'pantry'];

export function toStorage(value: unknown): ScanStorage {
  return STORAGES.includes(value as ScanStorage) ? (value as ScanStorage) : 'fridge';
}

export function isOutOfFridge(storage: ScanStorage): boolean {
  return storage === 'counter' || storage === 'pantry';
}

// Splits review rows into the main list (fridge and freezer) and "keep these out of the fridge",
// keeping the scan's order within each.
export function groupByStorage<T extends { storage: ScanStorage }>(items: T[]): { cold: T[]; outside: T[] } {
  const cold: T[] = [];
  const outside: T[] = [];
  for (const item of items) (isOutOfFridge(item.storage) ? outside : cold).push(item);
  return { cold, outside };
}

// Analytics for the out-of-fridge section: how many the scan set aside, how many people still
// added (re-included) and how many they left out (excluded, including ones swiped away).
export function outOfFridgeCounts(
  items: { storage: ScanStorage; selected: boolean; original: unknown; name: string }[],
  swipedAway = 0
): { out_of_fridge_detected: number; out_of_fridge_excluded: number; out_of_fridge_included: number } {
  const outside = items.filter((i) => i.original && isOutOfFridge(i.storage));
  const included = outside.filter((i) => i.selected && i.name.trim()).length;
  return {
    out_of_fridge_detected: outside.length + swipedAway,
    out_of_fridge_excluded: outside.length - included + swipedAway,
    out_of_fridge_included: included,
  };
}

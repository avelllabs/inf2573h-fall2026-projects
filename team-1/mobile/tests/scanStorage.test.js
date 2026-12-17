import { expect, test } from 'bun:test';
import { groupByStorage, isOutOfFridge, outOfFridgeCounts, toStorage } from '../src/lib/scanStorage.ts';

const row = (name, storage, selected, original = true) => ({ name, storage, selected, original: original ? { name } : null });

test('unknown or missing storage from older function versions counts as fridge', () => {
  expect(toStorage('pantry')).toBe('pantry');
  expect(toStorage(undefined)).toBe('fridge');
  expect(toStorage('shelf')).toBe('fridge');
  expect(['fridge', 'freezer', 'counter', 'pantry'].map(isOutOfFridge)).toEqual([false, false, true, true]);
});

test('groups review rows into the fridge list and the out-of-fridge list, keeping scan order', () => {
  const items = [row('Milk', 'fridge', true), row('Bananas', 'counter', false), row('Peas', 'freezer', true), row('Rice', 'pantry', false), row('Eggs', 'fridge', true)];
  const { cold, outside } = groupByStorage(items);
  expect(cold.map((i) => i.name)).toEqual(['Milk', 'Peas', 'Eggs']);
  expect(outside.map((i) => i.name)).toEqual(['Bananas', 'Rice']);
  expect(groupByStorage([])).toEqual({ cold: [], outside: [] });
});

test('counts out-of-fridge items people skipped and still added', () => {
  const items = [
    row('Milk', 'fridge', true),
    row('Bananas', 'counter', true),
    row('Bread', 'counter', false),
    row('Rice', 'pantry', false),
    row('', 'pantry', true),
    row('Honey', 'pantry', true, false),
  ];
  // "" is ticked but has no name, so it won't be saved; the hand-added row isn't from the scan.
  expect(outOfFridgeCounts(items)).toEqual({ out_of_fridge_detected: 4, out_of_fridge_excluded: 3, out_of_fridge_included: 1 });
  expect(outOfFridgeCounts(items, 2)).toEqual({ out_of_fridge_detected: 6, out_of_fridge_excluded: 5, out_of_fridge_included: 1 });
});

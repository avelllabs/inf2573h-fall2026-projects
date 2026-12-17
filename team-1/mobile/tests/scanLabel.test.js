import { expect, test } from 'bun:test';
import { scanLabel } from '../src/lib/scanLabel.ts';

const item = (name, opts = {}) => ({
  name,
  category: opts.category ?? 'dairy',
  storage: opts.storage ?? 'fridge',
  selected: opts.selected ?? true,
  original: opts.original === undefined ? { name, category: opts.category ?? 'dairy' } : opts.original,
});

test('kept items carry the final name and what the scan first said', () => {
  const renamed = { ...item('Greek yogurt'), original: { name: 'Yogurt', category: 'dairy' } };
  const label = scanLabel([renamed, item('Hummus', { original: null }), item('  ', { original: null })], []);
  expect(label.kept).toEqual([
    { name: 'Greek yogurt', category: 'dairy', storage: 'fridge', original: { name: 'Yogurt', category: 'dairy' } },
    { name: 'Hummus', category: 'dairy', storage: 'fridge', original: null },
  ]);
  expect(label.skipped).toEqual([]);
});

test('skipped items are the scan guesses not saved, marked as left out or swiped away', () => {
  const label = scanLabel(
    [item('Bananas', { category: 'produce', storage: 'counter', selected: false }), item('Detergent', { category: 'other', selected: false })],
    [item('Bag', { category: 'other' }), item('Typed by me', { original: null })]
  );
  expect(label.kept).toEqual([]);
  expect(label.skipped).toEqual([
    { name: 'Bananas', category: 'produce', storage: 'counter', outOfFridge: true, swiped: false },
    { name: 'Detergent', category: 'other', storage: 'fridge', outOfFridge: false, swiped: false },
    { name: 'Bag', category: 'other', storage: 'fridge', outOfFridge: false, swiped: true },
  ]);
});

test('skipped items use the original scan name even if the person edited it before unticking', () => {
  const edited = { ...item('Oat milk', { selected: false }), original: { name: 'Milk', category: 'dairy' } };
  expect(scanLabel([edited], []).skipped[0].name).toBe('Milk');
});

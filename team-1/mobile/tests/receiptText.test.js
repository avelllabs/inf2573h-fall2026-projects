import { expect, test } from 'bun:test';
import { receiptPurchaseLines } from '../src/lib/receiptText.ts';

const row = (text, index, position = {}) => ({
  text, x: 0.35, y: 0.12 + index * 0.06, width: 0.4, height: 0.025, slope: 0, ...position,
});

test('keeps bilingual labels, abbreviations, and repeated purchases in receipt order', () => {
  const rows = [
    'METRO', 'LAIT / MILK 2L 5,29', 'ORG BBY SPNCH 3,49', 'LAIT / MILK 2L 5,29',
    'SOUS-TOTAL 14,07', 'TOTAL 14,07', 'DEBIT ****1234',
  ].map((text, index) => row(text, index));
  expect(receiptPurchaseLines(rows)).toBe('LAIT / MILK 2L 5,29\nORG BBY SPNCH 3,49\nLAIT / MILK 2L 5,29');
});

test('aligns tilted price columns and keeps count details without summing unit prices', () => {
  const item = row('AVOCADO HASS', 1, { slope: 0.06 });
  const price = row('3.00', 1, { x: 0.8, y: item.y + 0.027, width: 0.1, slope: 0.06 });
  const rows = [row('GROCERY', 0, { slope: 0.06 }), item, row('3 @ $1.00', 2, { slope: 0.06 }),
    price, row('SUBTOTAL 3.00', 3, { slope: 0.06 }), row('TOTAL 3.00', 4, { slope: 0.06 })];
  expect(receiptPurchaseLines(rows)).toBe('AVOCADO HASS 3.00\n3 @ $1.00');
});

test('uses images for missing lines, clipped edges, an unreadable footer, or blank OCR', () => {
  const rows = [
    'GROCERY', 'BANANAS 1.99', 'MILK 4.99', 'SUBTOTAL 6.98', 'TOTAL 6.98',
  ].map((text, index) => row(text, index));
  expect(receiptPurchaseLines(rows.filter((line) => !line.text.startsWith('BANANAS')))).toBeNull();
  expect(receiptPurchaseLines(rows.map((line) => line.text.startsWith('MILK') ? { ...line, x: 0.15 } : line))).toBeNull();
  expect(receiptPurchaseLines(rows.map((line) => line.text.startsWith('TOTAL') ? { ...line, x: 0.15 } : line))).toBeNull();
  expect(receiptPurchaseLines(rows.slice(0, -1))).toBeNull();
  expect(receiptPurchaseLines([...rows.slice(0, -1), row('Total of your savings 2.00', 4)])).toBeNull();
  expect(receiptPurchaseLines([])).toBeNull();
});

test('skips informational savings and edge-clipped payment text while keeping billed discounts', () => {
  const rows = ['GROCERY', 'MILK 4.99', 'Saving 0.80', 'Saving -1.00', 'SUBTOTAL 3.99', 'TOTAL 3.99', 'DEBIT 3.99']
    .map((text, index) => row(text, index, index === 6 ? { x: 0.99 } : {}));
  expect(receiptPurchaseLines(rows)).toBe('MILK 4.99\nSaving -1.00');
});

test('reconciles the extended charge on a separate measurement line', () => {
  const rows = ['GROCERY', 'MILK 4.99', 'BOK CHOY', '(93)', '0.90 lb e $1. 99/lb 1.79', 'SUBTOTAL 6.78', 'TOTAL 6.78']
    .map((text, index) => row(text, index));
  expect(receiptPurchaseLines(rows)).toBe('MILK 4.99\nBOK CHOY\n(93)\n0.90 lb e $1. 99/lb 1.79');
  expect(receiptPurchaseLines(rows.filter((line) => line.text !== 'BOK CHOY'))).toBeNull();
});

test('cross-checks a joined subtotal label and preserves split decimal prices', () => {
  const rows = ['GROCERY', 'MILK 4. 99', 'SUBTOTALxyz 4. 99', 'TOTAL 4. 99'].map((text, index) => row(text, index));
  expect(receiptPurchaseLines(rows)).toBe('MILK 4. 99');
  expect(receiptPurchaseLines(rows.map((line) => line.text.startsWith('TOTAL') ? { ...line, text: 'TOTAL 5.99' } : line))).toBeNull();
});

test('recovers an unreadable subtotal from the total and printed taxes', () => {
  const rows = ['GROCERY', 'BANANAS 1.99', 'MILK 4.99', 'SUBTOTAL ?', 'HST 13% 0.52', 'TOTAL 7.50']
    .map((text, index) => row(text, index));
  expect(receiptPurchaseLines(rows)).toBe('BANANAS 1.99\nMILK 4.99');
  expect(receiptPurchaseLines(rows.filter((line) => !line.text.startsWith('BANANAS')))).toBeNull();
  expect(receiptPurchaseLines(rows.map((line) => line.text.startsWith('HST') ? { ...line, text: 'HST ?' } : line))).toBeNull();
  expect(receiptPurchaseLines(rows.map((line) => line.text.startsWith('HST') ? { ...line, text: 'CHARGE 0.52' } : line))).toBeNull();
});

test('checks detached subtotal amounts against the total before accepting them', () => {
  const rows = ['GROCERY', 'MILK 4.99', 'SUBTOTAL', '4.99', 'TOTAL 4.99'].map((text, index) => row(text, index));
  expect(receiptPurchaseLines(rows)).toBe('MILK 4.99');
  rows[3].text = '4.98';
  expect(receiptPurchaseLines(rows)).toBeNull();
});

test('recognizes a dash in the subtotal and tax split across columns', () => {
  const rows = ['GROCERY', 'MILK 4.99', 'SUBTOTAL 4-99', '0.00 HST (13.000)% 0.65', 'TOTAL 5.64']
    .map((text, index) => row(text, index));
  expect(receiptPurchaseLines(rows)).toBe('MILK 4.99');
  rows[2].text = 'SUBTOTAL ?';
  expect(receiptPurchaseLines(rows)).toBe('MILK 4.99');
});

test('recovers a missing count from an attached unit price and extended price', () => {
  const rows = ['GROCERY', 'AVOCADO HASS', '? @ $1.75 3.50', 'SUBTOTAL 3.50', 'TOTAL 3.50']
    .map((text, index) => row(text, index));
  expect(receiptPurchaseLines(rows)).toBe('AVOCADO HASS\n2 @ $1.75 3.50');
  rows[2].text = '? @ $1.70 3.50';
  expect(receiptPurchaseLines(rows)).toBe('AVOCADO HASS');
  expect(receiptPurchaseLines(rows.filter((line) => line.text !== 'AVOCADO HASS'))).toBeNull();
});

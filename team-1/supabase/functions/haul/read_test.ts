import { assertEquals } from 'jsr:@std/assert@1';
import { parseHaulInput, usesCompactReceipt } from './read.ts';

Deno.test('haul accepts the existing image request and the receipt text request', () => {
  assertEquals(parseHaulInput({ image: 'abc', mimeType: 'image/png' }), { type: 'image', image: 'abc', mimeType: 'image/png' });
  assertEquals(parseHaulInput({ receiptText: '  BANANAS 1.25\nMILK 4.99 ' }), {
    type: 'receipt_text', text: 'BANANAS 1.25\nMILK 4.99',
  });
  assertEquals(parseHaulInput({ receiptText: '' }), null);
  assertEquals(parseHaulInput({ receiptText: 'x'.repeat(6001) }), null);
  assertEquals(parseHaulInput(null), null);
});

Deno.test('compact output applies to long receipt text only', () => {
  const lines = Array.from({ length: 20 }, (_, i) => `ITEM ${i} 1.99`);
  assertEquals(usesCompactReceipt({ type: 'receipt_text', text: lines.join('\n') }), true);
  assertEquals(usesCompactReceipt({ type: 'receipt_text', text: lines.slice(1).join('\n\n') }), false);
  assertEquals(usesCompactReceipt({ type: 'image', image: 'abc', mimeType: 'image/jpeg' }), false);
});

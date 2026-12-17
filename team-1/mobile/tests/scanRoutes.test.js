import { beforeEach, expect, mock, test } from 'bun:test';
import { FunctionsHttpError } from '@supabase/supabase-js';

const complete = ['GROCERY', 'MILK 4.99', 'SUBTOTAL 4.99', 'TOTAL 4.99'].map((text, i) => ({
  text, x: 0.5, y: 0.15 + 0.15 * i, width: 0.5, height: 0.035, slope: 0,
}));
const requestId = 'ab1b57db-4591-4440-ab15-01a44b03e722';
mock.module('expo-crypto', () => ({ randomUUID: () => requestId }));
let lines;
let ocrDelay;
let firstError;
let requests;
mock.module('../modules/receipt-text/index.ts', () => ({ default: { read: async () => {
  if (ocrDelay) await Bun.sleep(ocrDelay);
  return lines;
} } }));
mock.module('../src/lib/supabase.ts', () => ({
  supabase: { functions: { invoke: async (name, { body }) => {
    requests.push({ name, body: JSON.parse(JSON.stringify(body)) });
    if (firstError && requests.length === 1) return { error: firstError };
    return { data: { scan_id: 'scan', kind: 'receipt', items: [{ name: 'Milk', category: 'dairy' }] } };
  } } },
}));
mock.module('expo-image-manipulator', () => ({
  ImageManipulator: { manipulate: () => ({
    resize: () => ({ renderAsync: async () => ({ saveAsync: async () => ({ base64: 'image' }) }) }),
  }) },
  SaveFormat: { JPEG: 'jpeg' },
}));

const { scanGroceries } = await import('../src/lib/scan.ts');

beforeEach(() => {
  lines = complete;
  ocrDelay = 0;
  firstError = null;
  requests = [];
});

test('a readable receipt sends purchase lines and OCR timing without the image', async () => {
  ocrDelay = 850;
  expect((await scanGroceries('file:///receipt.jpg')).route).toBe('receipt_text');
  expect(requests).toEqual([{
    name: 'haul',
    body: { scan_request_id: requestId, receiptText: 'MILK 4.99', client_timing: { ocr_wait: 'until_complete', ocr_outcome: 'text', ocr_ms: expect.any(Number) } },
  }]);
  expect(requests[0].body.client_timing.ocr_ms).toBeGreaterThan(800);
});

test('an unreadable subtotal still sends receipt text when the prices add up to the total', async () => {
  lines = complete.map((line) => line.text.startsWith('SUBTOTAL') ? { ...line, text: 'SUBTOTAL ?' } : line);
  expect((await scanGroceries('file:///receipt.jpg')).route).toBe('receipt_text');
  expect(requests).toEqual([{
    name: 'haul',
    body: { scan_request_id: requestId, receiptText: 'MILK 4.99', client_timing: { ocr_wait: 'until_complete', ocr_outcome: 'text', ocr_ms: expect.any(Number) } },
  }]);
});

test('an incomplete receipt goes straight to the existing image request', async () => {
  lines = complete.slice(0, -1);
  const result = await scanGroceries('file:///receipt.jpg');
  expect(result).toMatchObject({ route: 'image', fallback: 'ocr_inconclusive' });
  expect(requests).toEqual([{
    name: 'haul',
    body: {
      scan_request_id: requestId,
      image: 'image',
      mimeType: 'image/jpeg',
      client_timing: {
        ocr_wait: 'until_complete', ocr_outcome: 'inconclusive', ocr_rejection: 'total_missing',
        ocr_ms: expect.any(Number), image_prepare_ms: expect.any(Number),
      },
    },
  }]);
});

test('a text response that cannot be read retries once with the image', async () => {
  firstError = new FunctionsHttpError(Response.json({
    error: 'receipt_unreadable', timing: { trace_id: 'text-attempt', server_ms: 90 },
  }, { status: 422 }));
  const result = await scanGroceries('file:///receipt.jpg');
  expect(result).toMatchObject({ route: 'image', fallback: 'text_rejected' });
  expect(requests).toHaveLength(2);
  expect(requests[0].body).toMatchObject({ scan_request_id: requestId, receiptText: 'MILK 4.99' });
  expect(requests[1].body).toMatchObject({
    scan_request_id: requestId,
    image: 'image',
    mimeType: 'image/jpeg',
    client_timing: { text_trace_id: 'text-attempt', text_server_ms: 90, text_request_ms: expect.any(Number) },
  });
});

test('a recoverable server error resubmits the same scan without switching routes', async () => {
  firstError = new FunctionsHttpError(Response.json({ error: 'scan_unavailable' }, { status: 503 }));
  expect((await scanGroceries('file:///receipt.jpg')).route).toBe('receipt_text');
  expect(requests).toHaveLength(2);
  expect(requests[1]).toEqual(requests[0]);
});

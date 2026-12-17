import { assertEquals } from 'jsr:@std/assert@1';
import { clientTiming } from './timing.ts';

Deno.test('client timing accepts only bounded timings, known OCR outcomes, and a trace ID', () => {
  const traceId = '1f2fad60-786d-40fd-97c5-aa1a5f453513';
  assertEquals(clientTiming({
    capture_ms: 12.6,
    ocr_ms: 4500,
    ocr_outcome: 'timeout',
    text_request_ms: 14_003,
    text_server_ms: 13_500,
    text_trace_id: traceId,
    image_prepare_ms: -1,
    user_id: 'private',
    receiptText: 'private receipt content',
  }), {
    capture_ms: 13,
    ocr_ms: 4500,
    ocr_outcome: 'timeout',
    text_request_ms: 14_003,
    text_server_ms: 13_500,
    text_trace_id: traceId,
  });
  assertEquals(clientTiming({
    capture_ms: Infinity,
    ocr_ms: '123',
    image_prepare_ms: 300_001,
    ocr_outcome: 'private receipt content',
    ocr_rejection: 'private receipt content',
    text_trace_id: 'private',
  }), {});
  assertEquals(clientTiming(null), {});
  assertEquals(clientTiming({ ocr_outcome: 'inconclusive', ocr_rejection: 'subtotal_mismatch' }), {
    ocr_outcome: 'inconclusive',
    ocr_rejection: 'subtotal_mismatch',
  });
  assertEquals(clientTiming({ ocr_wait: 'until_complete', ocr_outcome: 'no_text', ocr_ms: 1200 }), {
    ocr_wait: 'until_complete',
    ocr_outcome: 'no_text',
    ocr_ms: 1200,
  });
});

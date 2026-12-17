// Copy only known, bounded measurements from the client into operational traces.
export function clientTiming(value: unknown): Record<string, string | number> {
  if (!value || typeof value !== 'object') return {};
  const input = value as Record<string, unknown>;
  const metrics: Record<string, string | number> = {};
  for (const key of ['capture_ms', 'ocr_ms', 'image_prepare_ms', 'text_request_ms', 'text_server_ms']) {
    const ms = input[key];
    if (typeof ms === 'number' && Number.isFinite(ms) && ms >= 0 && ms <= 300_000) {
      metrics[key] = Math.round(ms);
    }
  }
  if (input.ocr_wait === 'until_complete') metrics.ocr_wait = input.ocr_wait;
  const outcome = input.ocr_outcome;
  if (typeof outcome === 'string' && ['text', 'unavailable', 'inconclusive', 'no_text', 'timeout', 'error'].includes(outcome)) {
    metrics.ocr_outcome = outcome;
  }
  const rejection = input.ocr_rejection;
  if (outcome === 'inconclusive' && typeof rejection === 'string' && [
    'subtotal_missing', 'purchase_section_missing', 'subtotal_invalid', 'total_missing', 'subtotal_label_uncertain',
    'purchase_section_clipped', 'purchase_row_invalid', 'subtotal_mismatch', 'text_too_long',
  ].includes(rejection)) metrics.ocr_rejection = rejection;
  const previous = input.text_trace_id;
  if (typeof previous === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(previous)) {
    metrics.text_trace_id = previous;
  }
  return metrics;
}

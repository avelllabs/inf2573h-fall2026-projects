import { type GeminiError, geminiJson } from '../_shared/gemini.ts';
import type { HaulTrace } from '../_shared/langsmith.ts';
import { cleanItems, cleanReceiptRows, type HaulItem } from './items.ts';
import { COMPACT_RECEIPT_PROMPT, COMPACT_RECEIPT_SCHEMA, PROMPT, RECEIPT_PROMPT, SCHEMA } from './prompt.ts';

const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const MAX_RECEIPT_TEXT = 6000;
const MIN_COMPACT_RECEIPT_LINES = 20;

export type HaulInput =
  | { type: 'receipt_text'; text: string }
  | { type: 'image'; image: string; mimeType: 'image/jpeg' | 'image/png' };

export function parseHaulInput(body: { receiptText?: unknown; image?: unknown; mimeType?: unknown } | null): HaulInput | null {
  if (typeof body?.receiptText === 'string') {
    const text = body.receiptText.trim();
    return text && text.length <= MAX_RECEIPT_TEXT ? { type: 'receipt_text', text } : null;
  }
  const image = typeof body?.image === 'string' ? body.image : '';
  if (!image || image.length * 0.75 > MAX_IMAGE_BYTES) return null;
  return { type: 'image', image, mimeType: body?.mimeType === 'image/png' ? 'image/png' : 'image/jpeg' };
}

type HaulResult =
  | { kind: string | undefined; model: string; traceId: string; items: HaulItem[] }
  | { error: GeminiError | 'receipt_unreadable' };

export function usesCompactReceipt(input: HaulInput): boolean {
  return input.type === 'receipt_text' && input.text.split('\n').filter((line) => line.trim()).length >= MIN_COMPACT_RECEIPT_LINES;
}

export async function readHaul(input: HaulInput, trace?: HaulTrace, onGeminiDone?: () => void): Promise<HaulResult> {
  const receipt = input.type === 'receipt_text';
  const compact = usesCompactReceipt(input);
  const parts = receipt
    ? [{ text: compact ? COMPACT_RECEIPT_PROMPT : RECEIPT_PROMPT }, { text: input.text }]
    : [{ inline_data: { mime_type: input.mimeType, data: input.image } }, { text: PROMPT }];
  const answer = await geminiJson(parts, compact ? COMPACT_RECEIPT_SCHEMA : SCHEMA, 0.2, 'haul', input.type,
    compact ? 'responseJsonSchema' : 'responseSchema', trace);
  onGeminiDone?.();
  if ('error' in answer) {
    return { error: receipt && answer.error === 'bad_output' ? 'receipt_unreadable' : answer.error };
  }

  const reply = answer.data as { kind?: string; items?: unknown[] } | null;
  const items = compact ? cleanReceiptRows(answer.data) : cleanItems(reply?.items);
  const kind = compact ? 'receipt' : reply?.kind;
  if (receipt && (kind !== 'receipt' || !items.length)) {
    return { error: 'receipt_unreadable' };
  }
  return { model: answer.model, traceId: answer.traceId, kind, items };
}

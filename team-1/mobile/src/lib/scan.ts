import { FunctionsHttpError } from '@supabase/supabase-js';
import { randomUUID } from 'expo-crypto';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import ReceiptText from '../../modules/receipt-text';

import { inspectReceiptText, type ReceiptTextRejection, type RecognizedLine } from '@/lib/receiptText';
import { ScanStorage, toStorage } from '@/lib/scanStorage';
import { supabase } from '@/lib/supabase';
import { makeScanItem, ScanSource, toCategory } from '@/store/scanStore';

export type ScanError = 'failed' | 'cancelled' | 'no_food' | 'limit' | 'offline' | 'unavailable';

export class ScanFailure extends Error {
  constructor(public code: ScanError) {
    super(code);
  }
}

const PHOTO_MAX_WIDTH = 1024;

interface HaulItem {
  name: string;
  category: string;
  quantity: string;
  days: number | null;
  confidence: number;
  // Older deployments of the function don't send these; treat missing as fridge.
  storage?: ScanStorage;
  storage_tip?: string | null;
}

interface HaulResponse {
  kind?: string;
  scan_id?: string;
  items?: HaulItem[];
  timing?: { trace_id?: string; server_ms?: number };
}

type HaulBody = { receiptText: string } | { image: string | undefined; mimeType: 'image/jpeg' };

export interface ScanTiming {
  capture_ms?: number;
  ocr_ms?: number;
  ocr_wait?: 'until_complete';
  ocr_outcome?: 'text' | 'unavailable' | 'inconclusive' | 'no_text' | 'error';
  ocr_rejection?: ReceiptTextRejection;
  image_prepare_ms?: number;
  text_request_ms?: number;
  text_server_ms?: number;
  text_trace_id?: string;
  image_request_ms?: number;
  image_server_ms?: number;
  image_trace_id?: string;
}

export function elapsedMs(start: number) {
  return Math.round(performance.now() - start);
}

async function readReceipt(uri: string, read: (uri: string) => Promise<RecognizedLine[]>, timing: ScanTiming) {
  try {
    const lines = await read(uri);
    if (!lines.length) {
      timing.ocr_outcome = 'no_text';
      return null;
    }
    const result = inspectReceiptText(lines);
    timing.ocr_outcome = result.text ? 'text' : 'inconclusive';
    timing.ocr_rejection = result.rejection;
    return result.text;
  } catch {
    timing.ocr_outcome = 'error';
    return null;
  }
}

async function invokeHaul(body: HaulBody, requestId: string, timing: ScanTiming, signal?: AbortSignal): Promise<HaulResponse | null> {
  if (!supabase) throw new ScanFailure('offline');
  if (signal?.aborted) throw new ScanFailure('cancelled');
  const route = 'receiptText' in body ? 'text' : 'image';
  const started = performance.now();
  const client = supabase;
  const invoke = () => client.functions.invoke<HaulResponse>('haul', {
    body: { ...body, scan_request_id: requestId, client_timing: timing }, signal,
  });
  async function call() {
    const { data, error } = await invoke();
    const payload = error instanceof FunctionsHttpError ? await error.context.json().catch(() => null) : data;
    return { data, error, payload };
  }
  let { data, error, payload } = await call();
  // This response identifies a server that supports replaying the same scan ID.
  // Older deployments can still scan, including falling back to the image route.
  if (!signal?.aborted && payload?.error === 'scan_unavailable') {
    ({ data, error, payload } = await call());
  }
  timing[`${route}_request_ms`] = elapsedMs(started);
  if (signal?.aborted) throw new ScanFailure('cancelled');
  if (typeof payload?.timing?.server_ms === 'number') timing[`${route}_server_ms`] = payload.timing.server_ms;
  if (typeof payload?.timing?.trace_id === 'string') timing[`${route}_trace_id`] = payload.timing.trace_id;
  if (!error) return data;
  if (error instanceof FunctionsHttpError) {
    if (payload?.error === 'scan_unavailable') throw new ScanFailure('unavailable');
    if (payload?.error === 'scan_limit') throw new ScanFailure('limit');
    // Older deployments only accept images. An unreadable text reply can also use
    // the existing image path without saving or counting the rejected attempt.
    if ('receiptText' in body && ['bad_image', 'receipt_unreadable'].includes(payload?.error)) return null;
    throw new ScanFailure('failed');
  }
  throw new ScanFailure('offline');
}

export async function scanGroceries(uri: string, signal?: AbortSignal, timing: ScanTiming = {}) {
  if (!supabase) throw new ScanFailure('offline');
  if (signal?.aborted) throw new ScanFailure('cancelled');
  const requestId = randomUUID();
  timing.ocr_outcome = 'unavailable';
  let fallback: 'ocr_inconclusive' | 'text_rejected' | undefined;
  let data: HaulResponse | null = null;
  if (ReceiptText?.read) {
    const started = performance.now();
    timing.ocr_wait = 'until_complete';
    const text = await readReceipt(uri, ReceiptText.read, timing);
    timing.ocr_ms = elapsedMs(started);
    if (text) data = await invokeHaul({ receiptText: text }, requestId, timing, signal);
    if (!data) fallback = text ? 'text_rejected' : 'ocr_inconclusive';
  }
  const route = data ? 'receipt_text' as const : 'image' as const;
  if (!data) {
    if (signal?.aborted) throw new ScanFailure('cancelled');
    const started = performance.now();
    const image = await ImageManipulator.manipulate(uri).resize({ width: PHOTO_MAX_WIDTH }).renderAsync();
    const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.7, base64: true });
    timing.image_prepare_ms = elapsedMs(started);
    data = await invokeHaul({ image: saved.base64, mimeType: 'image/jpeg' }, requestId, timing, signal);
  }

  const items = data?.items ?? [];
  if (items.length === 0) throw new ScanFailure('no_food');
  return {
    source: (data?.kind === 'receipt' ? 'receipt' : 'photo') as ScanSource,
    route,
    fallback,
    scanId: typeof data?.scan_id === 'string' ? data.scan_id : null,
    items: items.map((item) =>
      makeScanItem({
        name: item.name,
        category: toCategory(item.category),
        quantity: item.quantity,
        days: item.days ?? undefined,
        confidence: item.confidence,
        storage: toStorage(item.storage),
        storageTip: item.storage_tip || null,
      })
    ),
  };
}

export function scanErrorCopy(code: ScanError): string {
  switch (code) {
    case 'no_food':
      return 'No food spotted. Fill the frame and try again.';
    case 'limit':
      return 'That’s 10 scans today. Use Quick add, or scan again tomorrow.';
    case 'unavailable':
      return 'Scanning is temporarily unavailable. Try again.';
    case 'offline':
      return 'Scanning needs a connection. Try again when you’re back online.';
    default:
      return 'Couldn’t read that photo. Try again in better light.';
  }
}

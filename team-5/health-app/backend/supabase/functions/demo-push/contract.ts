export const title = 'Ready when you are';
export const body = "Rest is part of progress. Feel up to five minutes of gentle movement today? Let's take it one small step at a time.";
export const uuid = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
const statuses = new Set(['sending', 'accepted', 'pending', 'provider_delivered', 'failed', 'unknown']);
const errors = new Set(['DeviceNotRegistered', 'MessageTooBig', 'MessageRateExceeded', 'MismatchSenderId', 'InvalidCredentials', 'ProviderError']);
export type DemoRequest = { control_id: string; request_id: string; action: 'send' | 'status' };
export function receipt(value: unknown, request: DemoRequest) {
  const row = value as Record<string, unknown> | null;
  if (!row || row.control_id !== request.control_id || row.request_id !== request.request_id ||
      typeof row.status !== 'string' || !statuses.has(row.status) ||
      (row.status === 'failed' ? typeof row.error_code !== 'string' || !errors.has(row.error_code) : row.error_code != null)) throw Error('invalid receipt');
  return { control_id: request.control_id, request_id: request.request_id, status: row.status,
    ...(row.status === 'failed' ? { error_code: row.error_code as string } : {}) };
}
export async function readRequest(req: Request, signal: AbortSignal): Promise<DemoRequest> {
  if (req.headers.get('content-type')?.split(';')[0].trim() !== 'application/json' ||
      Number(req.headers.get('content-length') ?? 0) > 1024) throw Error('invalid request');
  const reader = req.body?.getReader();
  if (!reader) throw Error('invalid request');
  const pieces: Uint8Array[] = []; let size = 0;
  const cancel = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener('abort', cancel, { once: true });
  try {
    if (signal.aborted) throw Error('aborted');
    while (true) {
      const { value, done } = await reader.read();
      if (signal.aborted) throw Error('aborted');
      if (done) break;
      size += value.length;
      if (size > 1024) { cancel(); throw Error('invalid request'); }
      pieces.push(value);
    }
  } finally { signal.removeEventListener('abort', cancel); reader.releaseLock(); }
  const bytes = new Uint8Array(size); let offset = 0;
  for (const piece of pieces) { bytes.set(piece, offset); offset += piece.length; }
  const value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).sort().join(',') !== 'action,control_id,request_id' ||
      !uuid(value.control_id) || !uuid(value.request_id) || !['send', 'status'].includes(value.action)) throw Error('invalid request');
  return { control_id: value.control_id.toLowerCase(), request_id: value.request_id.toLowerCase(), action: value.action };
}

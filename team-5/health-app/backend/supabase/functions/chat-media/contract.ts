import { ChatMediaError, MAX_CHAT_MEDIA_BODY_BYTES, type ChatMediaRequest } from '../../../../shared/chat-media.ts';
export async function chatMediaHash(input: ChatMediaRequest): Promise<string> {
  const payload = input.action === 'image'
    ? [input.action, input.mimeType, input.imageBase64, input.question, input.locale]
    : [input.action, input.mimeType, input.audioBase64, input.locale];
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(payload)));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}
export async function readChatMediaJson(input: Request | Response, limit = MAX_CHAT_MEDIA_BODY_BYTES, signal?: AbortSignal): Promise<unknown> {
  const tooLarge = () => new ChatMediaError('CHAT_MEDIA_TOO_LARGE', 413, 'This file is too large. Use a shorter recording or smaller photo.');
  const timeout = () => new ChatMediaError('CHAT_MEDIA_TIMEOUT', 504, 'The media request took too long. Try again.');
  const size = input.headers.get('content-length');
  if (size !== null && (!/^\d+$/.test(size) || Number(size) > limit)) throw tooLarge();
  if (!input.body) throw new ChatMediaError('INVALID_CHAT_MEDIA_REQUEST', 400, 'Send a JSON media request.');
  const reader = input.body.getReader(); const chunks: Uint8Array[] = []; let total = 0;
  const abort = () => { void reader.cancel().catch(() => {}); };
  signal?.addEventListener('abort', abort, { once: true });
  try {
    if (signal?.aborted) throw timeout();
    while (true) {
      const chunk = await reader.read();
      if (signal?.aborted) throw timeout();
      if (chunk.done) break;
      total += chunk.value.byteLength; if (total > limit) { await reader.cancel(); throw tooLarge(); }
      chunks.push(chunk.value);
    }
    const bytes = new Uint8Array(total); let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    try { return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); }
    catch { throw new ChatMediaError('INVALID_CHAT_MEDIA_REQUEST', 400, 'Send valid JSON media data.'); }
  } finally { signal?.removeEventListener('abort', abort); reader.releaseLock(); }
}

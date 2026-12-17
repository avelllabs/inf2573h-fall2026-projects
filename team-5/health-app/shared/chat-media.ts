export const MAX_CHAT_AUDIO_BYTES = 8 * 1024 * 1024;
export const MAX_CHAT_IMAGE_BYTES = 3 * 1024 * 1024;
/** Recording UI cap; the server validates bytes/container, not a claimed duration. */
export const MAX_CHAT_AUDIO_SECONDS = 64;
export const MAX_CHAT_MEDIA_BODY_BYTES = 12 * 1024 * 1024;
export const MAX_CHAT_TEXT_LENGTH = 12000;
export type ChatMediaLocale = 'en' | 'zh-CN';
export type ChatMediaRequest =
  | { request_id: string; action: 'transcribe'; audioBase64: string; mimeType: 'audio/mp4' | 'audio/webm'; locale: ChatMediaLocale }
  | { request_id: string; action: 'image'; imageBase64: string; mimeType: 'image/jpeg'; question: string; locale: ChatMediaLocale };
export type ChatMediaReceipt = { request_id: string; text: string };
export class ChatMediaError extends Error {
  constructor(public code: string, public status: number, message: string) { super(message); this.name = 'ChatMediaError'; }
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const record = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const exact = (value: Record<string, unknown>, keys: string[]) => Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const invalid = () => new ChatMediaError('INVALID_CHAT_MEDIA_REQUEST', 400, 'Choose a supported recording or JPEG image and try again.');
function decode(value: unknown, limit: number): string {
  if (typeof value !== 'string' || !value || value.length > Math.ceil(limit / 3) * 4 || value.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) throw invalid();
  let bytes: string;
  try { bytes = atob(value); } catch { throw invalid(); }
  if (bytes.length > limit || btoa(bytes) !== value) throw invalid();
  return bytes;
}
export function parseChatMediaRequest(value: unknown): ChatMediaRequest {
  if (!record(value) || typeof value.request_id !== 'string' || !uuid.test(value.request_id) || !['en', 'zh-CN'].includes(value.locale as string)) throw invalid();
  if (value.action === 'transcribe') {
    if (!exact(value, ['request_id', 'action', 'audioBase64', 'mimeType', 'locale']) || !['audio/mp4', 'audio/webm'].includes(value.mimeType as string)) throw invalid();
    const bytes = decode(value.audioBase64, MAX_CHAT_AUDIO_BYTES);
    if (value.mimeType === 'audio/mp4') {
      // ISO base-media container: a complete ftyp box, without trusting the extension.
      const size = bytes.length >= 16 ? (bytes.charCodeAt(0) * 16777216 + bytes.charCodeAt(1) * 65536 + bytes.charCodeAt(2) * 256 + bytes.charCodeAt(3)) : 0;
      if (size < 16 || size > bytes.length || bytes.slice(4, 8) !== 'ftyp') throw invalid();
    } else if (bytes.length < 12 || bytes.slice(0, 4) !== '\x1a\x45\xdf\xa3' || !bytes.slice(4, 256).includes('webm')) throw invalid();
    return value as ChatMediaRequest;
  }
  if (value.action === 'image') {
    if (!exact(value, ['request_id', 'action', 'imageBase64', 'mimeType', 'question', 'locale']) || value.mimeType !== 'image/jpeg' || typeof value.question !== 'string' || !value.question.trim() || value.question.length > 2000) throw invalid();
    const bytes = decode(value.imageBase64, MAX_CHAT_IMAGE_BYTES);
    if (bytes.length < 8 || bytes.slice(0, 3) !== '\xff\xd8\xff' || bytes.slice(-2) !== '\xff\xd9') throw invalid();
    return { ...value, question: value.question.trim() } as ChatMediaRequest;
  }
  throw invalid();
}
export function parseChatMediaReceipt(value: unknown, expectedRequestId?: string): ChatMediaReceipt {
  if (!record(value) || !exact(value, ['request_id', 'text']) || typeof value.request_id !== 'string' || !uuid.test(value.request_id) ||
      expectedRequestId !== undefined && value.request_id !== expectedRequestId || typeof value.text !== 'string' || !value.text.trim() || value.text.length > MAX_CHAT_TEXT_LENGTH) {
    throw new ChatMediaError('INVALID_CHAT_MEDIA_RESPONSE', 502, 'The media reply could not be verified. Try again.');
  }
  return { request_id: value.request_id, text: value.text.trim() };
}

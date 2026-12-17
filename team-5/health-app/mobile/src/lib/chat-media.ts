import { FunctionsHttpError } from '@supabase/supabase-js';
import { parseChatMediaReceipt, parseChatMediaRequest, type ChatMediaRequest, type ChatMediaReceipt } from '../../../shared/chat-media';
import { supabase } from './supabase';

export class ChatMediaClientError extends Error {
  constructor(public code: string) { super(code); this.name = 'ChatMediaClientError'; }
}
/** A single, explicitly requested upload. Never retries an uncertain provider operation. */
export async function sendChatMedia(request: ChatMediaRequest, signal: AbortSignal): Promise<ChatMediaReceipt> {
  if (!supabase) throw new ChatMediaClientError('UNAVAILABLE');
  if (signal.aborted) throw new ChatMediaClientError('CANCELLED');
  const body = parseChatMediaRequest(request);
  const session = await supabase.auth.getSession();
  const account = session.data.session?.user.id, token = session.data.session?.access_token;
  if (session.error || !account || !token || session.data.session?.user.is_anonymous) throw new ChatMediaClientError('SIGN_IN_REQUIRED');
  const { data, error } = await supabase.functions.invoke('chat-media', { body, signal, timeout: 75000, headers: { Authorization: `Bearer ${token}` } });
  const current = await supabase.auth.getSession();
  if (signal.aborted) throw new ChatMediaClientError('CANCELLED');
  if (current.error || current.data.session?.user.id !== account) throw new ChatMediaClientError('ACCOUNT_CHANGED');
  if (error) {
    if (error instanceof FunctionsHttpError) {
      try { const failure = await error.context.json(); const code = failure?.error?.code ?? failure?.code; if (typeof code === 'string' && /^[A-Z_]{1,80}$/.test(code)) throw new ChatMediaClientError(code); }
      catch (failure) { if (failure instanceof ChatMediaClientError) throw failure; }
    }
    throw new ChatMediaClientError('CONNECTION_UNKNOWN');
  }
  try { return parseChatMediaReceipt(data, body.request_id); } catch { throw new ChatMediaClientError('INVALID_MEDIA_RESULT'); }
}

/** Keep voice output readable; original full text and all plan controls stay in the chat. */
export function speechText(text: string, limit = 3000): string {
  return text.replace(/```[\s\S]*?```/g, '').replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/^\s*[#>*-]+\s*/gm, '').replace(/[*_`]/g, '').replace(/\s+/g, ' ').trim().slice(0, Math.max(0, Math.min(limit, 3000)));
}
export function normalizeRecordingMime(value: string): 'audio/mp4' | 'audio/webm' {
  const mime = value.split(';', 1)[0].trim().toLowerCase();
  if (mime === 'audio/webm') return mime;
  if (mime === 'audio/mp4' || mime === 'audio/m4a' || mime === 'audio/x-m4a') return 'audio/mp4';
  throw new ChatMediaClientError('AUDIO_FORMAT_UNSUPPORTED');
}

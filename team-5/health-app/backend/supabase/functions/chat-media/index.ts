import { createClient } from 'npm:@supabase/supabase-js@2.117.3';
import { ChatMediaError, parseChatMediaRequest, parseChatMediaReceipt } from '../../../../shared/chat-media.ts';
import { chatMediaHash, readChatMediaJson } from './contract.ts';
import { processChatMedia } from './provider.ts';
import { withAiUsage } from '../_shared/ai-usage.ts';
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
function keyFromMap(name: string, legacy: string) { try { const key = JSON.parse(Deno.env.get(name) ?? '{}').default; if (typeof key === 'string' && key) return key; } catch { /* Support existing project keys. */ } return Deno.env.get(legacy) ?? ''; }
function databaseError(message: string) {
  return message.includes('CHAT_MEDIA_RATE_LIMIT') ? new ChatMediaError('CHAT_MEDIA_RATE_LIMIT', 429, 'You have reached the media limit. You can continue by typing.') :
    message.includes('CHAT_MEDIA_REQUEST_CONFLICT') ? new ChatMediaError('CHAT_MEDIA_REQUEST_CONFLICT', 409, 'This request ID was used for different media. Start a new request.') :
      new ChatMediaError('CHAT_MEDIA_DATABASE_UNAVAILABLE', 503, 'The media request could not be confirmed. You can type your message.');
}
Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: { code: 'METHOD_NOT_ALLOWED', message: 'Use POST.' } }, 405);
  const deadline = Date.now() + 70000; const signal = AbortSignal.any([AbortSignal.timeout(70000), req.signal]);
  const boundedFetch: typeof fetch = (url, options) => fetch(url, { ...options, signal: options?.signal ? AbortSignal.any([options.signal, signal]) : signal });
  const url = Deno.env.get('SUPABASE_URL') ?? ''; const secret = keyFromMap('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY'); const publicKey = keyFromMap('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY');
  const admin = url && secret ? createClient(url, secret, { global: { fetch: boundedFetch }, auth: { persistSession: false, autoRefreshToken: false } }) : null;
  let userId: string | undefined; let requestId: string | undefined; let reserved = false;
  try {
    if (!url || !publicKey || !admin) throw new ChatMediaError('CHAT_MEDIA_NOT_CONFIGURED', 503, 'Media assistance is being configured.');
    const authorization = req.headers.get('Authorization') ?? ''; const bearer = /^Bearer\s+(\S+)$/i.exec(authorization);
    if (!bearer) throw new ChatMediaError('SIGN_IN_REQUIRED', 401, 'Sign in to use media in Chat.');
    const client = createClient(url, publicKey, { global: { headers: { Authorization: authorization }, fetch: boundedFetch }, auth: { persistSession: false, autoRefreshToken: false } });
    const { data: auth, error: authError } = await client.auth.getUser(bearer[1]);
    if (authError || !auth.user || auth.user.is_anonymous) throw new ChatMediaError('SIGN_IN_REQUIRED', 401, 'Sign in to use media in Chat.');
    userId = auth.user.id;
    if (req.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') throw new ChatMediaError('INVALID_CHAT_MEDIA_REQUEST', 415, 'Send JSON media data.');
    const input = parseChatMediaRequest(await readChatMediaJson(req, undefined, signal)); requestId = input.request_id;
    const apiKey = Deno.env.get('OPENAI_API_KEY') || Deno.env.get('OpenAI_API_KEY');
    if (!apiKey) throw new ChatMediaError('CHAT_MEDIA_AI_NOT_CONFIGURED', 503, 'Media assistance is not connected yet.');
    const { data: reservation, error: reservationError } = await admin.rpc('reserve_chat_media_request', { p_id: requestId, p_user_id: userId, p_action: input.action, p_hash: await chatMediaHash(input) });
    if (reservationError) throw databaseError(reservationError.message);
    if (!reservation || typeof reservation.created !== 'boolean' || !['processing', 'completed', 'failed'].includes(reservation.status) || reservation.created && reservation.status !== 'processing') throw databaseError('');
    if (!reservation.created) throw new ChatMediaError(reservation.status === 'completed' ? 'CHAT_MEDIA_ALREADY_COMPLETED' : reservation.status === 'processing' ? 'CHAT_MEDIA_IN_PROGRESS' : 'CHAT_MEDIA_ATTEMPT_FAILED', 409,
      reservation.status === 'completed' ? 'This request completed already. Replies are not stored; start a new request if you lost the reply.' : reservation.status === 'processing' ? 'This media request is still processing.' : 'This attempt did not finish. Start a new request.');
    reserved = true;
    const text = await withAiUsage({userId,requestId,feature:input.action==='image'?'chat_image':'chat_transcribe',serverUrl:url,serviceKey:secret,priceCatalog:Deno.env.get('AI_USAGE_PRICE_CATALOG')},boundedFetch,
      tracked=>processChatMedia(apiKey, input, tracked, { transcription: Deno.env.get('CHAT_TRANSCRIPTION_MODEL'), image: Deno.env.get('CHAT_IMAGE_MODEL') }, deadline - Date.now()));
    const receipt = parseChatMediaReceipt({ request_id: requestId, text }, requestId);
    const completion = await admin.rpc('complete_chat_media_request', { p_id: requestId, p_user_id: userId, p_status: 'completed' });
    if (completion.error) throw databaseError(completion.error.message);
    return json(receipt);
  } catch (error) {
    const safe = error instanceof ChatMediaError ? error : new ChatMediaError('CHAT_MEDIA_UNAVAILABLE', 503, 'Media assistance is unavailable. You can type your message.');
    if (admin && reserved && requestId && userId) { try { await admin.rpc('complete_chat_media_request', { p_id: requestId, p_user_id: userId, p_status: 'failed' }); } catch { /* Stale reservations remain quota counted. */ } }
    console.warn('chat_media_request_failed', { code: safe.code });
    return json({ error: { code: safe.code, message: safe.message } }, safe.status);
  }
});

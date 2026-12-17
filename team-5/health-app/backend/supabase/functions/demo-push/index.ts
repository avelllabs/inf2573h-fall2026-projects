import { createClient } from 'npm:@supabase/supabase-js@2.117.3';
import { parseTickets, parseReceipts, providerError, readExpoJson, validTicketId } from '../push-nudges/messages.ts';
import { body, title, readRequest, receipt, uuid, type DemoRequest } from './contract.ts';

const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), {
  status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
});
const fail = (error: string, status: number) => json({ error }, status);
function serverKey() {
  try { const key = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default; if (typeof key === 'string') return key; } catch { /* legacy environment */ }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
}
const knownErrors: Record<string, number> = { DEMO_UNAUTHORIZED: 401, DEMO_INVALID_REQUEST: 400, DEMO_UNAVAILABLE: 409, DEMO_RATE_LIMIT: 429, DEMO_REQUEST_NOT_FOUND: 404 };

/** Dedicated, operator-provisioned capability: not a Supabase user or service JWT. */
Deno.serve(async req => {
  if (req.method !== 'POST') return fail('DEMO_INVALID_REQUEST', 405);
  const match = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.get('authorization') ?? '');
  if (!match) return fail('DEMO_UNAUTHORIZED', 401);
  const signal = AbortSignal.timeout(20000);
  let request: DemoRequest;
  try { request = await readRequest(req, signal); } catch { return fail('DEMO_INVALID_REQUEST', 400); }
  const url = Deno.env.get('SUPABASE_URL') ?? '', key = serverKey();
  if (!url || !key) return fail('DEMO_UNAVAILABLE', 503);
  const boundedFetch: typeof fetch = (input, init) => fetch(input, { ...init, signal: AbortSignal.any([signal, ...(init?.signal ? [init.signal] : [])]) });
  const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: boundedFetch } });
  let reserved = false;
  const complete = async (stage: 'ticket' | 'receipt', status: string, ticketId: string | null, errorCode: string | null) => {
    const result = await admin.rpc('complete_demo_push', { p_control_id: request.control_id, p_request_id: request.request_id,
      p_stage: stage, p_status: status, p_ticket_id: ticketId, p_error_code: errorCode });
    if (result.error) throw Error('unconfirmed');
    return receipt(result.data, request);
  };
  try {
    const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(match[1])))].map(byte => byte.toString(16).padStart(2, '0')).join('');
    const result = await admin.rpc('demo_push_request', { p_control_id: request.control_id, p_secret_hash: hash, p_request_id: request.request_id, p_action: request.action });
    if (result.error) {
      const code = Object.keys(knownErrors).find(value => result.error.message === value);
      return code ? fail(code, knownErrors[code]) : fail('DEMO_STATE_UNCONFIRMED', 503);
    }
    const claim = result.data;
    const current = receipt(claim, request);
    if (typeof claim.send !== 'boolean' || typeof claim.poll !== 'boolean' || (claim.send && claim.poll)) throw Error('invalid claim');
    if (!claim.send && !claim.poll) return json(current);
    if (request.action === 'send' ? !claim.send : !claim.poll) throw Error('invalid action');
    if (!Number.isFinite(Date.parse(claim.expires_at)) || Date.parse(claim.expires_at) <= Date.now()) throw Error('expired');
    const expoKey = Deno.env.get('EXPO_ACCESS_TOKEN');
    const providerSignal = AbortSignal.any([signal, AbortSignal.timeout(12000)]);
    const headers = { 'Content-Type': 'application/json', ...(expoKey ? { Authorization: `Bearer ${expoKey}` } : {}) };
    if (claim.send) {
      reserved = true;
      if (current.status !== 'sending' || !uuid(claim.user_id) || !uuid(claim.registration_id) ||
          typeof claim.token !== 'string' || !/^Expo(nent)?PushToken\[[A-Za-z0-9_-]{8,200}\]$/.test(claim.token)) throw Error('invalid target');
      const response = await fetch('https://exp.host/--/api/v2/push/send', { method: 'POST', redirect: 'error', signal: providerSignal, headers,
        body: JSON.stringify([{ to: claim.token, title, body, sound: 'default', channelId: 'reminders', ttl: 60,
          data: { account: claim.user_id, kind: 'demo', request_id: request.request_id, url: '/today' } }]) });
      if (!response.ok) throw Error('provider unavailable');
      const ticket = parseTickets(await readExpoJson(response, providerSignal), 1)[0];
      return json(await complete('ticket', ticket.status === 'ok' ? 'accepted' : 'failed', ticket.status === 'ok' ? ticket.id! : null,
        ticket.status === 'error' ? providerError(ticket.details?.error) : null));
    }
    if (!['accepted', 'pending'].includes(current.status) || !validTicketId(claim.ticket_id)) throw Error('invalid ticket');
    const response = await fetch('https://exp.host/--/api/v2/push/getReceipts', { method: 'POST', redirect: 'error', signal: providerSignal, headers,
      body: JSON.stringify({ ids: [claim.ticket_id] }) });
    if (!response.ok) throw Error('provider unavailable');
    const outcome = parseReceipts(await readExpoJson(response, providerSignal), [claim.ticket_id])[0];
    return json(await complete('receipt', outcome.status === 'ok' ? 'provider_delivered' : outcome.status === 'error' ? 'failed' : 'pending',
      claim.ticket_id, outcome.status === 'error' ? outcome.error_code : null));
  } catch {
    // The persisted reservation is the replay boundary even if the HTTP response
    // or provider outcome was lost. Never retry a send from this error path.
    if (reserved) { try { await complete('ticket', 'unknown', null, null); } catch { /* keep the original claim */ } }
    return fail('DEMO_STATE_UNCONFIRMED', 503);
  }
});

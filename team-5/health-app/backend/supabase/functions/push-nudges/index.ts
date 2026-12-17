import { createClient } from 'npm:@supabase/supabase-js@2.117.3';
import { chunks, isCandidate, isClaim, messagesFor, parseTickets, parseReceipts, providerError, validTicketId, readExpoJson, type ExpoMessage, type ProviderError } from './messages.ts';

// Cron only. Authenticated ?dry_run=true performs reads, never claims, maintenance or Expo calls.
const EXPO_PUSH = 'https://exp.host/--/api/v2/push/send';
const EXPO_RECEIPTS = 'https://exp.host/--/api/v2/push/getReceipts';
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
type Admin = { rpc: (name: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }> };
type Recipient = { user_id: string; local_date: string; token: string; registration_id: string };
type Queued = { message: ExpoMessage; recipient: Recipient };
type Counts = {
  people: number; skipped: number; accepted_by_expo: number; failed: number; tickets_recorded: number;
  tokens_removed: number; receipts_checked: number; provider_accepted: number; provider_failed: number;
  receipts_pending: number; provider_errors: Partial<Record<ProviderError, number>>; operational_errors: string[];
};
function envKey(map: string, legacy: string) {
  try { const value = JSON.parse(Deno.env.get(map) ?? '{}').default; if (typeof value === 'string' && value) return value; } catch { /* legacy fallback */ }
  return Deno.env.get(legacy) ?? '';
}
async function rpc(admin: Admin, name: string, args?: Record<string, unknown>) {
  const result = await admin.rpc(name, args);
  if (result.error) throw new Error('Push storage unavailable.');
  return result.data;
}
const count = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0;
function errorCount(counts: Counts, code: ProviderError) { counts.provider_errors[code] = (counts.provider_errors[code] ?? 0) + 1; }
function operationError(counts: Counts, code: string) { if (!counts.operational_errors.includes(code)) counts.operational_errors.push(code); }
async function expo(url: string, body: unknown, fetcher: typeof fetch, signal: AbortSignal) {
  const accessToken = Deno.env.get('EXPO_ACCESS_TOKEN');
  const response = await fetcher(url, { method: 'POST', redirect: 'error', signal,
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}) }, body: JSON.stringify(body) });
  if (!response.ok) throw new Error('Push provider unavailable.');
  return readExpoJson(response, signal);
}

async function checkReceipts(admin: Admin, fetcher: typeof fetch, deadline: AbortSignal, counts: Counts) {
  try {
    const pending = await rpc(admin, 'pending_push_receipts');
    if (!Array.isArray(pending) || pending.length > 100 || pending.some(row => !validTicketId(row?.ticket_id))) throw new Error('Invalid pending receipts.');
    const ids = pending.map(row => row.ticket_id as string);
    if (!ids.length) return;
    const signal = AbortSignal.any([deadline, AbortSignal.timeout(15000)]);
    const results = parseReceipts(await expo(EXPO_RECEIPTS, { ids }, fetcher, signal), ids);
    const completed = await rpc(admin, 'complete_push_receipts', { p_results: results });
    if (!count(completed) || completed > results.length) throw new Error('Invalid receipt completion.');
    counts.receipts_checked += results.length;
    for (const result of results) {
      if (result.status === 'ok') counts.provider_accepted++;
      else if (result.status === 'pending') counts.receipts_pending++;
      else { counts.provider_failed++; errorCount(counts, result.error_code!); }
    }
  } catch { operationError(counts, 'RECEIPT_CHECK_FAILED'); }
}

async function sendBatch(batch: Queued[], admin: Admin, fetcher: typeof fetch, deadline: AbortSignal, counts: Counts) {
  let tickets;
  try {
    const signal = AbortSignal.any([deadline, AbortSignal.timeout(15000)]);
    tickets = parseTickets(await expo(EXPO_PUSH, batch.map(row => row.message), fetcher, signal), batch.length);
  } catch {
    counts.failed += batch.length; operationError(counts, 'SEND_OUTCOME_UNKNOWN'); return;
  }
  const accepted: (Recipient & { ticket_id: string })[] = [], gone: Omit<Recipient, 'local_date'>[] = [];
  tickets.forEach((ticket, index) => {
    const recipient = batch[index].recipient;
    if (ticket.status === 'ok') { counts.accepted_by_expo++; accepted.push({ ...recipient, ticket_id: ticket.id! }); }
    else {
      counts.failed++; const code = providerError(ticket.details?.error); errorCount(counts, code);
      if (code === 'DeviceNotRegistered') gone.push({ token: recipient.token, user_id: recipient.user_id, registration_id: recipient.registration_id });
    }
  });
  if (accepted.length) {
    try {
      const recorded = await rpc(admin, 'record_push_tickets', { p_tickets: accepted });
      if (recorded !== accepted.length) throw new Error('Incomplete push receipt storage.');
      counts.tickets_recorded += accepted.length;
    } catch { operationError(counts, 'TICKET_STORAGE_FAILED'); }
  }
  if (gone.length) {
    try {
      const removed = await rpc(admin, 'forget_push_registrations', { p_devices: gone });
      if (!count(removed) || removed > gone.length) throw new Error('Invalid cleanup result.');
      counts.tokens_removed += removed;
    } catch { operationError(counts, 'TOKEN_CLEANUP_FAILED'); }
  }
}

Deno.serve(async req => {
  if (req.method !== 'POST') return json({ error: 'Use POST.' }, 405);
  const given = req.headers.get('x-cron-secret') ?? '';
  if (!/^[0-9a-f]{64}$/.test(given)) return json({ error: 'Unauthorized.' }, 401);
  try {
    const deadline = AbortSignal.timeout(50000);
    const fetcher: typeof fetch = (url, options) => fetch(url, { ...options, signal: options?.signal ? AbortSignal.any([deadline, options.signal]) : deadline });
    const url = Deno.env.get('SUPABASE_URL') ?? '', secretKey = envKey('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY');
    if (!url || !secretKey) return json({ error: 'Push is not configured.' }, 503);
    const admin = createClient(url, secretKey, { global: { fetch: fetcher }, auth: { persistSession: false, autoRefreshToken: false } });
    const checked = await rpc(admin, 'check_push_cron_secret', { p_secret: given });
    if (checked !== true) return json({ error: 'Unauthorized.' }, 401);
    const params = new URL(req.url).searchParams;
    if ([...params.keys()].some(key => key !== 'dry_run') || params.getAll('dry_run').length > 1
      || (params.has('dry_run') && !['true', 'false'].includes(params.get('dry_run')!))) return json({ error: 'Invalid push mode.' }, 400);
    const dryRun = params.get('dry_run') === 'true';
    if (dryRun) {
      const due = await rpc(admin, 'push_nudge_candidates');
      const receipts = await rpc(admin, 'push_receipt_status');
      if (!Array.isArray(due) || due.length > 100 || due.some(row => !isCandidate(row))) throw new Error('Invalid push candidates.');
      return json({ dry_run: true, eligible_people: due.length, eligible_devices: due.reduce((n, row) => n + row.tokens.length, 0),
        receipts, expo_access_token_configured: Boolean(Deno.env.get('EXPO_ACCESS_TOKEN')), delivery_verified: false });
    }
    const counts: Counts = { people: 0, skipped: 0, accepted_by_expo: 0, failed: 0, tickets_recorded: 0, tokens_removed: 0,
      receipts_checked: 0, provider_accepted: 0, provider_failed: 0, receipts_pending: 0, provider_errors: {}, operational_errors: [] };
    await checkReceipts(admin, fetcher, deadline, counts);
    const due = await rpc(admin, 'push_nudge_candidates');
    if (!Array.isArray(due) || due.length > 100) throw new Error('Invalid push candidates.');
    let queue: Queued[] = [];
    for (const row of due as unknown[]) {
      if (!isCandidate(row) || !row.tokens.length) { counts.skipped++; continue; }
      if (deadline.aborted) { operationError(counts, 'JOB_DEADLINE'); break; }
      let claim;
      try { claim = await rpc(admin, 'claim_push_delivery', { p_user_id: row.user_id, p_kind: row.kind, p_local_date: row.local_date }); }
      catch { counts.skipped++; operationError(counts, 'CLAIM_FAILED'); continue; }
      if (claim === null) { counts.skipped++; continue; }
      if (!isClaim(claim) || claim.user_id !== row.user_id || claim.kind !== row.kind || claim.local_date !== row.local_date) {
        counts.skipped++; operationError(counts, 'INVALID_CLAIM'); continue;
      }
      // Discovery may be stale; only the locked claim determines recipients and registration generations.
      counts.people++;
      queue.push(...messagesFor(claim).map(message => ({ message, recipient: { token: message.to, user_id: claim.user_id,
        local_date: claim.local_date, registration_id: claim.registrations[message.to] } })));
      if (queue.length >= 100) { await sendBatch(queue.slice(0, 100), admin, fetcher, deadline, counts); queue = queue.slice(100); }
    }
    for (const batch of chunks(queue)) await sendBatch(batch, admin, fetcher, deadline, counts);
    // Attempts stay consumed after every failure/unknown outcome. Only receipt lookups can retry.
    // Both ticket and receipt success stop short of proof that a phone displayed the notification.
    return json({ dry_run: false, ...counts, delivery_verified: false }, counts.operational_errors.length ? 503 : 200);
  } catch { return json({ error: 'Push is unavailable.' }, 503); }
});

/**
 * Push copy and Expo push batching. Fixed English templates, no AI call: copy never names a
 * workout, food, weight or any other health detail because it shows on the lock screen.
 */
export type NudgeKind = 'weekly_recap' | 'comeback';
export type Candidate = { user_id: string; kind: NudgeKind; local_date: string; tokens: string[] };
export type ClaimedCandidate = Candidate & { registrations: Record<string, string> };
export type ExpoMessage = { to: string; title: string; body: string; sound: 'default'; channelId: 'reminders'; ttl: 7200; collapseId: string; tag: string; data: { kind: NudgeKind; url: '/today'; account: string } };
export type ExpoTicket = { status: 'ok' | 'error'; id?: string; details?: { error?: string } };
export const providerErrors = ['DeviceNotRegistered', 'MessageTooBig', 'MessageRateExceeded', 'MismatchSenderId', 'InvalidCredentials', 'ProviderError'] as const;
export type ProviderError = typeof providerErrors[number];
export type ReceiptResult = { ticket_id: string; status: 'ok' | 'error' | 'pending'; error_code: ProviderError | null };
export const validTicketId = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9_-]{1,200}$/.test(value);
export const providerError = (value: unknown): ProviderError => providerErrors.includes(value as ProviderError) ? value as ProviderError : 'ProviderError';

const COPY: Record<NudgeKind, readonly (readonly [string, string])[]> = {
  weekly_recap: [
    ['Your week in Forme', 'A new week starts tomorrow. Take a minute to look back and plan ahead.'],
    ['Sunday reset', 'Open Forme to see your week and set up the next one.'],
    ['Week wrapped', 'Another week done. Your next one is ready to plan.'],
  ],
  comeback: [
    ['We miss you', 'Your plan is still here. Start with one small step today.'],
    ['Ready when you are', 'No pressure. A 5-minute check-in is a great way back in.'],
  ],
};

/** Stable per person and date, so a retried run sends the same words. */
function pick(kind: NudgeKind, seed: string) {
  let hash = 0;
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  const options = COPY[kind];
  return options[hash % options.length];
}

export function isCandidate(value: unknown): value is Candidate {
  const row = value as Candidate;
  return Boolean(row) && typeof row.user_id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(row.user_id)
    && (row.kind === 'weekly_recap' || row.kind === 'comeback') && typeof row.local_date === 'string'
    && /^\d{4}-\d{2}-\d{2}$/.test(row.local_date) && !Number.isNaN(Date.parse(row.local_date + 'T12:00:00Z'))
    && new Date(row.local_date + 'T12:00:00Z').toISOString().slice(0, 10) === row.local_date
    && Array.isArray(row.tokens) && row.tokens.length <= 10 && new Set(row.tokens).size === row.tokens.length
    && row.tokens.every(token => typeof token === 'string' && /^Expo(nent)?PushToken\[[A-Za-z0-9_-]{8,200}\]$/.test(token));
}

export function messagesFor(candidate: Candidate): ExpoMessage[] {
  const [title, body] = pick(candidate.kind, candidate.user_id + candidate.local_date);
  // One stable account group replaces old remote reminders; short TTL avoids stale offline nudges.
  const group = `forme-${candidate.user_id}`;
  return candidate.tokens.map(to => ({ to, title, body, sound: 'default', channelId: 'reminders', ttl: 7200, collapseId: group, tag: group,
    data: { kind: candidate.kind, url: '/today', account: candidate.user_id } }));
}

export function isClaim(value: unknown): value is ClaimedCandidate {
  if (!isCandidate(value)) return false;
  const registrations = (value as ClaimedCandidate).registrations;
  return Boolean(registrations) && typeof registrations === 'object' && !Array.isArray(registrations)
    && Object.keys(registrations).length === value.tokens.length
    && value.tokens.every(token => typeof registrations[token] === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(registrations[token]));
}

/** Expo accepts at most 100 messages per request. */
export function chunks<T>(items: readonly T[], size = 100): T[][] {
  if (!Number.isInteger(size) || size < 1 || size > 100) throw new Error('Invalid push batch size.');
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Validate the complete ordered batch before counting accepted tickets or removing any token. */
export function parseTickets(value: unknown, expected: number): ExpoTicket[] {
  const data = (value as { data?: unknown })?.data;
  if (!Array.isArray(data) || data.length !== expected || expected > 100 || data.some(ticket => !ticket || typeof ticket !== 'object' ||
      !['ok', 'error'].includes(ticket.status) || (ticket.status === 'ok' && !validTicketId(ticket.id)) ||
      (ticket.details !== undefined && (!ticket.details || typeof ticket.details !== 'object' ||
        (ticket.details.error !== undefined && typeof ticket.details.error !== 'string'))))) throw new Error('Invalid push tickets.');
  const ids = data.filter(ticket => ticket.status === 'ok').map(ticket => ticket.id);
  if (new Set(ids).size !== ids.length) throw new Error('Duplicate push tickets.');
  return data as ExpoTicket[];
}

/** Absent receipts remain pending. Unrequested IDs or invalid results invalidate the whole batch. */
export function parseReceipts(value: unknown, ids: readonly string[]): ReceiptResult[] {
  const data = (value as { data?: unknown })?.data;
  if (!data || typeof data !== 'object' || Array.isArray(data) || ids.length > 100 || ids.some(id => !validTicketId(id))
    || new Set(ids).size !== ids.length || Object.keys(data).some(id => !ids.includes(id))) throw new Error('Invalid push receipts.');
  const map = data as Record<string, ExpoTicket>;
  return ids.map(ticket_id => {
    if (!Object.prototype.hasOwnProperty.call(map, ticket_id)) return { ticket_id, status: 'pending', error_code: null };
    const receipt = map[ticket_id];
    if (!receipt || typeof receipt !== 'object' || !['ok', 'error'].includes(receipt.status)
      || (receipt.details !== undefined && (!receipt.details || typeof receipt.details !== 'object' || Array.isArray(receipt.details)
        || (receipt.details.error !== undefined && typeof receipt.details.error !== 'string')))) throw new Error('Invalid push receipt.');
    return { ticket_id, status: receipt.status, error_code: receipt.status === 'error' ? providerError(receipt.details?.error) : null };
  });
}

/** A provider may stall after headers; the body shares the whole-job deadline and a byte limit. */
export async function readExpoJson(response: Response, signal: AbortSignal): Promise<unknown> {
  const reader = response.body?.getReader(); if (!reader) throw new Error('Missing push response.');
  const abort = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener('abort', abort, { once: true });
  const parts: Uint8Array[] = []; let length = 0;
  try {
    if (signal.aborted) throw new Error('Push deadline exceeded.');
    while (true) {
      const { value, done } = await reader.read();
      if (signal.aborted) throw new Error('Push deadline exceeded.');
      if (done) break;
      length += value.byteLength;
      if (length > 100000) { void reader.cancel().catch(() => {}); throw new Error('Push response too large.'); }
      parts.push(value);
    }
    const bytes = new Uint8Array(length); let offset = 0;
    for (const part of parts) { bytes.set(part, offset); offset += part.length; }
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } finally { signal.removeEventListener('abort', abort); reader.releaseLock(); }
}

/** Tokens Expo says are gone; tickets come back in the same order as the messages. */
export function unregisteredTokens(messages: readonly ExpoMessage[], tickets: readonly ExpoTicket[]): string[] {
  return messages.filter((_, i) => tickets[i]?.status === 'error' && tickets[i]?.details?.error === 'DeviceNotRegistered').map(message => message.to);
}

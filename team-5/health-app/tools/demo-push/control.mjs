import { randomUUID } from 'node:crypto';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { ControlError, UUID } from './config.mjs';

export const STATUSES = new Set(['sending', 'accepted', 'pending', 'provider_delivered', 'failed', 'unknown']);
export const COOLDOWN_MS = 60000;
const unresolved = status => ['sending', 'pending', 'unknown'].includes(status);

export function fileJournal(filename, controlId) {
  return {
    async load() {
      try {
        const data = JSON.parse(await readFile(filename, 'utf8'));
        if (data.control_id !== controlId) return null;
        if (data.version !== 1 || !UUID.test(data.request_id) || !STATUSES.has(data.status)
          || !Number.isSafeInteger(data.send_count) || data.send_count < 1
          || !Number.isFinite(data.last_send_at) || data.last_send_at < 0) throw new Error();
        return data;
      } catch (error) {
        if (error.code === 'ENOENT') return null;
        throw new ControlError('LOCAL_STATE_UNAVAILABLE');
      }
    },
    async save(data) {
      const temporary = `${filename}.tmp`;
      await writeFile(temporary, JSON.stringify({ ...data, control_id: controlId, version: 1 }), { mode: 0o600 });
      await rename(temporary, filename);
    },
  };
}

export async function readReceipt(response, expected, signal) {
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    throw new ControlError(response.status === 429 ? 'RATE_LIMITED'
      : [401, 403, 409].includes(response.status) ? 'CONTROL_UNAVAILABLE' : 'UNCONFIRMED');
  }
  const reader = response.body?.getReader();
  if (!reader) throw new ControlError('UNCONFIRMED');
  const chunks = []; let bytes = 0;
  try {
    while (true) {
      signal?.throwIfAborted();
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > 8192) throw new ControlError('UNCONFIRMED');
      chunks.push(value);
    }
    const result = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (result.control_id !== expected.control_id || result.request_id !== expected.request_id
      || !STATUSES.has(result.status)) throw new ControlError('UNCONFIRMED');
    return result.status;
  } finally { await reader.cancel().catch(() => {}); }
}

export async function createControl({ config, journal, fetchImpl = fetch, now = Date.now, uuid = randomUUID, timeoutMs = 28000 }) {
  let record = await journal.load();
  if (record?.status === 'sending') record = { ...record, status: 'unknown' };
  let busy = false; let notice = ''; let queue = Promise.resolve(); let storageBlocked = false; let queued = 0;
  function state() {
    const expired = now() >= Date.parse(config.expires_at);
    const remaining = record ? Math.max(0, Math.ceil((record.last_send_at + COOLDOWN_MS - now()) / 1000)) : 0;
    return {
      status: record?.status ?? 'ready', busy, expired, expiresAt: config.expires_at,
      cooldownSeconds: remaining, sendCount: record?.send_count ?? 0, notice,
      canSend: !busy && !expired && !storageBlocked && remaining === 0 && !unresolved(record?.status),
      canCheck: !busy && !expired && Boolean(record) && !storageBlocked,
    };
  }
  async function persist() {
    try { await journal.save(record); }
    catch { storageBlocked = true; notice = 'LOCAL_STATE_UNAVAILABLE'; throw new ControlError(notice); }
  }
  async function perform(action) {
    if (!['send', 'status'].includes(action)) throw new ControlError('INVALID_ACTION');
    if (now() >= Date.parse(config.expires_at)) throw new ControlError('EXPIRED');
    if (storageBlocked) throw new ControlError('LOCAL_STATE_UNAVAILABLE');
    if (action === 'send') {
      if (unresolved(record?.status)) throw new ControlError('CHECK_FIRST');
      if (record && now() - record.last_send_at < COOLDOWN_MS) throw new ControlError('COOLDOWN');
      record = { request_id: uuid(), status: 'sending', send_count: (record?.send_count ?? 0) + 1, last_send_at: now() };
      await persist(); // A crash after dispatch must never silently start a fresh send.
    } else if (!record) throw new ControlError('NOT_SENT');
    busy = true; notice = '';
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const expected = { control_id: config.control_id, request_id: record.request_id };
      const response = await fetchImpl(config.endpoint, {
        method: 'POST', redirect: 'error', signal: controller.signal,
        headers: { Authorization: `Bearer ${config.secret}`, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ ...expected, action }),
      });
      record.status = await readReceipt(response, expected, controller.signal);
    } catch (error) {
      record.status = 'unknown';
      notice = error instanceof ControlError ? error.code : 'UNCONFIRMED';
    } finally { clearTimeout(timer); busy = false; }
    await persist();
    return state();
  }
  return {
    state,
    execute(action) {
      if (action === 'send' && queued > 0) return Promise.reject(new ControlError('BUSY'));
      queued++;
      const result = queue.then(() => perform(action)).finally(() => { queued--; });
      queue = result.catch(() => {});
      return result;
    },
  };
}

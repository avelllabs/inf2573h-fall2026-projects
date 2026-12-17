export class AccountDeletionError extends Error {
  constructor(readonly code: string, readonly status: number, message: string) { super(message); }
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const object = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === 'object' && !Array.isArray(value));

// Call only with the result of auth.getClaims, never a locally decoded token.
export function deletionIdentity(value: unknown, issuer: string, now = Date.now()) {
  if (!object(value) || typeof value.sub !== 'string' || !uuid.test(value.sub)
    || typeof value.session_id !== 'string' || !uuid.test(value.session_id)
    || value.role !== 'authenticated' || value.is_anonymous !== false || value.iss !== issuer
    || !(value.aud === 'authenticated' || (Array.isArray(value.aud) && value.aud.includes('authenticated')))
    || typeof value.exp !== 'number' || !Number.isFinite(value.exp) || value.exp <= now / 1000
    || (value.nbf !== undefined && (typeof value.nbf !== 'number' || !Number.isFinite(value.nbf) || value.nbf > now / 1000))) {
    throw new AccountDeletionError('SIGN_IN_REQUIRED', 401, 'Sign in again before deleting your account.');
  }
  return { userId: value.sub, sessionId: value.session_id };
}

export function deletionState(value: unknown) {
  if (!object(value) || ['user_exists', 'session_active', 'is_anonymous', 'owns_storage'].some(key => typeof value[key] !== 'boolean')) {
    throw new AccountDeletionError('ACCOUNT_DELETE_UNCONFIRMED', 503, 'Account deletion could not be confirmed. Try again.');
  }
  return value as { user_exists: boolean; session_active: boolean; is_anonymous: boolean; owns_storage: boolean };
}

export async function requireDeleteConfirmation(req: Request, signal: AbortSignal) {
  if (req.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new AccountDeletionError('INVALID_CONTENT_TYPE', 415, 'Send a JSON deletion confirmation.');
  }
  const invalid = () => new AccountDeletionError('INVALID_DELETE_REQUEST', 400, 'Confirm account deletion before continuing.');
  const length = req.headers.get('Content-Length');
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > 1024)) throw invalid();
  if (!req.body) throw invalid();
  const reader = req.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let bytes = 0, text = '';
  const cancel = () => { void reader.cancel().catch(() => undefined); };
  signal.addEventListener('abort', cancel, { once: true });
  try {
    signal.throwIfAborted();
    while (true) {
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 1024) { cancel(); throw invalid(); }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    const body: unknown = JSON.parse(text);
    if (!object(body) || Object.keys(body).length !== 1 || body.confirmation !== 'DELETE') throw invalid();
  } catch (error) {
    if (signal.aborted) throw error;
    throw invalid();
  } finally {
    signal.removeEventListener('abort', cancel);
    reader.releaseLock();
  }
}

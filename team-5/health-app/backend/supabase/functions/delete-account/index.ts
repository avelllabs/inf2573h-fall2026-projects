import { createClient } from 'npm:@supabase/supabase-js@2.117.3';
import { AccountDeletionError, deletionIdentity, deletionState, requireDeleteConfirmation } from './contract.ts';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
function json(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}
function keyFromMap(name: string, legacy: string) {
  try { const key = JSON.parse(Deno.env.get(name) ?? '{}').default; if (typeof key === 'string' && key) return key; } catch { /* Existing projects may use the legacy variable. */ }
  return Deno.env.get(legacy) ?? '';
}
const unconfirmed = () => new AccountDeletionError('ACCOUNT_DELETE_UNCONFIRMED', 503, 'Account deletion could not be confirmed. Try again.');
const signInRequired = () => new AccountDeletionError('SIGN_IN_REQUIRED', 401, 'Sign in again before deleting your account.');

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: { code: 'METHOD_NOT_ALLOWED', message: 'Use POST.' } }, 405);
  const signal = AbortSignal.any([req.signal, AbortSignal.timeout(25000)]);
  const boundedFetch: typeof fetch = (url, options) => fetch(url, { ...options, signal: options?.signal ? AbortSignal.any([options.signal, signal]) : signal });
  try {
    const bearer = /^Bearer\s+(\S+)$/i.exec(req.headers.get('Authorization') ?? '');
    if (!bearer) throw signInRequired();
    // No user ID, email, storage path, or soft-delete option is accepted from the caller.
    await requireDeleteConfirmation(req, signal);
    const url = (Deno.env.get('SUPABASE_URL') ?? '').replace(/\/$/, '');
    const publicKey = keyFromMap('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY');
    const secret = keyFromMap('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY');
    if (!url || !publicKey || !secret) throw unconfirmed();
    const options = { global: { fetch: boundedFetch }, auth: { persistSession: false, autoRefreshToken: false } };
    const client = createClient(url, publicKey, options);
    // getClaims verifies signature and expiry. This also permits a lost-response
    // retry with an unexpired asymmetric JWT after Auth has removed the user.
    const { data: verified, error: claimsError } = await client.auth.getClaims(bearer[1]);
    if (claimsError || !verified) throw signInRequired();
    const { userId, sessionId } = deletionIdentity(verified.claims, `${url}/auth/v1`);
    const admin = createClient(url, secret, options);
    const inspect = async () => {
      const { data, error } = await admin.rpc('account_deletion_state', { p_user_id: userId, p_session_id: sessionId });
      if (error) throw unconfirmed();
      return deletionState(data);
    };
    const receipt = () => json({ deleted: true, user_id: userId });
    const state = await inspect();
    // A signature-verified absent identity can only acknowledge that exact old
    // account. A new signup receives a new UUID and cannot be deleted by replay.
    if (!state.user_exists) {
      if (state.owns_storage || state.session_active) throw unconfirmed();
      return receipt();
    }
    if (!state.session_active || state.is_anonymous) throw signInRequired();
    const { data: auth, error: authError } = await client.auth.getUser(bearer[1]);
    if (authError || !auth.user || auth.user.id !== userId || auth.user.is_anonymous) throw signInRequired();
    // Current Forme media is transient, not stored. If storage is introduced,
    // remove owned objects through Storage's API before extending this workflow.
    // Never delete Storage metadata directly or report a partial erasure as done.
    if (state.owns_storage) throw new AccountDeletionError('ACCOUNT_FILES_REMAIN', 409, 'Account files need to be removed before deletion. Contact Forme support.');
    signal.throwIfAborted();
    try {
      await admin.auth.admin.deleteUser(userId, false);
    } catch { /* A lost response is resolved only by the authoritative state read below. */ }
    // Auth deletion cascades sessions/refresh tokens, app rows and push devices.
    // A provider success or error alone is insufficient: verify absence before
    // telling the client to clear its local data and session.
    const after = await inspect();
    if (after.user_exists || after.session_active || after.owns_storage) throw unconfirmed();
    return receipt();
  } catch (error) {
    const safe = error instanceof AccountDeletionError ? error : unconfirmed();
    console.warn('account_deletion_failed', { code: safe.code });
    return json({ error: { code: safe.code, message: safe.message } }, safe.status);
  }
});
